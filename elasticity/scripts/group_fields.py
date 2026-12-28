"""Prove full equilibrium and box containment for several algorithms per edit."""
from __future__ import annotations

import argparse
from concurrent.futures import ProcessPoolExecutor
from fractions import Fraction
import gzip
from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess
import time

from editbounds.model import Mesh
from .fields import code
from .replay_lean import row


def rows_and_fields(mesh, item, labels):
    boxes = [item["variants"][label] if label != labels[-1] else item for label in labels]
    if any(len(b[field]) != 4 for b in boxes for field in ["lo", "hi"]):
        raise ValueError("malformed interval")
    low = [str(max(Fraction(b["lo"][i]) for b in boxes)) for i in range(4)]
    high = [str(min(Fraction(b["hi"][i]) for b in boxes)) for i in range(4)]
    text, n, m = code(mesh, {**item, "lo": low, "hi": high})
    prefix = text.splitlines()[1:-1]  # imports and axiom check supplied by the enclosing module
    prefix.extend(["noncomputable def others : List Row := [",
                   ",\n".join(row(dict(lo=b["lo"], hi=b["hi"], truth=["0"]*4)) for b in boxes),
                   "]", "theorem allVerified : ∀ b ∈ others, Certified model b :=",
                   "  many verified (by decide +kernel)", "#print axioms allVerified"])
    return prefix, n, m


def prove(job):
    dataset, mesh, items, labels, work, env, lean, resume = job
    ids = [r["i"] for r in items]
    path = work/f"{dataset}_{ids[0]}_{ids[-1]}.lean"
    data = ["import LocalEdit.Batch"]
    equations = elements = 0
    expected = []
    for item in items:
        ns = f'Case{item["i"]}'
        text, n, m = rows_and_fields(mesh, item, labels)
        data.extend(["namespace "+ns, *text, "end "+ns])
        equations += n
        elements += m
        expected.append(f"'{ns}.allVerified' depends on axioms: [propext, Classical.choice, Quot.sound]")
    source = ("\n".join(data)+"\n").encode()
    checksum = sha256(source).hexdigest()
    meta = path.with_suffix(".json")
    log = path.with_suffix(".log")
    if resume and meta.exists() and log.exists():
        prev = json.loads(meta.read_text())
        if prev["sha256"] == checksum and log.read_text().splitlines() == expected:
            return prev
    path.write_bytes(source)
    start = time.perf_counter()
    with log.open("w") as out:
        run = subprocess.run([lean, "-j1", "-s65536", str(path)], env=env, stdout=out,
                             stderr=subprocess.STDOUT)
    if run.returncode or log.read_text().splitlines() != expected:
        raise RuntimeError(f"failed kernel check, see {log}")
    record = dict(ids=ids, boxes=len(labels)*len(ids), equations=equations, elements=elements,
                  seconds=time.perf_counter()-start, sha256=checksum)
    meta.write_text(json.dumps(record)+"\n")
    return record


def load(folder, dataset):
    name = dataset if dataset == "green" else {"quick": "exact", "ledger": "dispersed"}[dataset]
    source = json.loads((folder/(name+".json")).read_text())
    mesh = Mesh(**source["mesh"])
    with gzip.open(folder/(name+".jsonl.gz"), "rt") as f:
        items = [json.loads(s) for s in f]
    if not items or [r["i"] for r in items] != list(range(source["count"])):
        raise ValueError("missing cases")
    if dataset == "green":
        labels = ["one", "four", "four_near", "projected", "two_anchors"]
    else:
        labels = [dataset, "original"]
        with gzip.open(folder/f"{dataset}-{mesh.n}.jsonl.gz", "rt") as f:
            for item, line in zip(items, f, strict=True):
                other = json.loads(line)
                if other["i"] != item["i"] or other.get("design") != item.get("design") or (
                        other.get("holes", []) != item.get("holes", [])):
                    raise ValueError("streams differ")
                item["variants"] = {dataset: other}
    return mesh, labels, items


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("dataset", choices=["green","quick","ledger"])
    p.add_argument("--folder", type=Path, default=Path("results"))
    p.add_argument("--work", type=Path, default=Path(".work/groups"))
    p.add_argument("--batch", type=int, default=8)
    p.add_argument("--limit", type=int)
    p.add_argument("--workers", type=int, default=1)
    p.add_argument("--resume", action="store_true")
    a = p.parse_args()
    if min(a.batch, a.workers, a.limit or 1) < 1:
        p.error("positive sizes required")
    a.work.mkdir(parents=True,exist_ok=True)
    env = os.environ.copy()
    env["LEAN_PATH"] = subprocess.check_output(["lake","env","printenv","LEAN_PATH"],
                                               text=True).strip()
    lean = subprocess.check_output(["lake","env","which","lean"], text=True).strip()
    mesh, labels, items = load(a.folder,a.dataset)
    items = items[:a.limit]
    jobs = [(a.dataset, mesh, items[i:i+a.batch], labels, a.work, env, lean,a.resume)
            for i in range(0,len(items),a.batch)]
    with ProcessPoolExecutor(a.workers) as pool:
        records = []
        for i, record in enumerate(pool.map(prove, jobs)):
            print(f'{i+1}/{len(jobs)} {a.dataset} {record["ids"][0]}…{record["ids"][-1]} '
                  f'{record["seconds"]:.1f}s', flush=True)
            records.append(record)
    result = dict(dataset=a.dataset, fields=len(items), labels=labels, batches=records,
                  axioms=["propext", "Classical.choice", "Quot.sound"])
    for key in ["equations","elements","boxes"]:
        result[key] = sum(r[key] for r in records)
    folder = a.folder if not a.limit else a.work
    (folder/f"{a.dataset}-fields.json").write_text(json.dumps(result,indent=2)+"\n")
    print(result["fields"], "fields,", result["boxes"], "certified boxes")


if __name__ == "__main__":
    main()

