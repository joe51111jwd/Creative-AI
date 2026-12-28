"""Pruning and interaction tests against the exact full-solve archives."""

from __future__ import annotations

import argparse
import gzip
import json
from collections import Counter
from itertools import product
from pathlib import Path
from time import process_time

from threadpoolctl import threadpool_limits

from editbounds.experiments import (
    EXACT_MESH,
    OUT,
    binary_box,
    by_out,
    quantiles,
    save_json,
    save_record,
    widths,
)
from editbounds.interactions import Atlas, InteractingFamily
from editbounds.model import Q
from editbounds.reference import exact_misses

from .fast_audit import box_at, read


def state(box):
    return dict(lo=list(map(str, box.lo)), hi=list(map(str, box.hi)))


def family(folder):
    original = json.loads((folder / "family.json").read_text())
    cells = tuple(original["cells"])
    choices = list(product(range(6), repeat=len(cells)))
    raw = read(folder, "family", len(choices))
    start = process_time()
    atlas = Atlas.prepare(EXACT_MESH, cells)
    prep = process_time() - start
    start = process_time()
    plan = InteractingFamily.prepare(atlas, cells)
    planning = process_time() - start
    start = process_time()
    win, best, cuts, leaves, rivals = plan.search(atlas.green.evaluate)
    online = process_time() - start
    floor_misses, wrong, misses, binary = [], [], [], []
    slacks = []
    truth = {}
    for item, choice in zip(raw, choices, strict=True):
        i = item["i"]
        if item["choice"] != list(choice):
            raise ValueError("wrong order")
        target = tuple(map(Q, item["truth"]))
        truth[choice] = target[0]
        # Check EVERY prefix against EVERY completion, including unvisited branches.
        for k in range(len(choice) + 1):
            bound = plan.floor(choice[:k])
            if bound > target[0]:
                floor_misses.append([i, k])
        slacks.append(float((target[0] - bound) / target[0]))
        hit = [choice[:k] for k in range(len(choice) + 1) if choice[:k] in cuts]
        if len(hit) + int(choice in leaves) != 1:
            raise RuntimeError("incomplete partition")
        if hit:
            lower, other, upper = cuts[hit[0]]
            if target[0] < upper or upper != leaves[other].hi[0] or upper > lower:
                wrong.append(i)
        else:
            box = leaves[choice]
            misses.extend([i, OUT[j]] for j in exact_misses(box, target))
            binary.extend([i, OUT[j]] for j in exact_misses(binary_box(box), target))
    minimum = min(truth.values())
    minimizers = [p for p, y in truth.items() if y == minimum]
    next_gap = min(y for y in truth.values() if y > minimum) - minimum
    record = dict(
        cells=cells,
        count=len(raw),
        prep_cpu_s=prep,
        pair_prep_cpu_s=planning,
        online_cpu_s=online,
        branches=len(cuts),
        skipped=len(raw) - len(leaves),
        visited=len(leaves),
        all_minimizers=minimizers,
        runner_up_gap=float(next_gap),
        winner=win,
        rivals=list(rivals),
        prefix_tests=len(choices) * (len(cells) + 1),
        lower_slack_relative=quantiles(slacks),
        prefix_errors=floor_misses,
        wrong_cuts=wrong,
        misses=misses,
        binary_misses=binary,
        best_upper=str(best.hi[0]),
        base_lower=str(plan.low),
        unary=[[str(v) for v in row] for row in plan.losses],
        pair=[[*j, str(v)] for j, v in sorted(plan.pair.items())],
        leaves=[dict(choice=p, **state(b)) for p, b in leaves.items()],
        cuts=[
            dict(prefix=p, lower=str(lo), witness=q, upper=str(h))
            for p, (lo, q, h) in cuts.items()
        ],
    )
    save_json(folder / "pair.json", record)
    if (
        floor_misses
        or wrong
        or misses
        or binary
        or truth[win] != minimum
        or Q(original["exact_C"]) != minimum
    ):
        raise RuntimeError("incorrect pruning or box")
    print(
        "pairwise",
        record["skipped"],
        "skipped,",
        len(cuts),
        "cuts, exact optima",
        minimizers,
        "all prefixes passed",
        flush=True,
    )


def sweep(folder, steps=3, limit=None, omega=Q(1)):
    raw = read(folder, "dispersed")[:limit]
    start = process_time()
    atlas = Atlas.prepare(EXACT_MESH)
    prep = process_time() - start
    misses, binary, refused = [], [], []
    sizes = Counter()
    drift = []
    tim = []
    series = [[] for _ in range(steps + 1)]
    restores = []
    key = "interactions" if not limit else "interactions-sample"
    with gzip.open(folder / (key + ".jsonl.gz"), "wt", compresslevel=5) as out:
        for item in raw:
            i = item["i"]
            holes = tuple(item["holes"])
            sizes[len(holes)] += 1
            target = tuple(map(Q, item["truth"]))
            saved = box_at(item)
            start = process_time()
            try:
                boxes = atlas.iterate(holes, steps, omega=omega)
            except ArithmeticError as exc:
                refused.append([i, str(exc)])
                save_record(out, dict(i=i, holes=holes, refused=str(exc)))
                continue
            seconds = process_time() - start
            tim.append(seconds)
            series[0].append(widths(saved))
            for s, box in enumerate(boxes, 1):
                series[s].append(widths(box))
                misses.extend([i, s, OUT[j]] for j in exact_misses(box, target))
                binary.extend(
                    [i, s, OUT[j]] for j in exact_misses(binary_box(box), target)
                )
                if s > 1 and any(
                    l2 < l1 or h2 > h1
                    for l1, h1, l2, h2 in zip(
                        boxes[s - 2].lo, boxes[s - 2].hi, box.lo, box.hi, strict=True
                    )
                ):
                    raise ArithmeticError("intersection widened")
            if not holes:
                if restores and restores[0] != boxes[-1]:
                    drift.append(i)
                restores.append(boxes[-1])
            save_record(
                out,
                dict(i=i, holes=holes, boxes=[state(b) for b in boxes], cpu_s=seconds),
            )
            if (i + 1) % 128 == 0:
                print(
                    i + 1,
                    "failures",
                    len(misses),
                    "refused",
                    len(refused),
                    "cpu",
                    round(sum(tim), 2),
                    flush=True,
                )
    result = dict(
        count=len(raw),
        omega=str(omega),
        steps=steps,
        bits=atlas.green.bits,
        prep_cpu_s=prep,
        online_cpu_s=sum(tim),
        each_s=quantiles(tim),
        sizes=sizes,
        widths=[by_out(values) for values in series],
        baseline="Ledger",
        misses=misses,
        binary_misses=binary,
        refused=refused,
        drift=drift,
        resets=len(restores),
    )
    save_json(folder / (key + ".json"), result)
    if misses or binary or drift:
        raise RuntimeError("invalid interval or reversal")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--folder", type=Path, default=Path("results"))
    p.add_argument("--only", choices=["family", "chain"])
    p.add_argument("--limit", type=int)
    p.add_argument("--steps", type=int, default=3)
    a = p.parse_args()
    with threadpool_limits(limits=1):
        if a.only != "chain":
            family(a.folder)
        if a.only != "family":
            sweep(a.folder, a.steps, a.limit)
