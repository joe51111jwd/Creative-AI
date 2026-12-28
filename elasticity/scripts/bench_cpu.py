"""Interleaved timing against complete double precision banded refactorizations.

Each run reconstructs its preparation, replays all archived queries, and
requires bit-for-bit equality of the rational bounds to the checked archives.
Use --cpu N for local reproducibility. Wall and process CPU are both logged.
"""

from __future__ import annotations

import argparse
import gc
import gzip
import math
import os
import resource
from pathlib import Path
from statistics import median
from time import perf_counter_ns, process_time_ns

from flint import ctx
from threadpoolctl import threadpool_limits

from editbounds.experiments import (
    BITS,
    COUNT,
    OUT,
    SIZES,
    hardware,
    quantiles,
    save_json,
    save_record,
)
from editbounds.patch import Ledger, PatchAnchor, template
from editbounds.quick import QuickCache, compile_quick, quick_anchor
from editbounds.reference import BandedFull
from editbounds.verified import Cache
from scripts.fast_audit import box_at, query_stream, read

UNITS = ("cpu", "wall")
SCALE = 10**9


def child_cpu():
    used = resource.getrusage(resource.RUSAGE_CHILDREN)
    return round((used.ru_utime + used.ru_stime) * SCALE)


def measure(function, *args, compile=False):
    if compile:
        before = child_cpu()
    t0 = perf_counter_ns()
    c0 = process_time_ns()
    value = function(*args)
    cpu, wall = process_time_ns() - c0, perf_counter_ns() - t0
    if compile:
        cpu += child_cpu() - before
    return value, {"cpu": cpu, "wall": wall}


def setup(method, mesh):
    if method == "full":
        return BandedFull(mesh).solve
    if method == "cap":
        return Cache.prepare(mesh, BITS).evaluate
    if method == "quick":
        return QuickCache.prepare(mesh, BITS).evaluate
    template.cache_clear()
    make = quick_anchor if method == "ledger" else PatchAnchor.prepare
    return Ledger(make(mesh, BITS)).set_cell


def produce(evaluate, query):
    box = evaluate(*query)
    return box, box.binary64()


def rotate(order, start):
    k = start % len(order)
    return order[k:] + order[:k]


def outside(rounded, values):
    return [
        j
        for j, (lo, v, hi) in enumerate(zip(rounded[0], values, rounded[1], strict=True))
        if not (lo <= v <= hi)
    ]


def summarize(methods, setup_ns, compiled, rows):
    measured = {}
    count = len(rows)
    for metric in UNITS:
        online = {m: sum(q[m][metric] for q in rows) for m in methods}
        total = {m: online[m] + setup_ns[m][metric] for m in methods}
        measured[metric] = {}
        for m in methods:
            one_time = compiled[metric] if m == "quick" else 0
            cold = total[m] + one_time
            delta = online["full"] - online[m]
            extra = setup_ns[m][metric] - setup_ns["full"][metric]
            entry = dict(
                setup_s=setup_ns[m][metric] / SCALE,
                total_online_s=online[m] / SCALE,
                mean_ms=online[m] * 1e3 / (count * SCALE),
                query_ms=quantiles([q[m][metric] / 1e6 for q in rows]),
                online_ratio=online["full"] / online[m],
                incl_setup_ratio=total["full"] / total[m],
                incl_compile_ratio=total["full"] / cold,
                break_even=(
                    max(1, math.ceil(count * extra / delta)) if delta > 0 else None
                ),
                break_even_incl_compile=(
                    max(1, math.ceil(count * (extra + one_time) / delta))
                    if delta > 0
                    else None
                ),
            )
            measured[metric][m] = entry
    return measured


def run_one(path, mesh, mode, methods, stream, inputs, repetition):
    evaluate, setup_ns = {}, {}
    compiled = dict.fromkeys(UNITS, 0)
    if mode == "cap":
        compile_quick.cache_clear()
        _, compiled = measure(compile_quick, compile=True)
    for name in rotate(methods, repetition):
        gc.collect()
        evaluate[name], setup_ns[name] = measure(setup, name, mesh)
    # Warm code/data once. For a mutable ledger, use a different state.
    q, r = stream[0]
    evaluate["full"](*r)
    for name in methods[1:]:
        fn = evaluate[name]
        if mode == "dispersed":
            fn = Ledger(fn.__self__.anchor).set_cell
        produce(fn, q)
    timing = []
    float_diff, differs = [], []
    tallies = {m: [0] * len(OUT) for m in methods[1:]}
    for i, (query, ref) in enumerate(stream):
        row = dict(i=i, rep=repetition)
        enclosures = {}
        for name in rotate(methods, repetition + i):
            if name == "full":
                y, row[name] = measure(evaluate[name], *ref)
            else:
                enclosures[name], row[name] = measure(produce, evaluate[name], query)
        if tuple(inputs[mode][i]["dpbsv"]) != y:
            float_diff.append(i)
            row.update(changed_dpbsv=y)
        for name, (box, rounded) in enclosures.items():
            saved = inputs[name][i]
            # Matching a validated rational archive transfers the correctness
            # check to this repeat. Check binary endpoints independently too.
            if box != box_at(saved) or rounded != box_at(saved).binary64():
                differs.append([name, i])
                row[name]["lo"] = list(map(str, box.lo))
                row[name]["hi"] = list(map(str, box.hi))
            bad = outside(rounded, y)
            row[name]["dpbsv_outside"] = bad
            for k in bad:
                tallies[name][k] += 1
        timing.append(row)
    stats = summarize(methods, setup_ns, compiled, timing)
    with gzip.open(path, "wt", compresslevel=6) as f:
        for row in timing:
            save_record(f, row)
    return dict(
        rep=repetition,
        path=path.name,
        setup_ns=setup_ns,
        compile_ns=compiled,
        solver_changes=float_diff,
        certificate_changes=differs,
        dpbsv_outside=tallies,
        **stats,
    )


def pooled(runs, methods):
    result = {}
    for key in UNITS:
        stats = {}
        for m in methods:
            rows = [r[key][m] for r in runs]
            stats[m] = {
                k: median(r[k] for r in rows)
                for k in rows[0]
                if k != "query_ms" and all(r[k] is not None for r in rows)
            }
            for k in ("median", "p95", "max"):
                stats[m][f"query_{k}_ms"] = median(r["query_ms"][k] for r in rows)
        result[key] = stats
    return result


def bench(a):
    if a.cpu is not None:
        os.sched_setaffinity(0, {a.cpu})
    a.out.mkdir(exist_ok=True, parents=True)
    ctx.threads = 1
    with threadpool_limits(limits=1):
        report = dict(
            hardware=hardware(),
            affinity=sorted(os.sched_getaffinity(0)),
            count=a.count,
            repeats=a.repeats,
            metrics=UNITS,
            outputs=OUT,
            source_folder=str(a.folder),
            results=[],
        )
        for mesh in SIZES:
            if a.mesh and mesh.n != a.mesh:
                continue
            for mode, name in (("cap", "quick"), ("dispersed", "ledger")):
                methods = ("full", mode, name)
                stream = list(query_stream(name, mesh, a.count))
                inputs = {
                    m: read(a.folder, f"{m}-{mesh.n}")[: a.count] for m in methods[1:]
                }
                runs = []
                for rep in range(a.repeats):
                    path = a.out / f"timing-{mode}-{mesh.n}-{rep}.jsonl.gz"
                    r = run_one(path, mesh, mode, methods, stream, inputs, rep)
                    runs.append(r)
                    print(
                        mesh.n,
                        mode,
                        rep,
                        "ratios +setup",
                        {m: round(r["cpu"][m]["incl_setup_ratio"], 3) for m in methods},
                        "changes",
                        len(r["certificate_changes"]),
                        flush=True,
                    )
                report["results"].append(
                    dict(
                        mesh=mesh.n, mode=mode, runs=runs, medians=pooled(runs, methods)
                    )
                )
                save_json(a.out / "timing.json", report)
                if any(r["certificate_changes"] for r in runs):
                    raise RuntimeError("timed results differ from validated archive")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cpu", type=int)
    parser.add_argument("--folder", type=Path, default=Path("results"))
    parser.add_argument("--out", type=Path, default=Path("results"))
    parser.add_argument("--mesh", type=int, choices=[m.n for m in SIZES])
    parser.add_argument("--count", type=int, default=COUNT)
    parser.add_argument("--repeats", type=int, default=3)
    args = parser.parse_args()
    if args.repeats < 1 or not 1 <= args.count <= COUNT:
        raise ValueError("invalid repetition or query count")
    bench(args)
