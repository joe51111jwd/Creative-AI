"""Recompute and prove holdout enclosures from complete trial summaries."""

from __future__ import annotations

import argparse
import gzip
import json
import os
import subprocess
from fractions import Fraction as Q
from pathlib import Path

from .display_fields import AXIOMS, replay
from .patch_check import BASE
from .patch_margins import box
from .patch_random import BEAM, LOG, N, independent, restore, stream
from .patch_trials import require, sha
from .residual_receipts import generate


def inputs():
    with gzip.open(BASE / LOG, "rt") as source:
        for j, ((cut, side), r) in enumerate(
            zip(stream(), map(json.loads, source), strict=True)
        ):
            require(
                j == r["step"]
                and cut == r["cut"] == r["full"]["i"]
                and side == r["side"],
                "holdout order",
            )
            trial = r["full"]
            initial = box(restore(r["initial"]))
            final = box(restore(r["certified"]))
            raw = (
                tuple(map(Q, r["trial"]["work"])),
                *initial[1:3],
                tuple(map(Q, r["trial"]["stress"])),
            )
            yield (
                90 * 16 * (6 * BEAM.nc) ** 2,
                Q(11, 20),
                trial,
                box(independent(trial)),
                [initial, raw, final],
            )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--batch", type=int, default=64)
    p.add_argument("--resume", action="store_true")
    args = p.parse_args()
    if args.batch < 1:
        p.error("positive batch required")
    work = Path(".work/extra-receipts")
    work.mkdir(parents=True, exist_ok=True)
    env = os.environ.copy()
    env["LEAN_PATH"] = subprocess.check_output(
        ["lake", "env", "printenv", "LEAN_PATH"], text=True
    ).strip()
    lean = subprocess.check_output(["lake", "env", "which", "lean"], text=True).strip()
    items = list(inputs())
    require(len(items) == N, "holdout coverage")
    batches = []
    for i in range(0, N, args.batch):
        part = items[i : i + args.batch]
        path = work / f"random_{i}_{i + len(part) - 1}.lean"
        info = replay(path, generate(part, i), env, lean, args.resume)
        batches.append(dict(offset=i, count=len(part), **info))
        print("holdout", i + len(part), "/", N, f"{info['seconds']:.2f}s", flush=True)
    report = dict(
        rows=N,
        boxes=3 * N,
        axioms=AXIOMS,
        sha256=sha(BASE / LOG),
        batches=batches,
        generator=sha(Path(__file__)),
        optimal_intervals=4 * N,
    )
    (BASE / "receipts-random.json").write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
