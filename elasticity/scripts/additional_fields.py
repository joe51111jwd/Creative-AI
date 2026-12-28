"""Materialize the remaining archived full-field proofs.

Each accepted batch has a SHA-256 of its source and an axiom report for
every individual kernel proof. Use --resume only in a trusted local work
directory. Regeneration without --resume rechecks everything.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import time
from dataclasses import asdict
from hashlib import sha256
from itertools import product
from pathlib import Path
from random import Random

from editbounds.experiments import EXACT_MESH
from editbounds.model import EPS, QM, Mesh, Q, p1, vm2
from scripts.diagnostics import records
from scripts.fields import denominator, scaled, sparse
from scripts.group_fields import prove
from scripts.port_test import TDOFS, _base, _designs, _patch
from scripts.replay_lean import bracket, row

SETS = ("quartic", "interaction", "fast", "portcap", "mapped")


def stable_seed(folder):
    data = json.loads((folder / "port.json").read_text())
    if data["cases_per_family"] != 1024:
        raise ValueError("expected 1024 cases in each port family")
    return data["seed"]


def load(folder, dataset):
    items = []
    mesh = EXACT_MESH
    if dataset == "quartic":
        labels = ("projected", "grouped", "gram")
        for r in records(folder, "quartic", 1024):
            items.append({**r, **r["gram"], "variants": {k: r[k] for k in labels[:-1]}})
    elif dataset == "interaction":
        labels = ("step1", "step2", "step3")
        for r in records(folder, "interactions"):
            boxes = dict(zip(labels, r["boxes"], strict=True))
            items.append({**r, **boxes.pop("step3"), "variants": boxes})
    elif dataset == "fast":
        labels = ("fast",)
        items = records(folder, "fast-180")
    elif dataset == "portcap":
        mesh = Mesh(2, 2, 2)
        labels = ("port",)
        designs = _designs(stable_seed(folder) + 1, 1024)
        for i, (d, r) in enumerate(
            zip(designs, records(folder, "port")[1024:], strict=True)
        ):
            if r["index"] != i or r["group"] != "cap":
                raise ValueError("bad cap archive order")
            items.append({**r, "design": asdict(d), "i": i})
    elif dataset == "mapped":
        labels = ("port",)
        mesh = None
        rng = Random(stable_seed(folder))
        for i, r in enumerate(records(folder, "port")[:1024]):
            shape = _patch(rng, i)
            if r["index"] != i or r["group"] != shape[0]:
                raise ValueError("bad mapped archive order")
            items.append({**r, "i": i, "input": shape[1:]})
    else:
        raise ValueError("unexpected input")
    return mesh, labels, items


def mapped_field(item):
    """Full stiffness from the nodal tie, exact P1 assembly and the two probe rows."""
    local, local_obs, dofs, transfer = item["input"]
    base, base_obs = _base()
    n = len(dofs) + 3
    system = QM(n, n)
    rows = QM(3, n)
    stress = []
    for region, obs in [(base, base_obs), (local, local_obs)]:

        def coefficient(d):
            if d in region.fixed:
                return [0] * n
            if region is local:
                j = 3 + dofs.index(d)
            elif d[0] == 5:
                j = d[1]
            else:
                j = TDOFS.index(d)
                return [0] * 3 + [transfer[j, k] for k in range(n - 3)]
            return [int(k == j) for k in range(n)]

        for j, data in enumerate((region.loads, *obs)):
            for key, value in data.items():
                for k, c in enumerate(coefficient(key)):
                    rows[j, k] += c * value
        for tet in region.cells:
            lift = QM([coefficient(d) for d in product(tet.nodes, range(3))])
            e = p1([region.coordinates[v] for v in tet.nodes], tet.mu, tet.lam)
            system += lift.transpose() * e.K * lift
            stress.append(e.stress * lift)
    if system != system.transpose():
        raise ValueError("invalid symmetry")
    force = QM(n, 1, rows.tolist()[0])
    u = system.solve(force)
    moment = EPS**4 + sum(vm2((T * u).entries()) ** 2 for T in stress)
    if system * u != force or [*(rows * u).entries(), moment] != list(
        map(Q, item["truth"])
    ):
        raise ValueError("full rank or output mismatch")
    return system, rows, stress, u


def mapped_source(item):
    K, F, stress, u = mapped_field(item)
    n = K.nrows()
    d = denominator(u.entries())
    ks = denominator(K.entries() + F.entries())
    ss = denominator(x for s in stress for x in s.entries())
    values = " ".join(scaled(x, d) for x in u.entries())
    eqs = ";".join(
        f"{i}|{scaled(F[0, i], ks)}|" + sparse(range(n), a, ks)
        for i, a in enumerate(K.tolist())
    )
    sigs = ";".join(
        "|".join(sparse(range(n), a, ss) for a in s.tolist()) for s in stress
    )

    def measure(j):
        return (
            "["
            + ",".join(f"({i},{scaled(F[j, i], ks)})" for i in range(n) if F[j, i])
            + "]"
        )

    model = bracket(
        (
            "values",
            str(d),
            str(ks),
            str(ss),
            'equations% "' + eqs + '"',
            'stresses% "' + sigs + '"',
            "0",
            "0",
        )
    )
    lines = [
        'noncomputable def values : Nat → Int := nodal% "' + values + '"',
        "noncomputable def model : Field := " + model,
        "noncomputable def probes : Rows := "
        + bracket((measure(1), measure(2), str(ks))),
        "noncomputable def box : Row := " + row({**item, "truth": ["0"] * 4}),
        "theorem fullCheck : Confirmed model probes box := sound (by decide +kernel)",
        "#print axioms fullCheck",
    ]
    return lines, n, len(stress)


def mapped_batch(items, work, env, lean, resume):
    ids = [d["i"] for d in items]
    path = work / f"mapped_{ids[0]}_{ids[-1]}.lean"
    data = [
        "import LocalEdit.Observations",
        "open LocalEdit.Witness LocalEdit.Replay LocalEdit.Observed",
        "set_option maxRecDepth 65536",
        "set_option maxHeartbeats 64000000",
    ]
    expected = []
    rows = cells = 0
    for it in items:
        ns = "Mapped" + str(it["i"])
        lines, nr, ne = mapped_source(it)
        rows += nr
        cells += ne
        data.extend([f"namespace {ns}", *lines, f"end {ns}"])
        expected.append(
            f"'{ns}.fullCheck' depends on axioms: [propext, Classical.choice, Quot.sound]"
        )
    source = ("\n".join(data) + "\n").encode()
    result = path.with_suffix(".json")
    log = path.with_suffix(".log")
    digest = sha256(source).hexdigest()
    if resume and result.exists() and log.exists():
        prev = json.loads(result.read_text())
        if prev["sha256"] == digest and log.read_text().splitlines() == expected:
            return prev
    path.write_bytes(source)
    t0 = time.monotonic()
    with log.open("w") as fd:
        run = subprocess.run(
            [lean, "-j1", "-s65536", str(path)],
            env=env,
            stdout=fd,
            stderr=subprocess.STDOUT,
        )
    if run.returncode or log.read_text().splitlines() != expected:
        raise RuntimeError(f"kernel replay failed, inspect {log}")
    info = dict(
        ids=ids,
        boxes=len(items),
        equations=rows,
        elements=cells,
        seconds=time.monotonic() - t0,
        sha256=digest,
    )
    result.write_text(json.dumps(info) + "\n")
    return info


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("dataset", choices=SETS)
    p.add_argument("--folder", type=Path, default=Path("results"))
    p.add_argument("--work", type=Path, default=Path(".work/groups"))
    p.add_argument("--batch", type=int, default=12)
    p.add_argument("--limit", type=int)
    p.add_argument("--resume", action="store_true")
    args = p.parse_args()
    if args.batch < 1 or (args.limit is not None and args.limit < 1):
        p.error("positive sizes required")
    mesh, labels, items = load(args.folder, args.dataset)
    items = items[: args.limit]
    args.work.mkdir(parents=True, exist_ok=True)
    env = os.environ.copy()
    env["LEAN_PATH"] = subprocess.check_output(
        ["lake", "env", "printenv", "LEAN_PATH"], text=True
    ).strip()
    lean = subprocess.check_output(["lake", "env", "which", "lean"], text=True).strip()
    result = []
    for j in range(0, len(items), args.batch):
        batch = items[j : j + args.batch]
        if mesh is None:
            r = mapped_batch(batch, args.work, env, lean, args.resume)
        else:
            r = prove(
                (args.dataset, mesh, batch, labels, args.work, env, lean, args.resume)
            )
        result.append(r)
        print(
            f"{j + len(batch)}/{len(items)} {args.dataset} {r['seconds']:.1f}s",
            flush=True,
        )
    report = dict(
        dataset=args.dataset,
        fields=len(items),
        labels=labels,
        batches=result,
        axioms=["propext", "Classical.choice", "Quot.sound"],
    )
    for metric in ["equations", "elements", "boxes"]:
        report[metric] = sum(t[metric] for t in result)
    dst = args.work if args.limit else args.folder
    (dst / f"{args.dataset}-fields.json").write_text(
        json.dumps(report, indent=2) + "\n"
    )
    print(report["fields"], "fields,", report["boxes"], "certified boxes")


if __name__ == "__main__":
    main()
