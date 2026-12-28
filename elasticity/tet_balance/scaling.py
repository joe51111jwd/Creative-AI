"""A fixed five-cell edit with a growing exterior and ordinary rounded anchors."""

from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import io
import json
import os
import platform
from itertools import product
from pathlib import Path
from resource import RUSAGE_SELF, getrusage
from statistics import median
from time import process_time_ns as now

import numpy as np
from scipy.linalg import solveh_banded
from threadpoolctl import threadpool_limits

from editbounds.binary import rational
from editbounds.model import QM, TETS, Mesh, Q
from editbounds.reference import BandedFull, ExactFull, exact_misses

from . import Region, RoutedExterior, Tet, Tree

ROOT = Path(__file__).with_name("scale_data")
REPEATS = 3
LENGTHS = (4, 8, 16, 32, 64)


def _points(mesh):
    return {mesh.node(*p): p for p in product(range(mesh.nx + 1), range(3), range(3))}


def _cells(mesh, i):
    ids = mesh.cell(i)
    return [Tet(tuple(ids[v] for v in t)) for t in TETS]


def _prepare(mesh, cube):
    """Charge full intact numerical solution and full exact cache construction."""
    s = BandedFull(mesh)
    F = np.zeros((mesh.n, 3))
    F[:, 0] = s.f
    for j, d in enumerate(mesh.observations, 1):
        F[d, j] = 1
    U = solveh_banded(s.K, F, lower=True)
    trials = [{divmod(d, 3): float(x) for d, x in enumerate(row)} for row in U.T]
    xyz = _points(mesh)
    held = {(v, j) for v in xyz if v < 0 for j in range(3)}
    force = {divmod(d, 3): x for d, x in mesh.loads().items()}
    observations = [{divmod(d, 3): 1} for d in mesh.observations]
    outside = [c for i in range(mesh.nc) if i != cube for c in _cells(mesh, i)]
    exterior = Tree(Region(xyz, outside, held, force))
    cache = RoutedExterior.prepare(exterior, mesh.cell(cube), trials, observations)
    return cache, U


def _edit(cache, mesh, cube, k):
    cells = _cells(mesh, cube)
    del cells[k]
    patch = Tree(Region(cache.coordinates, cells))
    return cache.evaluate(patch, minimize=True)


def _payload(cache):
    values = [*cache.linear, cache.factor, *cache.center]
    for x in cache.coordinates.values():
        values.extend(x)
    for row in (*cache.trials, *cache.trace_residuals, *cache.modes):
        values.extend(row.values())
    values.extend(cache._energy.entries())
    values.extend(cache._stress.entries())
    bits = sum(abs(int(a.p)).bit_length() + int(a.q).bit_length() for a in values)
    return len(values), bits


def _remote(ref, U, trace):
    """Count actual nonzero residual entries outside the interface."""
    X = QM([[rational(float(x)) for x in row] for row in U])
    base = ref.mesh.loads()
    rhs = QM(
        [
            [base.get(i, 0), *(int(i == d) for d in ref.mesh.observations)]
            for i in range(ref.mesh.n)
        ]
    )
    R = rhs - ref.K * X
    return sum(
        R[i, j] != 0 for i in range(R.nrows()) if i // 3 not in trace for j in range(3)
    )


def _measure(mesh):
    cube = (mesh.nx // 2 - 1) * 4
    band = BandedFull(mesh)
    rows = [
        {
            "length": mesh.nx,
            "free_dofs": mesh.n,
            "exterior": 6 * (mesh.nc - 1),
            "cell": cube,
            "tet": k,
        }
        for k in range(6)
    ]
    seen = {}
    for repeat in range(1, REPEATS + 1):
        start = now()
        cache, U = _prepare(mesh, cube)
        setup = now() - start
        size, bits = _payload(cache)
        digest = hashlib.sha256(U.astype("<f8").tobytes()).hexdigest()
        for i in range(6):
            k = (i + repeat - 1) % 6
            row = rows[k]
            row[f"setup_{repeat}_ns"] = setup
            # Alternate method order. Only the solve and proof are in the timer.
            for method in ("local", "band") if (i + repeat) % 2 else ("band", "local"):
                start = now()
                if method == "local":
                    box = _edit(cache, mesh, cube, k)
                else:
                    numeric = band.solve(holes=[6 * cube + k])
                row[f"{method}_{repeat}_ns"] = now() - start
            state = (box.lo, box.hi, box.midpoint4, tuple(box.gram.entries()), digest)
            if seen.setdefault(k, state) != state:
                raise ArithmeticError(
                    "trial or exact prediction changed between repeats"
                )
            row.update(
                trial_sha256=digest,
                labels=len(cache.nodes),
                scalars=size,
                rational_bits=bits,
                **{f"lo{d}": v for d, v in enumerate(box.lo)},
                **{f"hi{d}": v for d, v in enumerate(box.hi)},
                **{f"band{d}": v for d, v in enumerate(numeric)},
            )
    start = now()
    ref = ExactFull(mesh)
    assembly = now() - start
    count = _remote(ref, U, cache.coordinates)
    for k, row in enumerate(rows):
        start = now()
        truth = ref.solve(holes=[6 * cube + k])
        row["reference_ns"] = now() - start
        row.update(
            reference_setup_ns=assembly,
            nonzero_remote=count,
            **{f"truth{d}": v for d, v in enumerate(truth)},
        )
    return rows


class _Box:
    def __init__(self, r):
        self.lo = [Q(str(r[f"lo{d}"])) for d in range(4)]
        self.hi = [Q(str(r[f"hi{d}"])) for d in range(4)]


def _summary(rows):
    if len(rows) != 6 or [int(r["tet"]) for r in rows] != list(range(6)):
        raise ValueError("need all six deletions")
    widths, band_error = [], []
    for r in rows:
        box = _Box(r)
        truth = [Q(str(r[f"truth{d}"])) for d in range(4)]
        if exact_misses(box, truth) or int(r["nonzero_remote"]) <= 0:
            raise ArithmeticError("missed exact reference or absent off-trace residual")
        widths.append((box.hi[0] - box.lo[0]) / truth[0])
        for j, t in enumerate(truth):
            v = float(t) ** 0.25 if j == 3 else float(t)
            band_error.append(abs(float(r[f"band{j}"]) - v) / max(1, abs(v)))
    keys = (
        "length",
        "free_dofs",
        "exterior",
        "cell",
        "labels",
        "scalars",
        "rational_bits",
        "nonzero_remote",
    )
    if any(len({int(r[key]) for r in rows}) != 1 for key in keys):
        raise ValueError("mismatched setup")
    summary = {key: int(rows[0][key]) for key in keys}
    for method in ("local", "band", "setup"):
        runs = [
            sum(int(r[f"{method}_{i}_ns"]) for r in rows) / 6e6
            for i in range(1, REPEATS + 1)
        ]
        summary[f"{method}_ms"] = median(runs)
    summary.update(
        median_width=float(median(widths)),
        max_width=float(max(widths)),
        band_max_error=max(band_error),
    )
    return summary


def _run(root, lengths, cpu):
    root.mkdir(parents=True, exist_ok=False)
    if hasattr(os, "sched_setaffinity"):
        cpu = min(os.sched_getaffinity(0)) if cpu is None else cpu
        if cpu not in os.sched_getaffinity(0):
            raise ValueError("CPU unavailable")
        os.sched_setaffinity(0, {cpu})
    start = now()
    metadata = {
        "cpu": cpu,
        "nice": os.nice(0),
        "lengths": lengths,
        "repeats": REPEATS,
        "machine": platform.machine(),
        "files": {},
        "summaries": [],
    }
    with threadpool_limits(limits=1):
        warm = Mesh(4, 2, 2)
        _edit(_prepare(warm, 4)[0], warm, 4, 0)
        BandedFull(warm).solve(holes=[24])
        for n in lengths:
            rows = _measure(Mesh(n, 2, 2))
            stats = _summary(rows)
            payload = io.StringIO(newline="")
            w = csv.DictWriter(payload, rows[0].keys(), lineterminator="\n")
            w.writeheader()
            w.writerows(rows)
            path = root / f"length-{n}.csv.gz"
            raw = gzip.compress(payload.getvalue().encode(), mtime=0)
            path.write_bytes(raw)
            metadata["files"][path.name] = hashlib.sha256(raw).hexdigest()
            metadata["summaries"].append(stats)
            print(stats, flush=True)
    metadata.update(
        total_cpu_ns=now() - start, peak_rss_kib=getrusage(RUSAGE_SELF).ru_maxrss
    )
    (root / "summary.json").write_text(
        json.dumps(metadata, indent=2, sort_keys=True) + "\n"
    )


def check(root):
    data = json.loads((root / "summary.json").read_text())
    if data["repeats"] != REPEATS:
        raise ValueError("repeat count")
    for n, stats in zip(data["lengths"], data["summaries"], strict=True):
        path = root / f"length-{n}.csv.gz"
        raw = path.read_bytes()
        if hashlib.sha256(raw).hexdigest() != data["files"][path.name]:
            raise ValueError("archive checksum")
        rows = list(csv.DictReader(io.StringIO(gzip.decompress(raw).decode())))
        if _summary(rows) != stats:
            raise ValueError("summary mismatch")
    print(
        "Verified", len(data["lengths"]) * 6, "exact references and all summary fields"
    )


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--root", type=Path, default=ROOT)
    args.add_argument("--cpu", type=int)
    args.add_argument("--lengths", type=int, nargs="+", default=LENGTHS)
    args.add_argument("--check", action="store_true")
    opts = args.parse_args()
    if not opts.check:
        if len(set(opts.lengths)) != len(opts.lengths) or any(
            n < 4 or n % 2 for n in opts.lengths
        ):
            raise ValueError("distinct even lengths >=4 required")
        _run(opts.root, opts.lengths, opts.cpu)
    check(opts.root)
