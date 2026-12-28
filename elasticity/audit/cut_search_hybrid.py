"""Taylor lower-bound screening with an independent dense-inverse residual verifier.

No results files enter the measured child processes. The parent checks their
records against a deterministic replay after all timing windows have closed.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from bisect import bisect_right
from hashlib import sha256
from heapq import nsmallest
from pathlib import Path
from statistics import median

import numpy as np
from threadpoolctl import threadpool_info, threadpool_limits

from editbounds.model import Mesh
from editbounds.taylor import TaylorLedger

from .cut_search_all import ALL, COUNT, HERE, SHAPE, AllCuts, Q, enclose, require
from .cut_search_direct import read
from .cut_search_time import BATCH, TIP, WORK, digest, memory, stamp
from .large_edges import RESULTS

LOG = "cut_search_hybrid.json"


def feasible(b):
    return b[0][1] <= WORK and max(map(abs, b[1])) <= TIP


def scan(ledger):
    original = ledger.bounds()
    boxes = []
    for j in range(COUNT // 6):
        for k in range(6):
            a = ledger.set_cell(j, k)
            boxes.append(tuple(zip(a.lo, a.hi, strict=True)))
        require(ledger.set_cell(j, None) == original, "failed reversal")
    return boxes


class Screen:
    def __init__(self, proposals):
        self.boxes = proposals.copy()
        self.order = sorted(range(COUNT), key=lambda i: proposals[i][-1][0])
        self.lower = [proposals[i][-1][0] for i in self.order]
        self.rows = []

    def refine(self, k, oracle):
        # Each stage uses upper bounds only from conclusively feasible designs.
        # Bounds can only tighten. The strict comparison preserves ties.
        while True:
            incumbents = nsmallest(k, (b[-1][1] for b in self.boxes if feasible(b)))
            frontier = (
                bisect_right(self.lower, incumbents[-1]) if len(incumbents) == k else COUNT
            )
            start = len(self.rows)
            if start >= frontier:
                break
            ids = self.order[start : min(frontier, start + BATCH)]
            for i, row in zip(ids, oracle(ids), strict=True):
                require(i == row["i"], "oracle identity")
                self.rows.append(row)
                merged = tuple(
                    (max(a, c), min(b, d))
                    for (a, b), (c, d) in zip(self.boxes[i], enclose(row), strict=True)
                )
                require(all(a <= b for a, b in merged), "inconsistent interval intersection")
                self.boxes[i] = merged
        require(all(feasible(b) for b in self.boxes), "unresolved feasibility")
        order = sorted(range(COUNT), key=lambda i: self.boxes[i][-1][0])
        winners = order[:k]
        gaps = [
            self.boxes[j][-1][0] - self.boxes[i][-1][1]
            for i, j in zip(winners, order[1 : k + 1], strict=True)
        ]
        require(min(gaps) > 0, "top ranks not separated")
        return {
            "verified_order": winners,
            "stress": [list(map(str, self.boxes[i][-1])) for i in winners],
            "strict_gap_lower": list(map(str, gaps)),
            "feasible": len(self.boxes),
            "calls": len(self.rows),
            "final_frontier": frontier,
            "rhs_queries": 2 * len(self.rows),
            "integer_residual_passes": 3 * len(self.rows),
            "stress_slots": COUNT * len(self.rows),
            "active_stresses": (COUNT - 1) * len(self.rows),
        }


def signature(proposals, screen, one, two):
    identity = [[[str(a), str(b)] for a, b in box] for box in proposals]
    return {
        "proposal_sha256": digest(identity),
        "first_rows_sha256": digest(screen.rows[: one["calls"]]),
        "top_two_rows_sha256": digest(screen.rows),
        "winner_only": one,
        "including_runner_up": two,
    }


def run():
    counts = [a["num_threads"] for a in threadpool_info() if a["user_api"] == "blas"]
    require(counts and all(n == 1 for n in counts), "BLAS thread count")
    initial = memory()
    t0 = stamp()
    ledger = TaylorLedger.prepare(Mesh(*SHAPE))
    setup_peak = memory()
    t1 = stamp()
    proposals = scan(ledger)
    scan_peak = memory()
    t2 = stamp()
    solver = AllCuts()
    solver.invert()
    dense_peak = memory()
    t3 = stamp()

    def oracle(ids):
        for row, _ in solver.batch(np.asarray(ids)):
            yield row

    screen = Screen(proposals)
    one = screen.refine(1, oracle)
    t4 = stamp()
    first_peak = memory()
    two = screen.refine(2, oracle)
    t5 = stamp()
    peak = memory()

    def elapsed(*segments):
        return {
            k: sum(t[j] - s[j] for s, t in segments)
            for j, k in enumerate(("cpu_ns", "wall_ns"))
        }

    timings = {
        "ledger_setup": elapsed((t0, t1)),
        "scan": elapsed((t1, t2)),
        "dense_setup": elapsed((t2, t3)),
        "total_setup": elapsed((t0, t1), (t2, t3)),
        "first_refinement": elapsed((t3, t4)),
        "first_queries": elapsed((t1, t2), (t3, t4)),
        "first_total": elapsed((t0, t4)),
        "runner_extension": elapsed((t4, t5)),
        "both_total": elapsed((t0, t5)),
    }
    return {
        "result": signature(proposals, screen, one, two),
        "timings": timings,
        "inverse_bytes": solver.inverse.nbytes,
        "peak_KiB": {
            "initial": initial,
            "ledger_setup": setup_peak,
            "scan": scan_peak,
            "dense_setup": dense_peak,
            "winner": first_peak,
            "both": peak,
        },
        "affinity": sorted(os.sched_getaffinity(0)),
        "nice": os.getpriority(os.PRIO_PROCESS, 0),
        "blas_threads": counts,
    }


def summarize(runs, folder):
    require(len(runs) == 3, "replication count")
    candidates = read(RESULTS / "one-hole-search.jsonl.gz")
    boxes = [
        tuple(zip(map(Q, row["lo"]), map(Q, row["hi"]), strict=True)) for row in candidates
    ]
    all_rows = read(folder / ALL)
    screen = Screen(boxes)

    def oracle(ids):
        return [all_rows[i] for i in ids]

    one = screen.refine(1, oracle)
    two = screen.refine(2, oracle)
    expected = signature(boxes, screen, one, two)
    for data in runs:
        require(expected == data["result"], "replay disagreement")
        for k in ("cpu_ns", "wall_ns"):
            t = {a: b[k] for a, b in data["timings"].items()}
            require(
                min(t.values()) > 0
                and t["ledger_setup"] + t["dense_setup"] == t["total_setup"]
                and t["scan"] + t["first_refinement"] == t["first_queries"]
                and t["first_queries"] + t["total_setup"] == t["first_total"]
                and t["first_total"] + t["runner_extension"] == t["both_total"],
                "accounting",
            )
    return {
        "median": {
            n: {k: median(d["timings"][n][k] for d in runs) for k in ("cpu_ns", "wall_ns")}
            for n in runs[0]["timings"]
        },
        "peak_KiB": {
            name: max(d["peak_KiB"][name] for d in runs) for name in runs[0]["peak_KiB"]
        },
        "sha256": {
            str(name): sha256((HERE / name).read_bytes()).hexdigest()
            for name in [
                "cut_search_all.py",
                "cut_search_time.py",
                "cut_search_hybrid.py",
                "large_edges.py",
                "../editbounds/taylor.py",
                "../editbounds/gradient.py",
                "../editbounds/patch.py",
                "../editbounds/model.py",
                "../editbounds/quick.py",
            ]
        },
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--folder", type=Path, default=HERE)
    mode = p.add_mutually_exclusive_group()
    mode.add_argument("--measure", action="store_true")
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--single", action="store_true", help=argparse.SUPPRESS)
    args = p.parse_args()
    if args.single:
        with threadpool_limits(limits=1):
            print(json.dumps(run()))
        return
    file = args.folder / LOG
    if args.measure:
        require(not file.exists(), "measurement log exists")
        runs = []
        for i in range(3):
            info = subprocess.check_output(
                [sys.executable, "-m", "audit.cut_search_hybrid", "--single"]
            )
            r = json.loads(info)
            runs.append(r)
            print(
                "run",
                i + 1,
                r["timings"]["first_total"],
                r["timings"]["both_total"],
                r["peak_KiB"],
                flush=True,
            )
        summary = summarize(runs, args.folder)
        with file.open("x") as out:
            out.write(json.dumps({"runs": runs, "summary": summary}, indent=2) + "\n")
    else:
        data = json.loads(file.read_text())
        runs = data["runs"]
        summary = summarize(runs, args.folder)
        require(summary == data["summary"], "changed hybrid log")
    print(json.dumps({"result": runs[0]["result"], "summary": summary}, indent=2))


if __name__ == "__main__":
    main()
