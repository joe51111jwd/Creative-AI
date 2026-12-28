"""Supplemental screen with six banded response solves per cut and no dense inverse.

Every repetition starts the local screen afresh. The actual survivor set,
witnesses and winner are compared with the dense hybrid after timing ends.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from hashlib import sha256
from pathlib import Path
from statistics import median

import numpy as np
from scipy.linalg import cholesky_banded
from threadpoolctl import threadpool_info, threadpool_limits

from editbounds.model import Mesh
from editbounds.taylor import TaylorLedger

from .cut_search_all import HERE, SHAPE, AllCuts, D, N, moment_interval, require
from .cut_search_hybrid import LOG as HYBRID
from .cut_search_hybrid import Screen, scan
from .cut_search_time import BATCH, digest, memory, stamp
from .large_edges import M

LOG = "cut_search_rank6.json"


def split(matrix):
    """An exact full-column factorization of one 60 Ke into 12x6 and 6x12."""
    a = M(matrix.tolist())
    rr, rank = a.rref()
    require(rank == 6, "unexpected element rank")
    pivots = [next(j for j in range(12) if rr[i, j]) for i in range(rank)]
    u = M([[a[i, j] for j in pivots] for i in range(12)])
    v = M([[rr[i, j] for j in range(12)] for i in range(rank)])
    require(u * v == a, "invalid rank factorization")
    return np.asarray(u.tolist(), dtype=float), np.asarray(v.tolist(), dtype=float)


class RankSix(AllCuts):
    def prepare(self):
        coo = self.A.tocoo()
        take = coo.row >= coo.col
        gap = coo.row[take] - coo.col[take]
        band = np.zeros((int(gap.max()) + 1, N), order="F")
        band[gap, coo.col[take]] = coo.data[take]
        self.factor = cholesky_banded(band, lower=True, overwrite_ab=True)
        self.intact = self.solve(self.f)
        l, r = zip(*(split(a) for a in self.local), strict=True)
        self.left, self.right = np.asarray(l), np.asarray(r)
        self.calls = 0
        self.extra_rhs = 0

    def batch(self, cuts):
        size = len(cuts)
        rows = self.ids[cuts]
        ke = self.local[cuts % 6]
        left, right = self.left[cuts % 6], self.right[cuts % 6]
        # Free rows within any one tetrahedron are distinct. Clamp rows vanish.
        f = np.zeros((N, size, 6))
        b, j = np.nonzero(rows != N)
        f[rows[b, j], b] = left[b, j]
        response = np.zeros((N + 1, size, 6))
        response[:N] = self.solve(f.reshape(N, 6 * size)).reshape(N, size, 6)
        self.extra_rhs += 6 * size
        del f
        k = np.arange(size)[:, None]
        op = np.eye(6) - right @ response[rows, k, :]

        def update(base):
            # t = (I - R P A^-1 P' L)^-1 R P base.
            u = np.zeros((N + 1, size))
            u[:N] = base.reshape(N, -1)
            t = np.linalg.solve(op, right @ u[rows, k, None])
            return u + np.einsum("ibj,bj->ib", response, t[..., 0])

        def integers(x):
            require(np.isfinite(x).all() and np.abs(x).max() <= 14 * D, "invalid digits")
            return np.ascontiguousarray(np.rint(x), dtype=np.int64)

        x = integers(D * update(self.intact))
        for _ in range(2):
            r = self.residual(x, rows, ke)
            x -= integers(update(self.solve(r.astype(float))))
            self.extra_rhs += size
        r = self.residual(x, rows, ke)
        require(np.abs(r).max() < (1 << 63) // N, "residual sum")
        rho = np.abs(r).sum(axis=0)
        low, high = moment_interval(x, self.pairs, cuts)
        for b, i in enumerate(cuts):
            u = x[:N, b]
            self.calls += 1
            yield {
                "i": int(i),
                "sha256": sha256(u.astype("<i8").tobytes()).hexdigest(),
                "work60": int(self.f @ u),
                "tip": int(u[5861]),
                "mid": int(u[3004]),
                "rho60": int(rho[b]),
                "moment": [low[b], high[b]],
            }


def run():
    limits = [i["num_threads"] for i in threadpool_info() if i["user_api"] == "blas"]
    require(limits and all(x == 1 for x in limits), "BLAS thread count")
    start_mem = memory()
    start = stamp()
    ledger = TaylorLedger.prepare(Mesh(*SHAPE))
    prepared = stamp()
    proposals = scan(ledger)
    scan_mem = memory()
    screened = stamp()
    solver = RankSix()
    solver.prepare()
    setup_mem = memory()
    ready = stamp()
    screen = Screen(proposals)
    result = screen.refine(1, lambda ids: solver.batch(np.asarray(ids)))
    end = stamp()
    peak = memory()
    count = result["calls"]
    require(count == solver.calls and solver.extra_rhs == 8 * count, "missing trials")
    result["rhs_queries"] = solver.extra_rhs

    def span(*spans):
        return {
            k: sum(b[j] - a[j] for a, b in spans) for j, k in enumerate(("cpu_ns", "wall_ns"))
        }

    endpoint_rows = [[[str(a), str(b)] for a, b in box] for box in proposals]
    return {
        "result": result,
        "summary_sha256": digest(screen.rows),
        "proposal_sha256": digest(endpoint_rows),
        "timings": {
            "ledger_setup": span((start, prepared)),
            "scan": span((prepared, screened)),
            "band_and_templates": span((screened, ready)),
            "refinement": span((ready, end)),
            "setup": span((start, prepared), (screened, ready)),
            "queries": span((prepared, screened), (ready, end)),
            "total": span((start, end)),
        },
        "peak_KiB": {
            "initial": start_mem,
            "through_scan": scan_mem,
            "through_setup": setup_mem,
            "total": peak,
        },
        "band_bytes": solver.factor.nbytes,
        "response_bytes_max": (N + 1) * 6 * BATCH * 8,
        "rhs_setup": 1,
        "uncertified": count - solver.calls,
        "affinity": sorted(os.sched_getaffinity(0)),
        "nice": os.getpriority(os.PRIO_PROCESS, 0),
        "blas_threads": limits,
    }


def summarize(runs, folder):
    reference = json.loads((folder / HYBRID).read_text())["runs"][0]["result"]
    expected = reference["winner_only"].copy()
    expected["rhs_queries"] = 8 * expected["calls"]
    require(len(runs) == 3, "repeat count")
    for row in runs:
        require(
            row["proposal_sha256"] == reference["proposal_sha256"]
            and row["summary_sha256"] == reference["first_rows_sha256"]
            and row["result"] == expected
            and row["uncertified"] == 0,
            "disagreement with the dense hybrid",
        )
        for k in ("cpu_ns", "wall_ns"):
            t = {n: v[k] for n, v in row["timings"].items()}
            require(
                min(t.values()) > 0
                and t["ledger_setup"] + t["band_and_templates"] == t["setup"]
                and t["scan"] + t["refinement"] == t["queries"]
                and t["setup"] + t["queries"] == t["total"],
                "timing mismatch",
            )
    return {
        "median": {
            name: {
                k: median(r["timings"][name][k] for r in runs) for k in ("cpu_ns", "wall_ns")
            }
            for name in runs[0]["timings"]
        },
        "peak_KiB": max(r["peak_KiB"]["total"] for r in runs),
        "sources": {
            name: sha256((HERE / name).read_bytes()).hexdigest()
            for name in ("cut_search_rank6.py", "cut_search_hybrid.py", "cut_search_all.py")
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
            data = subprocess.check_output(
                [sys.executable, "-m", "audit.cut_search_rank6", "--single"]
            )
            row = json.loads(data)
            runs.append(row)
            print(
                "run",
                i + 1,
                row["timings"]["total"],
                row["peak_KiB"],
                row["summary_sha256"],
                flush=True,
            )
        summary = summarize(runs, args.folder)
        with file.open("x") as out:
            out.write(json.dumps({"runs": runs, "summary": summary}, indent=2) + "\n")
    else:
        data = json.loads(file.read_text())
        summary = summarize(data["runs"], args.folder)
        require(summary == data["summary"], "measurement changed")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
