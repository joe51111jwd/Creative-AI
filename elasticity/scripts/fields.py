"""Generate and check full sparse-system witnesses for selected benchmark cases.

Run as python -m scripts.fields. The Lean proof checks the equations, stress
maps, point rows, load work, regularized fourth moment and endpoints. It takes
the supplied matrix and maps as the model. No trusted floating arithmetic.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ProcessPoolExecutor
import gzip
import hashlib
import json
from math import lcm
import os
from pathlib import Path
import subprocess
import time

from editbounds.model import CAP_FORCE, Q, QM, TETS, UNIT, Mesh, dofs
from editbounds.refine import read_design
from editbounds.reference import exact_assemble
from .replay_lean import bracket, row

CHOICES = {"exact": (0, 1, 4, 607), "dispersed": (0, 15, 31)}


def assemble(mesh, design, holes):
    elements = []
    load = mesh.loads()
    n = mesh.n + (design.private if design else 0)
    K = QM(n, n)
    for j in range(mesh.nc):
        nodes = mesh.cell(j)
        for k, t in enumerate(TETS):
            if 6*j+k not in holes:
                elements.append((dofs([nodes[p] for p in t]), UNIT[k]))
    if design:
        local_ids = dofs(mesh.trace) + tuple(range(mesh.n, n))
        for local, e in design.elements():
            elements.append((tuple(local_ids[i] for i in local), e))
        load.update({mesh.n+i: v for i, v in enumerate(CAP_FORCE)})
    for ix, e in elements:
        exact_assemble(K, e.K, ix)
    f = QM(n, 1, [load.get(i, Q(0)) for i in range(n)])
    u = K.solve(f)
    if K*u != f:
        raise ValueError("invalid field")
    return K, f, u, elements


def denominator(entries):
    d = 1
    for v in entries:
        d = lcm(d, int(v.q))
    return d


def scaled(value, d):
    val = value*d
    if val.q != 1:
        raise ValueError("scaling error")
    return str(val.p)


def sparse(ix, coefficients, d):
    return " ".join(f"{i},{scaled(c, d)}" for i, c in zip(ix, coefficients, strict=True)
                    if i >= 0 and c)


def code(mesh, item):
    design = read_design(item.get("design"))
    K, f, u, elements = assemble(mesh, design, item.get("holes", []))
    d = denominator(u.entries())
    sscale = denominator(v for _, e in elements for v in e.stress.entries())
    kscale = denominator(K.entries()+f.entries())
    n = K.nrows()
    text = ["import LocalEdit.ReadData", "open LocalEdit.Witness LocalEdit.Replay",
            "set_option maxRecDepth 65536", "set_option maxHeartbeats 64000000",
            'noncomputable def values : Nat → Int := nodal% "'+' '.join(scaled(x,d) for x in u.entries())+'"']
    eqdata, sigdata = [], []
    for i, coeff in enumerate(K.tolist()):
        op = sparse(range(n), coeff, kscale)
        eqdata.append(f"{i}|{scaled(f[i,0], kscale)}|{op}")
    for ix, el in elements:
        sigdata.append('|'.join(sparse(ix, coeff, sscale) for coeff in el.stress.tolist()))
    eqs = 'equations% "'+';'.join(eqdata)+'"'
    sigs = 'stresses% "'+';'.join(sigdata)+'"'
    text.extend(["noncomputable def model : Field := "+bracket(("values", str(d), str(kscale), str(sscale),
                 eqs, sigs, *map(str, mesh.observations))),
                 "noncomputable def bounds : Row := "+row({**item, "truth": ["0"]*4}),
                 "theorem verified : Certified model bounds :=",
                 "  verify_sound (by decide +kernel)", "#print axioms verified"])
    return "\n".join(text)+"\n", n, len(elements)


def prove_batch(job):
    dataset, mesh, items, output, env, lean, resume = job
    ids = [item["i"] for item in items]
    name = f"{dataset}_{ids[0]}_{ids[-1]}"
    path = output/(name+".lean")
    lines = ["import LocalEdit.ReadData"]
    dims = []
    expected = []
    for item in items:
        expr, n, elements = code(mesh, item)
        ns = "Case"+str(item["i"])
        lines.extend(["namespace "+ns, *expr.splitlines()[1:], "end "+ns])
        dims.append([n, elements])
        expected.append(f"'{ns}.verified' depends on axioms: [propext, Classical.choice, Quot.sound]")
    data = ("\n".join(lines)+"\n").encode()
    sha = hashlib.sha256(data).hexdigest()
    record = path.with_suffix(".json")
    if resume and record.is_file():
        saved = json.loads(record.read_text())
        if saved["sha256"] == sha and path.with_suffix(".log").read_text().splitlines() == expected:
            return saved
    path.write_bytes(data)
    start = time.perf_counter()
    with path.with_suffix(".log").open("w") as stream:
        proc = subprocess.run([lean, "-s65536", "-j1", str(path)],
                              stdout=stream, stderr=subprocess.STDOUT, env=env)
    result = path.with_suffix(".log").read_text().splitlines()
    elapsed = time.perf_counter()-start
    if proc.returncode != 0 or result != expected:
        raise RuntimeError(f"could not verify {path}, see the log")
    summary = dict(dataset=dataset, ids=ids, equations=sum(x for x, y in dims),
                   elements=sum(y for x, y in dims), seconds=elapsed,
                   axioms=["propext", "Classical.choice", "Quot.sound"], sha256=sha)
    record.write_text(json.dumps(summary)+"\n")
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path, default=Path("results"))
    parser.add_argument("--output", type=Path, default=Path(".work/fields"))
    parser.add_argument("--case", choices=["exact","dispersed"])
    parser.add_argument("--ids", type=int, nargs="+")
    parser.add_argument("--all", action="store_true", help="check every archived field")
    parser.add_argument("--resume", action="store_true",
                        help="reuse successful batches with identical generated data")
    parser.add_argument("--workers", type=int, default=1)
    parser.add_argument("--batch", type=int, default=8)
    args = parser.parse_args()
    if args.ids and args.all:
        parser.error("choose one of --ids or --all")
    if min(args.batch, args.workers) <= 0:
        parser.error("batch size and worker count must be positive")
    env = os.environ.copy()
    env["LEAN_PATH"] = subprocess.check_output(["lake","env","printenv","LEAN_PATH"],
                                               text=True).strip()
    lean = subprocess.check_output(["lake","env","which","lean"], text=True).strip()
    args.output.mkdir(parents=True, exist_ok=True)
    jobs = []
    for dataset in ([args.case] if args.case else CHOICES):
        config = json.loads((args.folder/(dataset+".json")).read_text())
        mesh = Mesh(**config["mesh"])
        with gzip.open(args.folder/(dataset+".jsonl.gz"), "rt") as stream:
            items = [json.loads(line) for line in stream]
        if [a["i"] for a in items] != list(range(config["count"])):
            raise ValueError("case count or numbering mismatch")
        selected = items if args.all else [items[i] for i in (args.ids or CHOICES[dataset])]
        for i in range(0, len(selected), args.batch):
            jobs.append((dataset, mesh, selected[i:i+args.batch], args.output, env, lean, args.resume))
    records = []
    with ProcessPoolExecutor(args.workers) as pool:
        for i, info in enumerate(pool.map(prove_batch, jobs)):
            print(f'{i+1}/{len(jobs)} {info["dataset"]} {info["ids"][0]}..{info["ids"][-1]} '
                  f'{info["equations"]} equations {info["seconds"]:.2f}s', flush=True)
            records.append(info)
    dest = args.folder if args.all and not args.case else args.output
    payload = dict(rows=sum(len(r["ids"]) for r in records),
                   equations=sum(r["equations"] for r in records),
                   elements=sum(r["elements"] for r in records), batches=records)
    (dest/"field-replay.json").write_text(json.dumps(payload, indent=2)+"\n")
    print("Verified", payload["rows"], "fields,", payload["equations"], "equations")


if __name__ == "__main__":
    main()
