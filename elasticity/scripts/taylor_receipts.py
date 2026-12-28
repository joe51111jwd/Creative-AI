"""Replay the raw and exported Taylor-ledger intervals in the Lean kernel.

The two larger sizes reuse the matched residual references. The small
size uses the exact solution outputs as the trial with residual zero.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
from fractions import Fraction as Q
from pathlib import Path

from .diagnostics import binary, interval, records
from .display_fields import AXIOMS, replay
from .reference_check import SIZE, reference, require
from .residual_receipts import generate

BASE = Path("results")
WORK = Path(".work/extra-receipts")


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def inputs(size, folder=BASE):
    tag = f"dispersed-{size}"
    sources = [f"taylor-{size}", tag]
    if size == 180:
        sources.append("dispersed")
    else:
        sources += ["reference-" + tag, "audit-" + tag]
    rows = [records(folder, name) for name in sources]
    result = []
    for i, (candidate, base, trial, *logs) in enumerate(zip(*rows, strict=True)):
        require(
            base["holes"] == candidate["holes"] and base["design"] is None,
            (size, i, "design mismatch"),
        )
        target = reference(size, base, trial, logs[0] if logs else None)
        if size == 180:
            trial = dict(
                residual="0", center=trial["truth"][:3], moment=trial["truth"][3]
            )
        c = 90 * (6 * SIZE[size]) ** 2 * (16 if base["holes"] else 1)
        box = interval(candidate)
        require(
            binary(box)
            == tuple(zip(candidate["double_lo"], candidate["double_hi"], strict=True)),
            (size, i, "display mismatch"),
        )
        result.append((c, Q(11, 20), trial, target, [box]))
    return result, {name: sha(folder / f"{name}.jsonl.gz") for name in sources}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--resume", action="store_true")
    p.add_argument("--batch", type=int, default=128)
    p.add_argument("--limit", type=int)
    args = p.parse_args()
    if min(args.batch, args.limit or 1) < 1 or args.limit == 0:
        p.error("positive batch and limit required")
    WORK.mkdir(parents=True, exist_ok=True)
    env = os.environ.copy()
    env["LEAN_PATH"] = subprocess.check_output(
        ["lake", "env", "printenv", "LEAN_PATH"], text=True
    ).strip()
    lean = subprocess.check_output(["lake", "env", "which", "lean"], text=True).strip()
    groups = {}
    for size in (180, 1440, 6048):
        items, digests = inputs(size)
        items = items[: args.limit]
        batches = []
        key = f"taylor-{size}"
        for i in range(0, len(items), args.batch):
            group = items[i : i + args.batch]
            path = WORK / f"{key}_{i}_{i + len(group) - 1}.lean"
            checks = replay(path, generate(group, i), env, lean, args.resume)
            batches.append(dict(offset=i, count=len(group), **checks))
            print(
                key,
                i + len(group),
                "/",
                len(items),
                f"{checks['seconds']:.2f}s",
                flush=True,
            )
        groups[key] = dict(
            sources=digests,
            rows=len(items),
            batches=batches,
            optimal_intervals=4 * len(items),
        )
    report = dict(axioms=AXIOMS, groups=groups, generator=sha(Path(__file__)))
    out = (WORK if args.limit else BASE) / "receipts-taylor.json"
    out.write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
