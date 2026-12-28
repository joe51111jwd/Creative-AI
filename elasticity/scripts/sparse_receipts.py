"""Check retained large displacement witnesses with the Lean kernel.

This script translates integer rows produced by an independent assembler.
The checker recomputes load work, point samples, stress, residual and load
one-norms. It then checks the uncertainty and the archived enclosures.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
from fractions import Fraction as Q
from functools import lru_cache
from pathlib import Path

from audit import large_edges

from .diagnostics import interval, records
from .display_fields import AXIOMS, replay
from .reference_check import SIZE, fourth, require
from .replay_lean import bracket
from .residual_receipts import BASE, entry

HEADERS = [
    "import LocalEdit.ResidualField",
    "open LocalEdit.Witness LocalEdit.ResidualBox LocalEdit.ResidualField",
    "set_option maxRecDepth 262144",
    "set_option maxHeartbeats 512000000",
]


@lru_cache(maxsize=2)
def archived(mode, n):
    methods = (mode, "fast", "quick") if mode == "cap" else (mode, "ledger")
    return [records(BASE, f"{method}-{n}") for method in methods]


def pilot(mode, n):
    data = archived(mode, n)[0][0]
    system = large_edges.Grid(n).build(data)
    values, _ = system.propose()
    inv = system.native(values)
    bits = large_edges.BITS
    center, moment = system.outputs(inv, 1 << bits)
    res = sum(map(abs, system.residual(inv, 1 << bits)))
    rec = dict(
        n=n,
        mode=mode,
        i=0,
        bits=bits,
        rho_numerator=res,
        center=list(map(str, center)),
        moment=str(moment),
        matrix_scale=system.scale,
        stress_scale=system.stress_scale,
    )
    return rec, system, values


def sparse(coefficients, n):
    require(all(0 <= j < n for j in coefficients), "invalid sparse column")
    return " ".join(f"{j},{c}" for j, c in sorted(coefficients.items()) if c)


def chunked(values, stiffness, force, stress_data, q, stress, scales, obs, receipt):
    """Bound the work of each Lean reduction by partitioning both lists."""
    denom, k, s = scales
    base = bracket(("values", str(denom), str(k), str(s), "[]", "[]", *map(str, obs)))
    lines = [
        "import LocalEdit.Blocks",
        *HEADERS[1:],
        "open LocalEdit.Blocks",
        'noncomputable def values : Nat → Int := nodal% "'
        + " ".join(map(str, values))
        + '"',
        "noncomputable def metaField : Field := " + base,
        "def receipt : Receipt := " + receipt,
    ]
    blocks = max((len(q) + 255) // 256, (len(stress) + 383) // 384)
    proofs = []

    def apply(coeff):
        return sum(values[j] * c for j, c in coeff.items())

    def term(ops):
        a, b, c, d, e, f = map(apply, ops)
        return (
            (a - b) ** 2 + (b - c) ** 2 + (c - a) ** 2 + 6 * (d * d + e * e + f * f)
        ) ** 2

    for i in range(blocks):
        a, b = i * len(q) // blocks, (i + 1) * len(q) // blocks
        c, d = i * len(stress) // blocks, (i + 1) * len(stress) // blocks
        counts = (
            sum(abs(force.get(j, 0)) for j in range(a, b)),
            sum(
                abs(force.get(j, 0) * denom - apply(stiffness[j])) for j in range(a, b)
            ),
            sum(values[j] * force.get(j, 0) for j in range(a, b)),
            sum(term(ops) for ops in stress_data[c:d]),
        )
        block = bracket(
            (
                'equations% "' + ";".join(q[a:b]) + '"',
                'stresses% "' + ";".join(stress[c:d]) + '"',
            )
        )
        lines += [
            f"noncomputable def p{i} : Block := " + block,
            f"def s{i} : Totals := " + bracket(map(str, counts)),
            f"theorem chunk{i} : totals metaField p{i} = s{i} := by decide +kernel",
        ]
        proofs.append((f"p{i}", f"chunk{i}"))

    def combine(parts):
        if len(parts) == 1:
            return parts[0]
        h = len(parts) // 2
        p, r = combine(parts[:h])
        q, t = combine(parts[h:])
        return f"(join {p} {q})", f"(joined {r} {t})"

    block, proof = combine(proofs)
    lines += [
        f"theorem wholeVerified : Summary receipt (field metaField {block}) :=",
        f"  LocalEdit.Blocks.checked {proof} (by decide +kernel)",
        "#print axioms wholeVerified",
    ]
    return lines


def source(rec, system, values):
    mode, n, case = rec["mode"], rec["n"], rec["i"]
    data = [seq[case] for seq in archived(mode, n)]
    row = data[0]
    require(
        all(
            q["i"] == case
            and q["holes"] == row["holes"]
            and q["design"] == row["design"]
            for q in data
        ),
        "case ordering",
    )
    denom = 1 << rec["bits"]
    k, s = rec["matrix_scale"], rec["stress_scale"]
    stiffness, f, obs = system.canonical_system()
    m = len(stiffness)
    cap = row["design"]
    fins = sum(z is not None for z in cap["fins"]) if cap else 0
    require(m == n + (3 * (1 + fins) if cap else 0) == len(values), "field size")
    require(
        all(0 <= j < m for j in (*f, *obs)) and len(obs) == 2, "load or output index"
    )
    q = [f"{j}|{f.get(j, 0)}|{sparse(coeff, m)}" for j, coeff in enumerate(stiffness)]
    stress_ops = list(system.canonical_stress(s))
    stress = ["|".join(sparse(coeff, m) for coeff in rows) for rows in stress_ops]
    total = SIZE[n] * 6 + (2 + fins if cap else 0)
    require(len(stress) == total - len(row["holes"]), "stress sample count")
    equations = 'equations% "' + ";".join(q) + '"'
    stress_data = 'stresses% "' + ";".join(stress) + '"'
    model = bracket(
        ("values", str(denom), str(k), str(s), equations, stress_data, *map(str, obs))
    )
    # Use the same conservative error bound as the main experiment, separately
    # from the independent column estimates used by audit.large_edges.
    c = 90 * total * total * (16 if row["holes"] else 1)
    force = Q(43 if cap else 11, 20)
    norm = Q(rec["rho_numerator"], k * denom)
    saved = dict(residual=str(norm), center=rec["center"], moment=rec["moment"])
    delta = norm * c * c
    a, b = fourth(Q(rec["moment"]))
    x, y, z = map(Q, rec["center"])
    bounds = (
        (x - force * delta, x + force * delta),
        (y - delta, y + delta),
        (z - delta, z + delta),
        (a - 25 * c * norm, b + 25 * c * norm),
    )
    receipt = entry(c, force, saved, bounds, list(map(interval, data)))
    lines = [
        *HEADERS,
        'noncomputable def values : Nat → Int := nodal% "'
        + " ".join(map(str, values))
        + '"',
        "noncomputable def model : Field := " + model,
        "def receipt : Receipt := " + receipt,
        "theorem checked : Summary receipt model := verified_summary (by decide +kernel)",
        "#print axioms checked",
    ]
    if n > 1440:
        lines = chunked(
            values, stiffness, f, stress_ops, q, stress, (denom, k, s), obs, receipt
        )
    return lines, ["wholeVerified" if n > 1440 else "checked"], m, len(stress)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--pilot", type=int, choices=[1440, 6048])
    cli.add_argument("--resume", action="store_true")
    cli.add_argument("--size", type=int, choices=[1440, 6048])
    cli.add_argument("--mode", choices=["cap", "dispersed"])
    args = cli.parse_args()
    env = os.environ.copy()
    env["LEAN_PATH"] = subprocess.check_output(
        ["lake", "env", "printenv", "LEAN_PATH"], text=True
    ).strip()
    lean = subprocess.check_output(["lake", "env", "which", "lean"], text=True).strip()
    work = Path(".work/sparse-receipts")
    work.mkdir(exist_ok=True, parents=True)
    trials = [pilot("cap", args.pilot)] if args.pilot else large_edges.witnesses()
    batches = []
    for rec, system, values in trials:
        mode, n, case = rec["mode"], rec["n"], rec["i"]
        if (args.size and n != args.size) or (args.mode and mode != args.mode):
            continue
        name = f"{mode}-{n}-{case}"
        generated = source(rec, system, values)
        path = work / (("pilot-" if args.pilot else "") + name + ".lean")
        run = replay(path, generated, env, lean, args.resume)
        boxes = 3 if mode == "cap" else 2
        batches.append(dict(dataset=name, boxes=boxes, **run))
        print(
            name,
            run["equations"],
            run["elements"],
            f"{run['seconds']:.1f}s",
            flush=True,
        )
    require(len(batches) == len({b["dataset"] for b in batches}), "repeated field")
    if not args.pilot and not args.size and not args.mode:
        require(len(batches) == large_edges.KEEP * 4, "incomplete sample")
        summary = {
            k: sum(d[k] for d in batches)
            for k in ("boxes", "checks", "equations", "elements")
        }
        summary.update(axioms=AXIOMS, batches=batches)
        (BASE / "receipts-sparse.json").write_text(json.dumps(summary, indent=2) + "\n")


if __name__ == "__main__":
    main()
