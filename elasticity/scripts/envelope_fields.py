"""Reassemble every edited field, prove all optional endpoints in Lean.

Generate exact engineering-shear systems independently of the tensor-based
archived oracle. The proof recomputes every output from the supplied field.
An intersection is used only as a proof witness. Each original missing or
one-sided endpoint is represented directly with Option.
"""

from __future__ import annotations

import argparse
import gzip
import json
import os
import subprocess
from dataclasses import asdict
from hashlib import sha256
from pathlib import Path

from editbounds.model import EPS, QM, UNIT, Q, vm2

from .display_fields import AXIOMS, replay
from .envelope_test import (
    COUNT,
    PATCHES,
    PROBES,
    M,
    dipole,
    element_ids,
    material,
    stream,
)
from .fields import denominator, scaled, sparse
from .replay_lean import bracket, frac, row


def solve(edit):
    kind, e, num, force = edit
    k = QM(M.n, M.n)
    f = QM(M.n, 1)
    for i, c in M.loads().items():
        f[i, 0] += c
    for i, c in dipole(e, force).items():
        f[i, 0] += c
    cells = []
    for j in range(6 * M.nc):
        mu = Q(num, 256) if j == e else material(kind, j)
        if not mu:
            continue
        ix = element_ids(j)
        el = UNIT[j % 6]
        cells.append((ix, el.stress * mu))
        for a, i in enumerate(ix):
            if i >= 0:
                for b, t in enumerate(ix):
                    if t >= 0:
                        k[i, t] += el.K[a, b] * mu
    u = k.solve(f, algorithm="dixon")
    if k * u != f:
        raise ArithmeticError("assembly")
    moment = EPS**4
    for ix, h in cells:
        v = QM(12, 1, [u[i, 0] if i >= 0 else Q(0) for i in ix])
        moment += vm2((h * v).entries()) ** 2
    truth = [(f.transpose() * u)[0, 0], *(u[i, 0] for i in PROBES), moment]
    return k, f, u, cells, truth


def encode_model(record):
    k, f, u, cells, truth = solve(record["edit"])
    if truth != list(map(Q, record["truth"])):
        raise ValueError("disagreement with tensor assembly")
    d = denominator(u.entries())
    kd = denominator(k.entries() + f.entries())
    sd = denominator(v for _, h in cells for v in h.entries())
    fields = " ".join(scaled(x, d) for x in u.entries())
    eqs = ";".join(
        f"{i}|{scaled(f[i, 0], kd)}|{sparse(range(M.n), r, kd)}"
        for i, r in enumerate(k.tolist())
    )
    sigs = ";".join("|".join(sparse(ix, r, sd) for r in h.tolist()) for ix, h in cells)
    model = bracket(
        [
            "fieldValues",
            str(d),
            str(kd),
            str(sd),
            f'equations% "{eqs}"',
            f'stresses% "{sigs}"',
            *map(str, PROBES),
        ]
    )
    return fields, model, len(cells)


def option(val):
    return "none" if val is None else "some " + frac(val)


def encode_boxes(record):
    boxes = [record["patches"][name]["bounds"] for name in PATCHES]
    low, high = [], []
    for coords in zip(*boxes, strict=True):
        low.append(str(max(Q(lo) for lo, _ in coords if lo is not None)))
        high.append(str(min(Q(hi) for _, hi in coords if hi is not None)))
    inner = row(dict(lo=low, hi=high, truth=["0"] * 4))
    others = (
        "["
        + ",\n".join(
            bracket(bracket(map(option, pair)) for pair in box) for box in boxes
        )
        + "]"
    )
    return inner, others


def prove(items):
    lines = [
        "import LocalEdit.OneSided",
        "open LocalEdit.Witness LocalEdit.Replay LocalEdit.OneSided",
        "set_option maxRecDepth 65536",
        "set_option maxHeartbeats 64000000",
    ]
    names = []
    cells = 0
    for record in items:
        ns = f"Partial{record['i']}"
        fields, model, count = encode_model(record)
        inner, boxes = encode_boxes(record)
        lines.extend(
            [
                "namespace " + ns,
                'noncomputable def fieldValues : Nat → Int := nodal% "' + fields + '"',
                "noncomputable def model : Field := " + model,
                "noncomputable def inner : Row := " + inner,
                "noncomputable def cases : List Box := " + boxes,
                "theorem innerValid : Certified model inner :=",
                "  verify_sound (by decide +kernel)",
                "theorem allThree : ∀ b ∈ cases, valid model b :=",
                "  checked innerValid (by decide +kernel)",
                "#print axioms allThree",
                "end " + ns,
            ]
        )
        cells += count
        names.append(ns + ".allThree")
    return lines, names, M.n * len(items), cells


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path, default=Path("results"))
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--limit", type=int)
    parser.add_argument("--resume", action="store_true")
    args = parser.parse_args()
    if args.batch < 1 or (args.limit is not None and args.limit < 1):
        parser.error("positive batch size and count required")
    work = Path(".work/envelope-fields")
    work.mkdir(parents=True, exist_ok=True)
    env = os.environ.copy()
    env["LEAN_PATH"] = subprocess.check_output(
        ["lake", "env", "printenv", "LEAN_PATH"], text=True
    ).strip()
    lean = subprocess.check_output(["lake", "env", "which", "lean"], text=True).strip()
    src = args.folder / "envelope.jsonl.gz"
    digest = sha256(src.read_bytes()).hexdigest()
    info = json.loads((args.folder / "envelope.json").read_text())
    if digest != info["sha256"] or (not args.limit and info["cases"] != COUNT):
        raise ValueError("archive changed")
    with gzip.open(src, "rt") as f:
        rows = [json.loads(line) for line in f]
    for i, (item, edit) in enumerate(zip(rows, stream(info["cases"]), strict=True)):
        if item["i"] != i or item["edit"] != list(edit):
            raise ValueError("wrong edit")
    rows = rows[: args.limit]
    batches = []
    for start in range(0, len(rows), args.batch):
        part = rows[start : start + args.batch]
        dest = work / f"envelope_{start}_{start + len(part) - 1}.lean"
        run = replay(dest, prove(part), env, lean, args.resume)
        batches.append({"offset": start, "count": len(part), **run})
        print(
            f"{start + len(part)}/{len(rows)} fields, {run['seconds']:.1f}s", flush=True
        )
    report = dict(
        dataset="envelope",
        mesh=asdict(M),
        fields=len(rows),
        archive_sha256=digest,
        boxes=len(rows) * len(PATCHES),
        axioms=AXIOMS,
        batches=batches,
    )
    for key in ("equations", "elements", "checks"):
        report[key] = sum(b[key] for b in batches)
    out = work if args.limit else args.folder
    (out / "envelope-fields.json").write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
