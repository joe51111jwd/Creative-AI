"""Recompute full solutions for non-nodal probes and run the Lean data checker."""

from __future__ import annotations

import argparse
import gzip
import json
import os
import subprocess
from dataclasses import asdict
from hashlib import sha256
from pathlib import Path

from editbounds.binary import rational
from editbounds.examples import beam_region, cap_region
from editbounds.model import chain
from editbounds.points import barycentric
from editbounds.refine import read_design

from .diagnostics import binary, interval
from .display_fields import AXIOMS, gap, replay
from .fields import code, scaled
from .point_test import CELL, COUNT, MESH, SEED, P, R
from .replay_lean import bracket, frac

HEADER = [
    "import LocalEdit.Pointwise",
    "import LocalEdit.ReadData",
    "open LocalEdit.Witness LocalEdit.Replay LocalEdit.Pointwise",
    "set_option maxRecDepth 65536",
    "set_option maxHeartbeats 64000000",
]


def positioned(region, idx, coord, denom):
    nodes = []
    for v, w in barycentric(region, idx, coord):
        if v < 0:
            raise ValueError("these particular observations have only free vertices")
        nodes.append(
            bracket(
                [
                    str(3 * v),
                    scaled(w, denom),
                    *(scaled(rational(x), 768) for x in region.coordinates[v]),
                ]
            )
        )
    return bracket(
        [
            "[" + ",".join(nodes) + "]",
            "768",
            str(denom),
            *(scaled(rational(x), 768) for x in coord),
        ]
    )


def bounds(item, base):
    design = read_design(item["design"])
    boxes = []
    for lo, hi, pair in zip(
        item["lo"], item["hi"], binary(interval(item)), strict=True
    ):
        boxes.append(bracket((bracket((frac(lo), frac("0"), frac(hi))), gap(*pair))))
    p = positioned(base, CELL, P, 4)
    r = positioned(cap_region(MESH, design), 0, R, 3 * design.height)
    return bracket(
        (
            boxes[0],
            bracket([p, *boxes[1:4], boxes[7]]),
            bracket([r, *boxes[4:7], boxes[8]]),
            boxes[9],
        )
    )


def prove(items, base):
    lines, names = list(HEADER), []
    equations = cells = 0
    for item in items:
        serial = f"Probe{item['i']}"
        # Reassemble K and f, solve and check all equations. The witness uses
        # no stored reference value. Replace the four-output template entirely.
        text, n, m = code(
            MESH, {"design": item["design"], "lo": ["0"] * 4, "hi": ["0"] * 4}
        )
        definitions = [
            s
            for s in text.splitlines()
            if s.startswith(("noncomputable def values ", "noncomputable def model "))
        ]
        if len(definitions) != 2:
            raise ValueError("field format changed")
        lines.extend(
            [
                f"namespace {serial}",
                *definitions,
                "noncomputable def sample : Output := " + bounds(item, base),
                "theorem allTen : Result model sample :=",
                "  certified (by decide +kernel) (by decide +kernel) (by decide +kernel)",
                "#print axioms allTen",
                f"end {serial}",
            ]
        )
        names.append(f"{serial}.allTen")
        equations += n
        cells += m
    return lines, names, equations, cells


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path, default=Path("results"))
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--limit", type=int)
    parser.add_argument("--resume", action="store_true")
    args = parser.parse_args()
    if args.batch < 1 or (args.limit is not None and args.limit < 1):
        parser.error("expected positive batch size and row count")
    work = Path(".work/point-fields")
    work.mkdir(parents=True, exist_ok=True)
    env = os.environ.copy()
    env["LEAN_PATH"] = subprocess.check_output(
        ["lake", "env", "printenv", "LEAN_PATH"], text=True
    ).strip()
    lean = subprocess.check_output(["lake", "env", "which", "lean"], text=True).strip()
    path = args.folder / "points.jsonl.gz"
    digest = sha256(path.read_bytes()).hexdigest()
    if (
        digest
        != json.loads((args.folder / "points.json").read_text())["archive_sha256"]
    ):
        raise ValueError("input digest changed")
    with gzip.open(path, "rt") as inp:
        rows = [json.loads(line) for line in inp]
    for i, (item, (kind, design)) in enumerate(
        zip(rows, chain(COUNT, SEED), strict=True)
    ):
        if (
            item["i"] != i
            or item["kind"] != kind
            or design != read_design(item["design"])
        ):
            raise ValueError(f"discrepancy in row {i}")
    rows = rows[: args.limit]
    base = beam_region(MESH)
    batches = []
    for start in range(0, len(rows), args.batch):
        part = rows[start : start + args.batch]
        dest = work / f"points_{start}_{start + len(part) - 1}.lean"
        run = replay(dest, prove(part, base), env, lean, args.resume)
        batches.append({"offset": start, "count": len(part), **run})
        print(
            f"{start + len(part)}/{len(rows)} fields, {run['seconds']:.1f}s", flush=True
        )
    report = {
        "dataset": "points",
        "mesh": asdict(MESH),
        "fields": len(rows),
        "archive_sha256": digest,
        "optimal_intervals": 10 * len(rows),
        "axioms": AXIOMS,
        "batches": batches,
    }
    for key in ("equations", "elements", "checks"):
        report[key] = sum(b[key] for b in batches)
    out = work if args.limit else args.folder
    (out / "points-fields.json").write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
