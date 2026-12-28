"""One-thread setup and exhaustive-query measurements in fresh Python processes.

The timed part has no reads from any results file. Optional checks and log
writes happen afterwards. Run with --measure for a new audit log in an empty
directory, --check for a fast consistency check against the recorded log.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import os
import platform
import resource
import subprocess
import sys
import time
from pathlib import Path
from statistics import median

import flint
import numpy as np
import scipy
from threadpoolctl import threadpool_info, threadpool_limits

from .cut_search_all import ALL, COUNT, HERE, AllCuts, N, Q, enclose, require

BENCH = "cut_search_time.json"
WORK, TIP = Q(256687, 100000), Q(734288, 100000)
BATCH = 32


def rank(boxes):
    require(len(boxes) == COUNT, "incomplete enumeration")
    au = [max(abs(b[1][0]), abs(b[1][1])) for b in boxes]
    eligible = [i for i, b in enumerate(boxes) if b[0][1] <= WORK and au[i] <= TIP]
    require(len(eligible) == COUNT, "feasibility unresolved")
    order = sorted(eligible, key=lambda i: boxes[i][3][0])
    a, b, c = order[:3]
    gap = boxes[b][3][0] - boxes[a][3][1]
    next_gap = boxes[c][3][0] - boxes[b][3][1]
    require(min(gap, next_gap) > 0, "unresolved top two")
    return {
        "feasible": len(eligible),
        "first": a,
        "second": b,
        "gap_lower": str(gap),
        "gap_after_second_lower": str(next_gap),
        "work_margin_lower": str(WORK - max(box[0][1] for box in boxes)),
        "tip_margin_lower": str(TIP - max(au)),
    }


def stamp():
    return time.process_time_ns(), time.perf_counter_ns()


def memory():
    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss


def digest(rows):
    return hashlib.sha256(
        json.dumps(rows, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()


def run():
    limits = [p["num_threads"] for p in threadpool_info() if p["user_api"] == "blas"]
    require(limits and all(n == 1 for n in limits), "BLAS threading")
    initial = memory()
    start = stamp()
    solver = AllCuts()
    assembled = stamp()
    solver.invert()
    peak_setup = memory()
    prepared = stamp()
    rows, boxes = [], []
    for i in range(0, COUNT, BATCH):
        for row, _ in solver.batch(np.arange(i, i + BATCH)):
            rows.append(row)
            boxes.append(enclose(row))
    result = rank(boxes)
    end = stamp()
    peak = memory()

    def interval(t1, t2):
        return {name: b - a for name, a, b in zip(("cpu_ns", "wall_ns"), t1, t2, strict=True)}

    timings = {
        "assembly": interval(start, assembled),
        "inverse": interval(assembled, prepared),
        "setup": interval(start, prepared),
        "queries": interval(prepared, end),
        "total": interval(start, end),
    }
    solver_data = {
        "inverse_bytes": solver.inverse.nbytes,
        "factor_bytes": solver.factor.nbytes,
        "matrix_nnz": solver.A.nnz,
        "rhs_setup": N + 1,
        "rhs_queries": 2 * COUNT,
        "integer_residual_passes": 3 * COUNT,
        "stress_slots": COUNT**2,
        "retained_stresses": COUNT * (COUNT - 1),
        "batch": BATCH,
    }
    return {
        "result": result,
        "summary_sha256": digest(rows),
        "timings": timings,
        "rss_peak_KiB": {"initial": initial, "through_setup": peak_setup, "total": peak},
        "sizes": solver_data,
        "affinity": sorted(os.sched_getaffinity(0)),
        "nice": os.getpriority(os.PRIO_PROCESS, 0),
        "blas_threads": limits,
    }


def summarize(runs, folder):
    require(len(runs) == 3, "repeat count")
    with gzip.open(folder / ALL, "rt") as stream:
        rows = [json.loads(row) for row in stream]
    sha, result = digest(rows), rank([enclose(a) for a in rows])
    names = ("assembly", "inverse", "setup", "queries", "total")
    medians = {}
    for r in runs:
        require(r["summary_sha256"] == sha and r["result"] == result, "rerun changed")
        require(r["sizes"] == runs[0]["sizes"], "solver layout changed")
        for k in ("cpu_ns", "wall_ns"):
            t = [r["timings"][n][k] for n in names]
            require(
                min(t) > 0 and t[0] + t[1] == t[2] and t[2] + t[3] == t[4], "timing accounting"
            )
    for name in names:
        medians[name] = {
            k: median(r["timings"][name][k] for r in runs) for k in ("cpu_ns", "wall_ns")
        }
    return {
        "median": medians,
        "peak_KiB": max(r["rss_peak_KiB"]["total"] for r in runs),
        "sha256": {
            name: hashlib.sha256((HERE / name).read_bytes()).hexdigest()
            for name in ["large_edges.py", "cut_search_all.py", "cut_search_time.py"]
        },
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path, default=HERE)
    flags = parser.add_mutually_exclusive_group()
    flags.add_argument("--measure", action="store_true")
    flags.add_argument("--check", action="store_true")
    flags.add_argument("--single", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.single:
        with threadpool_limits(limits=1):
            print(json.dumps(run()))
        return
    file = args.folder / BENCH
    if args.measure:
        require(not file.exists(), "measurement log exists")
        runs = []
        for i in range(3):
            data = subprocess.check_output(
                [sys.executable, "-m", "audit.cut_search_time", "--single"]
            )
            runs.append(json.loads(data))
            print("run", i + 1, runs[-1]["timings"], runs[-1]["rss_peak_KiB"], flush=True)
        summary = summarize(runs, args.folder)
        log = {
            "python": platform.python_version(),
            "numpy": np.__version__,
            "scipy": scipy.__version__,
            "python-flint": flint.__version__,
            "runs": runs,
            "summary": summary,
        }
        with file.open("x") as out:
            out.write(json.dumps(log, indent=2) + "\n")
    else:
        log = json.loads(file.read_text())
        summary = summarize(log["runs"], args.folder)
        require(summary == log["summary"], "invalid measurements")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
