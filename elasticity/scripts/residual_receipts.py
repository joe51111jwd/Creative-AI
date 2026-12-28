"""Kernel-checked large reference margins, all raw boxes and binary64 intervals.

The full residual and trial output summaries are premises. For complete sparse
equations see the separate exact-field experiments. Generate the global trial
records with scripts.large_truth before running this command.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
from fractions import Fraction as Q
from pathlib import Path

from .diagnostics import binary, interval, records
from .display_fields import AXIOMS, gap, replay
from .reference_check import SIZE, reference, require
from .replay_lean import bracket, frac

BASE = Path("results")
BLOCK = 8
HEADERS = [
    "import LocalEdit.ResidualBox",
    "open LocalEdit.ResidualBox",
    "set_option maxRecDepth 65536",
    "set_option maxHeartbeats 64000000",
]


def row_data(box, centers=None):
    if centers is None:
        centers = [0] * 4
    return bracket(
        bracket(map(frac, (a, y, b))) for (a, b), y in zip(box, centers, strict=True)
    )


def entry(const, load, saved, target, variants):
    core = row_data(target, (*saved["center"], saved["moment"]))
    shown = bracket(gap(x, y) for x, y in binary(target))
    boxes = [row_data(b) for b in variants] + [row_data(binary(b)) for b in variants]
    return bracket(
        (
            str(const),
            frac(load),
            frac(saved["residual"]),
            core,
            shown,
            "[" + ",".join(boxes) + "]",
        )
    )


def inputs(size, kind, folder=BASE):
    key = f"{kind}-{size}"
    methods = (kind, "fast", "quick") if kind == "cap" else (kind, "ledger")
    source = [records(folder, f"{method}-{size}") for method in methods]
    refs = records(folder, f"reference-{key}")
    logs = records(folder, f"audit-{key}")
    for i, (saved, audit, *items) in enumerate(zip(refs, logs, *source, strict=True)):
        row = items[0]
        require(
            all(
                r["i"] == i
                and r["design"] == row["design"]
                and r["holes"] == row["holes"]
                for r in items
            ),
            "mismatched cases",
        )
        target = reference(size, row, saved, audit)
        c = 6 * SIZE[size]
        if row["design"]:
            c += 2 + sum(f is not None for f in row["design"]["fins"])
        yield (
            90 * c * c * (16 if row["holes"] else 1),
            Q(43 if row["design"] else 11, 20),
            saved,
            target,
            list(map(interval, items)),
        )


def generate(items, index):
    lines, names = list(HEADERS), []
    for n in range(0, len(items), BLOCK):
        rows = items[n : n + BLOCK]
        name = f"large{index + n}"
        lines += [
            f"def data{index + n} : List Receipt := [",
            ",\n".join(entry(*x) for x in rows),
            "]",
            f"theorem {name} : ∀ e ∈ data{index + n}, e.proves :=",
            "  Receipt.batch (by decide +kernel)",
            f"#print axioms {name}",
        ]
        names.append(name)
    return lines, names, 0, 0


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--batch", type=int, default=128)
    cli.add_argument("--limit", type=int)
    cli.add_argument("--resume", action="store_true")
    cli.add_argument("--size", choices=[1440, 6048], type=int)
    cli.add_argument("--mode", choices=["cap", "dispersed"])
    args = cli.parse_args()
    if args.batch < 1 or (args.limit is not None and args.limit < 1):
        cli.error("positive batch and limit required")
    work = Path(".work/receipts")
    work.mkdir(parents=True, exist_ok=True)
    env = os.environ.copy()
    env["LEAN_PATH"] = subprocess.check_output(
        ["lake", "env", "printenv", "LEAN_PATH"], text=True
    ).strip()
    lean = subprocess.check_output(["lake", "env", "which", "lean"], text=True).strip()
    for size in (1440, 6048):
        if args.size and size != args.size:
            continue
        for kind in ("cap", "dispersed"):
            if args.mode and kind != args.mode:
                continue
            key = f"{kind}-{size}"
            stream = list(inputs(size, kind))[: args.limit]
            batches = []
            for i in range(0, len(stream), args.batch):
                part = stream[i : i + args.batch]
                src = generate(part, i)
                path = work / f"{key}_{i}_{i + len(part) - 1}.lean"
                status = replay(path, src, env, lean, args.resume)
                batches.append(dict(offset=i, count=len(part), **status))
                print(
                    key,
                    i + len(part),
                    "/",
                    len(stream),
                    f"{status['seconds']:.2f}s",
                    flush=True,
                )
            report = dict(
                dataset=key,
                rows=len(stream),
                optimal_intervals=4 * len(stream),
                boxes=sum(len(x[-1]) for x in stream),
                axioms=AXIOMS,
                batches=batches,
                checks=sum(z["checks"] for z in batches),
            )
            dst = work if args.limit else BASE
            (dst / f"receipts-{key}.json").write_text(
                json.dumps(report, indent=2) + "\n"
            )


if __name__ == "__main__":
    main()
