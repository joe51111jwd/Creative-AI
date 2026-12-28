"""Full independent SuperLU proposals and integer rechecks for 24 cuts and the intact mesh."""

from __future__ import annotations

import argparse
import gzip
import json
from hashlib import sha256
from pathlib import Path

import scipy.sparse.linalg  # noqa: F401  initialize BLAS before limiting threads
from threadpoolctl import threadpool_limits

from .cut_search_all import ALL, COUNT, HERE, Grid, N, Q, enclose, item, require
from .large_edges import (
    RESULTS,
    column_constants,
    field_record,
    inspect,
    verify_canonical,
)

DIRECT = "cut_search_direct.jsonl.gz"


def read(file, check=True):
    with gzip.open(file, "rt") as stream:
        records = [json.loads(line) for line in stream]
    if check:
        require(
            len(records) == COUNT
            and all(type(row["i"]) is int and row["i"] == i for i, row in enumerate(records)),
            "invalid index set",
        )
    return records


def choose(boxes, proposals):
    """Preselect the stress leaders and service boundaries without reading any control."""
    ids = {}
    order = sorted(range(COUNT), key=lambda i: boxes[i][3][0])
    for i in order[:4]:
        ids[i] = "objective"
    worst = max(range(COUNT), key=lambda i: boxes[i][0][1])
    for label, center in (("winning_cube", order[0]), ("largest_work_cube", worst)):
        for i in range((center // 6) * 6, (center // 6 + 1) * 6):
            ids.setdefault(i, label)
    tips = sorted(range(COUNT), key=lambda i: max(map(abs, boxes[i][1])), reverse=True)
    for i in tips[:4]:
        ids.setdefault(i, "tip")
    for i in (3, 5):
        ids.setdefault(i, "clamp_pair")
    scan = sorted(range(COUNT), key=lambda i: Q(proposals[i]["lo"][3]))
    last = next(i for i in reversed(scan) if "fresh" in proposals[i])
    first = next(i for i in scan if "reject" in proposals[i])
    ids.setdefault(last, "last_refined")
    ids.setdefault(first, "first_rejected")
    extras = sorted(
        range(COUNT), key=lambda i: sha256(f"independent-cut-{i}".encode()).digest()
    )
    for i in extras:
        if len(ids) >= 24:
            break
        ids.setdefault(i, "extra")
    require(len(ids) == 24, "sample count")
    ids[-1] = "intact"
    return ids


def sample(folder):
    proposals = read(RESULTS / "one-hole-search.jsonl.gz")
    boxes = [enclose(row) for row in read(folder / ALL)]
    selected = choose(boxes, proposals)
    items = [item(i) for i in selected]
    _, features = inspect("dispersed", N, items, column_constants())
    grid = Grid(N)
    out = []
    for label, entry, feat in zip(selected.values(), items, features, strict=True):
        system = grid.build(entry)
        y, steps = system.propose()
        rec = field_record("dispersed", N, entry, feat, system, y, steps)
        verify_canonical(system, rec, y)
        rec["selection"] = label
        out.append(rec)
        print("checked", entry["i"], label, steps, "steps", flush=True)
    return out


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--folder", type=Path, default=HERE)
    mode = p.add_mutually_exclusive_group()
    mode.add_argument("--generate", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = p.parse_args()
    file = args.folder / DIRECT
    if args.generate:
        require(not file.exists(), "direct trial log exists")
    with threadpool_limits(limits=1):
        records = sample(args.folder)
    if args.generate:
        with gzip.open(file, "xt") as stream:
            for r in records:
                stream.write(json.dumps(r, separators=(",", ":")) + "\n")
    else:
        require(records == read(file, check=False), "changed full trials")
    print("verified", len(records), "direct trials")


if __name__ == "__main__":
    main()
