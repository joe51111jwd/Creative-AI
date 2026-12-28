"""Retrospective equal-volume selection among 1,024 random walk states.

The two timed functions take only the chronological list of edits. The
archive is opened later to match the formalized records. Run with --save
to replace the timing manifest and with no arguments to reproduce decisions.
"""

from __future__ import annotations

import argparse
import gzip
import json
import math
import os
import statistics
from pathlib import Path

from flint import ctx
from threadpoolctl import threadpool_limits

from .compare import ROOT, fingerprint
from .tiny import (
    BITS,
    COUNT,
    MESH,
    Q,
    TaylorLedger,
    full,
    require,
    template,
    timed,
    walk,
)

DEST = ROOT / "results/tiny-choice.json"
CASES = ROOT / "results/tiny.jsonl.gz"
TIP, MID, PEAK = Q(29, 200), Q(3, 100), Q(9, 10)
SCALE = 100000


def admissible(t):
    return abs(t[1]) <= TIP and abs(t[2]) <= MID and t[3] <= PEAK**4


def mark(work):
    # A deliberately rounded upper bound. Keep the comparison exact.
    return Q(-(-int(work.p) * SCALE // int(work.q)), SCALE)


def exhaustive(path):
    records = {i: full(p) for i, (_, _, p) in enumerate(path) if p.count(6) == 1}
    feasible = sorted((t[0], i) for i, (_, _, t) in records.items() if admissible(t))
    return feasible, records


def filtered(path):
    book = TaylorLedger.prepare(MESH, bits=BITS)
    pool = {}
    for i, (j, k, p) in enumerate(path):
        box = book.set_cell(j, k if k < 6 else None)
        if p.count(6) == 1:
            pool[i] = box
    # Select the first trial by its upper work bound. Establish feasibility
    # by solving before eliminating any competitor. Keep ties.
    exact, removed = {}, []
    best = limit = None
    for i in sorted(pool, key=lambda j: (pool[j].hi[0], j)):
        if limit is not None and pool[i].lo[0] > limit:
            removed.append(i)
            continue
        exact[i] = full(path[i][2])
        t = exact[i][2]
        if admissible(t) and (best is None or t[0] < best[0]):
            best = (t[0], i)
            limit = mark(t[0])
    return best, limit, pool, exact, removed


def verify(path, all_rows, screen):
    feasible, ref = all_rows
    best, limit, pool, exact, removed = screen
    require(pool.keys() == ref.keys(), "mass filter")
    require(best == feasible[0] and best[0] < feasible[1][0], "optimum")
    require(len(set(removed)) == len(removed), "duplicate rejection")
    require(set(removed) == ref.keys() - exact.keys(), "partition")
    require(list(exact)[0] == best[1], "first feasible incumbent")
    require(all(ref[i] == sol for i, sol in exact.items()), "solve changed")
    archive = [json.loads(x) for x in gzip.open(CASES)]
    require(len(path) == len(archive) == COUNT, "length")
    for i, (item, (_, _, p)) in enumerate(zip(archive, path, strict=True)):
        require(item["i"] == i and item["mask"] == list(p), ("walk", i))
        if i in ref:
            x, d, t = ref[i]
            require(item["x"] == x and item["d"] == d, ("witness", i))
            require(item["truth"] == list(map(str, t)), ("output", i))
            for end in ("lo", "hi"):
                require(
                    item["taylor"][end] == list(map(str, getattr(pool[i], end))),
                    ("box", end, i),
                )
    above = [i for i in exact if exact[i][2][0] > limit]
    motion = [i for i in exact if i not in above and exact[i][2][1] < -TIP]
    require(set(above + motion + [best[1]]) == exact.keys(), "resolution")
    issues = [i for i in removed if not limit < pool[i].lo[0] <= ref[i][2][0]]
    require(not issues, ("unsafe eliminations", issues))
    require(len(feasible) == 2 and len(removed) == 350, "outcome")
    return {
        "counts": dict(
            states=len(path),
            eligible=len(pool),
            feasible=len(feasible),
            pruned=len(removed),
            full=len(exact),
            work_lower_violations_among_pruned=len(issues),
        ),
        "limits": dict(abs_tip=str(TIP), abs_mid=str(MID), peak=str(PEAK)),
        "winner": best[1],
        "design": path[best[1]][2],
        "witness": list(map(str, ref[best[1]][2])),
        "ceiling": str(limit),
        "feasible_ranked": [[i, str(c)] for c, i in feasible],
        "gap": str(feasible[1][0] - best[0]),
        "unconstrained": min(ref, key=lambda i: ref[i][2][0]),
        "pruned_by_work_lower": sorted(removed),
        "full_ids": list(exact),
        "resolved_by_exact_work": above,
        "resolved_by_negative_tip": motion,
        "unsafe_prunes": issues,
        "files": {
            str(p.relative_to(ROOT)): fingerprint(p)
            for p in (Path(__file__).resolve(), ROOT / "scripts/tiny.py", CASES)
        },
    }


def test(reps):
    trials = []
    path, _ = walk()
    previous = None
    for rep in range(reps):
        times, output = {}, {}
        for fn in (filtered, exhaustive) if rep % 2 == 0 else (exhaustive, filtered):
            if fn is filtered:
                template.cache_clear()
            output[fn], times[fn.__name__] = timed(lambda fn=fn: fn(path))
        check = verify(path, output[exhaustive], output[filtered])
        require(previous is None or previous == check, "different decision")
        previous = check
        trials.append(times)
    return json.loads(json.dumps(previous)), trials


def summaries(trials):
    out = {}
    for key in ("wall_ns", "cpu_ns"):
        ratios = [t["exhaustive"][key] / t["filtered"][key] for t in trials]
        require(all(math.isfinite(v) and v > 0 for v in ratios), "timings")
        out[key] = dict(
            paired_ratio=ratios,
            median_speedup=statistics.median(ratios),
            median_exhaustive=statistics.median(t["exhaustive"][key] for t in trials),
            median_filtered=statistics.median(t["filtered"][key] for t in trials),
        )
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--save", action="store_true")
    args = parser.parse_args()
    orig = ctx.threads
    try:
        ctx.threads = 1
        with threadpool_limits(limits=1):
            outcome, trials = test(5 if args.save else 1)
    finally:
        ctx.threads = orig
    if args.save:
        data = dict(
            outcome=outcome,
            trials=trials,
            timing="Five alternating pairs starting with filtered. All 1,024 Taylor updates, independent anchor preparation, selection, and fallback solves versus all 359 eligible full exact solves with fresh assembly and output checks. Both include the mass filter. Excludes imports, thread configuration, walk generation, clearing template cache before each preparation, and all evidence checks. One BLAS and FLINT thread.",
            threshold_choice="Retrospective. The limits were selected after inspecting the archived cases. The timed selection function reads only proposed edits.",
            scale=SCALE,
            affinity=sorted(os.sched_getaffinity(0))
            if hasattr(os, "sched_getaffinity")
            else None,
            medians=summaries(trials),
        )
        DEST.write_text(json.dumps(data, indent=2) + "\n")
    else:
        data = json.loads(DEST.read_text())
        require(outcome == data["outcome"], "decision replay")
        require(summaries(data["trials"]) == data["medians"], "timing replay")
    print("Work minimizer", outcome["winner"], outcome["counts"])
    print("Elapsed speedup this run", summaries(trials)["wall_ns"]["median_speedup"])


if __name__ == "__main__":
    main()
