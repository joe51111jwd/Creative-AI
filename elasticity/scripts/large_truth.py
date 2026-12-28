"""Retain arbitrary-precision trial outputs and residuals of full refactorizations.

The reference checker uses only the Python standard library. This generator
also needs the numerical dependencies for the full global solutions.
"""

from __future__ import annotations

import argparse
import gzip
import json
import time
from pathlib import Path

from threadpoolctl import threadpool_limits

from editbounds.experiments import COUNT, SIZES, save_record
from editbounds.refine import Refiner, read_design


def generate(base: str, mesh, folder: Path, out: Path):
    full = Refiner(mesh)
    t = time.perf_counter()
    cpu = time.process_time()
    name = f"{base}-{mesh.n}.jsonl.gz"
    count = 0
    path = out / f"reference-{name}"
    temp = path.with_suffix(".partial")
    with gzip.open(folder / name, "rt") as source, gzip.open(temp, "wt") as dst:
        for i, line in enumerate(source):
            item = json.loads(line)
            if i != item["i"]:
                raise ValueError("case mismatch")
            ref = full.solve(read_design(item["design"]), item["holes"], bits=288)
            save_record(
                dst,
                dict(
                    i=i,
                    center=[str(z) for z in ref.center],
                    moment=str(ref.moment),
                    residual=str(ref.residual),
                    bits=ref.precision,
                    steps=ref.steps,
                ),
            )
            count += 1
            if count % 256 == 0:
                print(
                    base,
                    mesh.n,
                    count,
                    f"{time.perf_counter() - t:.2f}s elapsed",
                    f"{time.process_time() - cpu:.2f}s CPU",
                    flush=True,
                )
    if count != COUNT:
        raise ValueError("truncated source")
    temp.replace(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=Path("results"))
    parser.add_argument("--out", type=Path, default=Path("results"))
    parser.add_argument("--size", type=int, choices=[z.n for z in SIZES[1:]])
    parser.add_argument("--mode", choices=["cap", "dispersed"])
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    with threadpool_limits(limits=1):
        for mesh in SIZES[1:]:
            if args.size and mesh.n != args.size:
                continue
            for base in ("cap", "dispersed"):
                if not args.mode or args.mode == base:
                    generate(base, mesh, args.source, args.out)


if __name__ == "__main__":
    main()
