"""Reproducible full-solve tests and single-threaded elapsed-time measurements."""

from __future__ import annotations

import argparse
import gzip
import json
import math
import platform
from collections import Counter
from dataclasses import asdict
from pathlib import Path
from time import perf_counter

import flint
import numpy as np
import scipy
from threadpoolctl import threadpool_info, threadpool_limits

from .model import ANCHOR, OUT, Mesh, Q, chain
from .reference import BandedFull, ExactFull, exact_misses
from .verified import Bounds, Cache

SEED = 20261228
COUNT = 2048
BITS = 160
EXACT_MESH = Mesh(5, 3, 2)


def clock_call(fun, *args):
    start = perf_counter()
    value = fun(*args)
    return value, perf_counter() - start


def quantiles(data):
    a = np.asarray(data)
    return dict(
        zip(
            ("min", "median", "p95", "max"),
            map(float, np.quantile(a, [0, 0.5, 0.95, 1])),
        )
    )


def by_out(rows):
    return {name: quantiles(col) for name, col in zip(OUT, zip(*rows), strict=True)}


def diag(box, y):
    """Secondary diagnostic. A rounded full solve need not lie in a near-exact box."""
    low, high = box.binary64()
    return [j for j in range(len(OUT)) if not (low[j] <= y[j] <= high[j])]


def binary_box(box):
    left, h = box.binary64()
    return Bounds(
        tuple(Q(*x.as_integer_ratio()) for x in left),
        tuple(Q(*x.as_integer_ratio()) for x in h),
    )


def widths(box):
    return [float(h - left) for left, h in zip(box.lo, box.hi)]


def scaled_widths(box):
    return [
        float((h - left) / max(Q(1), abs((h + left) / 2)))
        for left, h in zip(box.lo, box.hi)
    ]


def save_json(path, obj):
    path.write_text(json.dumps(obj, indent=2, allow_nan=False) + "\n")


def save_record(stream, row):
    stream.write(json.dumps(row, separators=(",", ":"), allow_nan=False) + "\n")


def exact_run(folder, count=COUNT, seed=SEED, mesh=EXACT_MESH):
    """Validate the unrounded enclosures, including all strict screening decisions."""
    designs = list(chain(count, seed))
    cache, tprep = clock_call(Cache.prepare, mesh, BITS)
    full, tprep_ref = clock_call(ExactFull, mesh)
    anchor = cache.evaluate(ANCHOR)
    initial = full.solve(ANCHOR)
    if exact_misses(anchor, initial):
        raise AssertionError("anchor failed")
    stress_limit = anchor.hi[3]
    best, truth_best, best_id = anchor, initial, -1
    widths_raw, widths_bin, widths_relative, cert_time, full_time = [], [], [], [], []
    misses, binary_misses, false_prunes, exclusions = [], [], [], Counter()
    with gzip.open(folder / "exact.jsonl.gz", "wt", compresslevel=6) as log:
        for i, (kind, design) in enumerate(designs):
            box, cert_s = clock_call(cache.evaluate, design)
            truth, full_s = clock_call(full.solve, design)
            cert_time.append(cert_s)
            full_time.append(full_s)
            binary = binary_box(box)
            widths_raw.append(widths(box))
            widths_bin.append(widths(binary))
            widths_relative.append(scaled_widths(binary))
            misses.extend([i, OUT[j]] for j in exact_misses(box, truth))
            binary_misses.extend([i, OUT[j]] for j in exact_misses(binary, truth))
            old = best_id
            if box.discard(best, stress_limit=stress_limit):
                verdict = "infeasible" if box.lo[3] > stress_limit else "no_improvement"
                if truth[3] <= stress_limit**4 and truth[0] < truth_best[0]:
                    false_prunes.append(i)
            elif box.hi[3] <= stress_limit and box.hi[0] < best.hi[0]:
                verdict = "incumbent"
                best, truth_best, best_id = box, truth, i
            else:
                verdict = "retain"
            exclusions[verdict] += 1
            save_record(
                log,
                dict(
                    i=i,
                    kind=kind,
                    design=asdict(design),
                    prior_best=old,
                    decision=verdict,
                    lo=list(map(str, box.lo)),
                    hi=list(map(str, box.hi)),
                    truth=list(map(str, truth)),
                    cert_s=cert_s,
                    full_s=full_s,
                ),
            )
            if (i + 1) % 256 == 0:
                print(
                    "exact",
                    i + 1,
                    "misses",
                    len(misses),
                    "incorrect prunes",
                    len(false_prunes),
                    flush=True,
                )
    result = dict(
        mesh=asdict(mesh),
        bits=BITS,
        seed=seed,
        count=count,
        operations=Counter(kind for kind, _ in designs),
        distinct_designs=len({d for _, d in designs}),
        min_free=mesh.n + 3,
        max_free=mesh.n + 15,
        min_tets=6 * mesh.nc + 2,
        max_tets=6 * mesh.nc + 6,
        anchor_truth=list(map(str, initial)),
        anchor_hi=list(map(str, anchor.hi)),
        stress_limit=str(stress_limit),
        screening=exclusions,
        false_prunes=false_prunes,
        best_id=best_id,
        best_C=float(truth_best[0]),
        misses=misses,
        binary64_misses=binary_misses,
        absolute_width=by_out(widths_raw),
        binary64_width=by_out(widths_bin),
        binary64_scaled_width=by_out(widths_relative),
        cert_setup_s=tprep,
        ref_setup_s=tprep_ref,
        cert_total_s=sum(cert_time),
        ref_total_s=sum(full_time),
        cert_each_s=quantiles(cert_time),
        ref_each_s=quantiles(full_time),
        speedup_exact=sum(full_time) / sum(cert_time),
    )
    save_json(folder / "exact.json", result)
    if misses or binary_misses or false_prunes:
        raise AssertionError("see exact.json")
    return result


def hardware():
    return dict(
        python=platform.python_version(),
        system=platform.platform(),
        cpu=next(
            (
                s.split(":")[1].strip()
                for s in Path("/proc/cpuinfo").read_text().splitlines()
                if s.startswith("model name")
            ),
            "unknown",
        ),
        numpy=np.__version__,
        scipy=scipy.__version__,
        flint=flint.__version__,
        threads=[
            {k: cfg[k] for k in ("internal_api", "num_threads", "version")}
            for cfg in threadpool_info()
        ],
    )


def dispersed_run(folder, count=COUNT, seed=SEED, mesh=EXACT_MESH):
    from .patch import Ledger, PatchAnchor, dispersed_chain

    anchor, prep = clock_call(PatchAnchor.prepare, mesh, BITS)
    ledger = Ledger(anchor)
    full, prep_ref = clock_call(ExactFull, mesh)
    start = ledger.bounds()
    widths_raw, relative, cert, ref, missed, double, lost, reset, seen = (
        [],
        [],
        [],
        [],
        [],
        [],
        [],
        [],
        set(),
    )
    bins = {}
    limit = min(16, mesh.nc)
    operations = Counter()
    with gzip.open(folder / "dispersed.jsonl.gz", "wt", compresslevel=6) as log:
        for i, (j, k) in enumerate(dispersed_chain(mesh, count, seed + 1, limit)):
            b, dur = clock_call(ledger.set_cell, j, k)
            holes = ledger.holes()
            y, seconds = clock_call(full.solve, None, holes)
            kind = "remove" if k is not None else "restore"
            operations[kind] += 1
            seen.add(holes)
            cert.append(dur)
            ref.append(seconds)
            bad = exact_misses(b, y)
            missed.extend([i, OUT[left]] for left in bad)
            double.extend([i, OUT[left]] for left in exact_misses(binary_box(b), y))
            if not holes and b != start:
                lost.append(i)
            if not holes:
                reset.append(i)
            widths_raw.append(widths(b))
            relative.append(scaled_widths(b))
            bins.setdefault(len(holes), []).append(widths(b))
            save_record(
                log,
                dict(
                    i=i,
                    cell=j,
                    missing=k,
                    holes=holes,
                    lo=list(map(str, b.lo)),
                    hi=list(map(str, b.hi)),
                    truth=list(map(str, y)),
                    cert_s=dur,
                    full_s=seconds,
                ),
            )
            if (i + 1) % 256 == 0:
                print(
                    "dispersed",
                    i + 1,
                    "misses",
                    len(missed),
                    "drift",
                    len(lost),
                    flush=True,
                )
    result = dict(
        mesh=asdict(mesh),
        bits=BITS,
        seed=seed + 1,
        count=count,
        max_holes=limit,
        distinct_designs=len(seen),
        operations=operations,
        misses=missed,
        binary64_misses=double,
        drift=lost,
        cancellations=len(reset),
        absolute_width=by_out(widths_raw),
        scaled_width=by_out(relative),
        widths_by_hole_count={k: by_out(v) for k, v in sorted(bins.items())},
        cert_setup_s=prep,
        ref_setup_s=prep_ref,
        cert_total_s=sum(cert),
        ref_total_s=sum(ref),
        cert_each_s=quantiles(cert),
        ref_each_s=quantiles(ref),
        speedup_exact=sum(ref) / sum(cert),
    )
    save_json(folder / "dispersed.json", result)
    if missed or double or lost:
        raise AssertionError("see dispersed.json")
    return result


SIZES = (EXACT_MESH, Mesh(16, 5, 4), Mesh(32, 8, 6))


def speed_sample(folder, mode, mesh, count, seed):
    from .patch import Ledger, PatchAnchor, dispersed_chain, template

    # Use identical cases for the validated algorithm and the baseline.
    full, baseline_setup = clock_call(BandedFull, mesh)
    if mode == "cap":
        cases = [d for _, d in chain(count, seed)]
        method, cert_setup = clock_call(Cache.prepare, mesh, BITS)
        evaluate = method.evaluate
        ref_cases = [(d, ()) for d in cases]
        cert_cases = [(d,) for d in cases]
        evaluate(ANCHOR)
        full.solve(ANCHOR)
    else:
        template.cache_clear()
        anchor, cert_setup = clock_call(PatchAnchor.prepare, mesh, BITS)
        cert_cases = list(dispersed_chain(mesh, count, seed + 1, 16))
        # Do not charge the refactorization for discovering active holes.
        active = {}
        ref_cases = []
        for j, k in cert_cases:
            if k is None:
                del active[j]
            else:
                active[j] = 6 * j + k
            ref_cases.append((None, tuple(sorted(active.values()))))
        Ledger(anchor).set_cell(0, 1)
        evaluate = Ledger(anchor).set_cell
        full.solve(None, (1,))

    def bounded(*case):
        box = evaluate(*case)
        return box, box.binary64()

    # Alternate order. All output assembly, intervals and binary export are timed.
    cert, base, widths_raw, widths_scaled, deviations = [], [], [], [], []
    flagged = [0] * len(OUT)
    flagged_rows = 0
    path = folder / f"{mode}-{mesh.n}.jsonl.gz"
    with gzip.open(path, "wt", compresslevel=5) as log:
        for i, (c, r) in enumerate(zip(cert_cases, ref_cases, strict=True)):
            if i % 2:
                y, tb = clock_call(full.solve, *r)
                (box, (lo, hi)), tc = clock_call(bounded, *c)
            else:
                (box, (lo, hi)), tc = clock_call(bounded, *c)
                y, tb = clock_call(full.solve, *r)
            cert.append(tc)
            base.append(tb)
            widths_raw.append(widths(box))
            widths_scaled.append(scaled_widths(box))
            outside = [j for j in range(len(OUT)) if not lo[j] <= y[j] <= hi[j]]
            for j in outside:
                flagged[j] += 1
            flagged_rows += bool(outside)
            deviations.append([max(lo[j] - v, v - hi[j], 0) for j, v in enumerate(y)])
            save_record(
                log,
                dict(
                    i=i,
                    design=asdict(c[0]) if mode == "cap" else None,
                    holes=r[1],
                    lo=list(map(str, box.lo)),
                    hi=list(map(str, box.hi)),
                    double_lo=lo,
                    double_hi=hi,
                    dpbsv=y,
                    outside=outside,
                    certification_s=tc,
                    banded_s=tb,
                ),
            )
    saving = (sum(base) - sum(cert)) / count
    result = dict(
        mesh=asdict(mesh),
        base_free=mesh.n,
        mode=mode,
        count=count,
        bits=BITS,
        seed=seed if mode == "cap" else seed + 1,
        path=path.name,
        certified_setup_s=cert_setup,
        double_setup_s=baseline_setup,
        certified_total_s=sum(cert),
        double_total_s=sum(base),
        certified_each_s=quantiles(cert),
        double_each_s=quantiles(base),
        online_speedup=sum(base) / sum(cert),
        including_setup_speedup=(baseline_setup + sum(base)) / (cert_setup + sum(cert)),
        break_even=max(0, math.ceil((cert_setup - baseline_setup) / saving))
        if saving > 0
        else None,
        double_outside_rows=flagged_rows,
        double_outside=dict(zip(OUT, flagged)),
        double_distance=by_out(deviations),
        absolute_width=by_out(widths_raw),
        scaled_width=by_out(widths_scaled),
    )
    print(
        mode,
        mesh.n,
        "online %.3fx incl. prep %.3fx"
        % (result["online_speedup"], result["including_setup_speedup"]),
        flush=True,
    )
    return result


def speed_run(folder, count, seed):
    rows = []
    for mesh in SIZES:
        for mode in ("cap", "dispersed"):
            rows.append(speed_sample(folder, mode, mesh, count, seed))
            save_json(folder / "speed.json", rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run", choices=["exact", "speed", "dispersed", "all"])
    parser.add_argument("--folder", type=Path, default=Path("results"))
    parser.add_argument("--count", type=int, default=COUNT)
    parser.add_argument("--seed", type=int, default=SEED)
    args = parser.parse_args()
    args.folder.mkdir(exist_ok=True, parents=True)
    with threadpool_limits(limits=1):
        save_json(args.folder / "machine.json", hardware())
        if args.run in ("all", "exact"):
            exact_run(args.folder, args.count, args.seed)
        if args.run in ("all", "speed"):
            speed_run(args.folder, args.count, args.seed)
        if args.run in ("all", "dispersed"):
            dispersed_run(args.folder, args.count, args.seed)


if __name__ == "__main__":
    main()
