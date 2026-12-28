"""Controlled binary64 trace reanalysis for the fixed-interface P1 cap stream.

The scan and Gram methods are conventional numerical approximations. Neither
one verifies its result or supplies safe pruning decisions. They share the
same exterior solve, local stiffness assembly, point rows and Cholesky solve.
Only the exterior fourth moment changes. QuickCache and BandedFull are the
existing certified implementation and double-precision full re-solve.

Run python -m scripts.float_trace --check to replay a recorded comparison.
"""

from __future__ import annotations

import argparse
import gc
import gzip
import json
import os
from dataclasses import asdict, dataclass
from hashlib import sha256
from itertools import permutations
from math import isfinite
from pathlib import Path
from statistics import median

import numba
import numpy as np
from flint import ctx
from numba import njit
from scipy.linalg import cho_solve_banded, cholesky_banded
from threadpoolctl import threadpool_limits

from editbounds import Bounds
from editbounds.binary import directed, rational
from editbounds.experiments import (
    BITS,
    COUNT,
    EXACT_MESH,
    SEED,
    SIZES,
    by_out,
    hardware,
    quantiles,
    save_json,
    save_record,
)
from editbounds.model import ANCHOR, EPS, OUT, Design, Mesh, Q, chain, dofs
from editbounds.quick import QuickCache, compile_quick
from editbounds.reference import BandedFull, exact_misses
from scripts.bench_cpu import measure, rotate
from scripts.fast_audit import box_at, read

NTRACE = 12
EPS4 = float(EPS) ** 4
METHODS = ("full", "rebuild", "scan", "gram", "quick")
ORDERS = tuple(permutations(METHODS))
CLOCKS = ("cpu", "wall")


def _parameters(design: Design):
    if not isinstance(design, Design):
        raise TypeError("expected a Design")
    values = [design.height]
    for fin in design.fins:
        values.extend((0, 0, 0) if fin is None else (fin.depth, fin.offset, fin.shear))
    return np.asarray(values, dtype=np.float64) / 256.0


@njit
def _basis(vertices, gradient):
    """Barycentric gradients by cofactors, accepting either orientation."""
    edges = vertices[1:] - vertices[0]
    for i in range(3):
        u = edges[(i + 1) % 3]
        v = edges[(i + 2) % 3]
        gradient[i + 1, 0] = u[1] * v[2] - u[2] * v[1]
        gradient[i + 1, 1] = u[2] * v[0] - u[0] * v[2]
        gradient[i + 1, 2] = u[0] * v[1] - u[1] * v[0]
    det = 0.0
    for j in range(3):
        det += edges[0, j] * gradient[1, j]
    if det == 0.0:
        raise ValueError("flat cap tetrahedron")
    for j in range(3):
        sum3 = 0.0
        for i in range(1, 4):
            gradient[i, j] /= det
            sum3 += gradient[i, j]
        gradient[0, j] = -sum3
    return abs(det) / 6.0


@njit(inline="always")
def _moment(u, ids, g, mu):
    xx = yy = zz = xy = yz = zx = 0.0
    for i in range(4):
        a, b, c = u[ids[i, 0]], u[ids[i, 1]], u[ids[i, 2]]
        x, y, z = g[i, 0], g[i, 1], g[i, 2]
        xx += a * x
        yy += b * y
        zz += c * z
        xy += a * y + b * x
        yz += b * z + c * y
        zx += c * x + a * z
    q = mu**2 * (
        2 * ((xx - yy) ** 2 + (yy - zz) ** 2 + (zz - xx) ** 2)
        + 3 * (xy * xy + yz * yz + zx * zx)
    )
    return q * q


@njit
def _local(S, b, c0, rows, parameters):
    """Assemble the active cap in the trace frame, then solve its SPD system."""
    xyz = np.zeros((9, 3))
    xyz[1, 1] = xyz[2, 1] = xyz[2, 2] = xyz[3, 2] = 1.0
    xyz[4] = (parameters[0], 0.5, 0.5)
    t = np.empty((6, 4), dtype=np.int64)
    t[0] = (0, 1, 2, 4)
    t[1] = (0, 2, 3, 4)
    mu = np.ones(6)
    count = 2
    for side in range(4):
        p = 3 * side + 1
        depth, offset = parameters[p], parameters[p + 1]
        if depth == 0:
            continue
        apex = count + 3
        xyz[apex] = (depth, 0.5, 0.5)
        if side == 0:
            xyz[apex, 2] = -offset
        elif side == 1:
            xyz[apex, 1] = 1 + offset
        elif side == 2:
            xyz[apex, 2] = 1 + offset
        else:
            xyz[apex, 1] = -offset
        mu[count] = parameters[p + 2]
        t[count] = (side, (side + 1) % 4, 4, apex)
        count += 1

    n = 3 * (count + 3)
    K = np.zeros((n, n))
    f = np.zeros(n)
    K[:12, :12] = S
    f[:12] = b
    f[12], f[13], f[14] = -0.5, 0.1, -1.0
    gradients = np.empty((count, 4, 3))
    ids = np.empty((count, 4, 3), dtype=np.int64)
    for e in range(count):
        g = gradients[e]
        scale = mu[e] * _basis(xyz[t[e]], g)
        for a in range(4):
            for i in range(3):
                ids[e, a, i] = 3 * t[e, a] + i
        # Lambda equals mu on this benchmark.
        for a in range(4):
            for d in range(4):
                dot = g[a, 0] * g[d, 0] + g[a, 1] * g[d, 1] + g[a, 2] * g[d, 2]
                for i in range(3):
                    for j in range(3):
                        v = g[a, i] * g[d, j] + g[a, j] * g[d, i] + (dot if i == j else 0.0)
                        K[ids[e, a, i], ids[e, d, j]] += scale * v

    L = np.linalg.cholesky(K)
    u = f.copy()
    for i in range(n):
        for j in range(i):
            u[i] -= L[i, j] * u[j]
        u[i] /= L[i, i]
    for i in range(n - 1, -1, -1):
        for j in range(i + 1, n):
            u[i] -= L[j, i] * u[j]
        u[i] /= L[i, i]
    c = c0
    for i in range(n):
        c += f[i] * u[i]
    tip, mid = rows[0, 0], rows[1, 0]
    for i in range(12):
        tip += rows[0, 1 + i] * u[i]
        mid += rows[1, 1 + i] * u[i]
    added = 0.0
    for e in range(count):
        added += _moment(u, ids[e], gradients[e], mu[e])
    return u[:12].copy(), c, tip, mid, added


@njit
def _scan(response, gather, gradients, trace):
    """Recover every beam displacement, then traverse all exterior elements."""
    u = np.empty(response.shape[0])
    for i in range(len(u)):
        value = response[i, 0]
        for j in range(12):
            value += response[i, j + 1] * trace[j]
        u[i] = value
    total = 0.0
    for e in range(len(gather)):
        total += _moment(u, gather[e], gradients[e], 1.0)
    return total


@njit
def _contract(gram, center, trace):
    t = np.empty(13)
    t[0] = 1.0
    t[1:] = trace - center
    z = np.empty(91)
    pos = 0
    for i in range(13):
        for j in range(i, 13):
            z[pos] = t[i] * t[j]
            pos += 1
    return z @ (gram @ z)


def _gram(response, gather, gradients, center):
    """Pack the quadratic forms of vm² in the shifted trace coordinates."""
    affine = response.copy()
    affine[:, 0] += response[:, 1:] @ center
    fields = affine[gather].reshape(-1, 4, 3 * 13)
    d = (gradients.transpose(0, 2, 1) @ fields).reshape(-1, 3, 3, 13)
    i, j = [0, 1, 2], [1, 2, 0]
    normal = d[:, i, i] - d[:, j, j]
    shear = d[:, i, j] + d[:, j, i]
    B = 2 * (normal.transpose(0, 2, 1) @ normal) + 3 * (shear.transpose(0, 2, 1) @ shear)
    a, b = np.triu_indices(13)
    coeff = B[:, a, b]
    coeff[:, a != b] *= 2
    return np.ascontiguousarray(coeff.T @ coeff)


def _exterior(mesh):
    """Solve K_rr [c,H] = [f_r,-K_rt] for nontrace rows r and trace rows t."""
    body = BandedFull(mesh)
    K = body.K
    t = np.array(dofs(mesh.trace))
    # Save the original trace columns directly from lower band storage.
    i = np.arange(mesh.n)[:, None]
    band, col = np.abs(i - t), np.minimum(i, t)
    mask = band < K.shape[0]
    coupling = np.zeros((mesh.n, NTRACE))
    coupling[mask] = K[band[mask], col[mask]]
    # Decouple trace rows in place, prescribing zero for c and identity for H.
    K[:, t] = 0.0
    for v in t:
        off = np.arange(1, min(K.shape[0], v + 1))
        K[off, v - off] = 0.0
    K[0, t] = 1.0
    rhs = np.empty((mesh.n, 1 + NTRACE), order="F")
    rhs[:, 0] = body.f
    rhs[:, 1:] = -coupling
    rhs[t, 0] = 0.0
    rhs[t, 1:] = np.eye(NTRACE)
    factor = cholesky_banded(K, lower=True, overwrite_ab=True)
    x = cho_solve_banded((factor, True), rhs, overwrite_b=True)
    projection = coupling.T @ x
    S = projection[:, 1:]
    S = np.ascontiguousarray((S + S.T) * 0.5)
    b = body.f[t] - projection[:, 0]
    c0 = float(body.f @ x[:, 0])
    rows = np.ascontiguousarray(x[list(mesh.observations)])
    # The extra row represents every clamped scalar coordinate.
    response = np.zeros((mesh.n + 1, NTRACE + 1))
    response[:-1] = x
    gather = body.gather.reshape(-1, 4, 3)
    return (S, b, c0, rows), (response, gather, body.grad)


@dataclass(slots=True)
class FloatTrace:
    """Unverified trace evaluator. Results are point estimates, never bounds."""

    local: tuple
    exterior: tuple
    packed: bool

    @classmethod
    def prepare(cls, mesh: Mesh, *, packed=True):
        local, exterior = _exterior(mesh)
        if packed:
            center = _local(*local, _parameters(ANCHOR))[0]
            exterior = (_gram(*exterior, center), center)
        return cls(local, exterior, packed)

    @property
    def payload_bytes(self):
        return sum(
            a.nbytes if isinstance(a, np.ndarray) else 8 for a in (*self.local, *self.exterior)
        )

    def solve(self, design: Design):
        trace, c, tip, mid, added = _local(*self.local, _parameters(design))
        fixed = (
            _contract(*self.exterior, trace) if self.packed else _scan(*self.exterior, trace)
        )
        if fixed < 0:
            raise ArithmeticError("negative approximate fourth moment")
        out = c, tip, mid, (EPS4 + fixed + added) ** 0.25
        if not all(isfinite(x) for x in out):
            raise ArithmeticError("nonfinite binary64 trace estimate")
        return out


@dataclass
class Archive:
    designs: list
    tight: list
    quick: list
    full: list
    truth: list
    digests: dict


def _sources():
    root = Path(__file__).resolve().parents[1]
    paths = [f"scripts/{name}.py" for name in ("float_trace", "bench_cpu", "fast_audit")]
    paths.extend(
        f"editbounds/{name}"
        for name in (
            "model.py",
            "quick.py",
            "fast.py",
            "fast.cpp",
            "fast_setup.cpp",
            "reference.py",
            "verified.py",
            "precision.py",
            "binary.py",
            "experiments.py",
        )
    )
    return {path: _digest(root / path) for path in paths}


def _digest(path):
    return sha256(path.read_bytes()).hexdigest()


def archived(folder, mesh, count):
    """Require the same ordered archived prefix, including every repeated design."""
    tight, quick, full, truth = [], [], [], []
    sources = [f"cap-{mesh.n}", f"quick-{mesh.n}"]
    if mesh == EXACT_MESH:
        sources.append("exact")
    files = [read(folder, name)[:count] for name in sources]
    designs = [d for _, d in chain(count, SEED)]
    for i, design in enumerate(designs):
        desc = asdict(design)
        desc["fins"] = list(desc["fins"])
        if any(src[i]["design"] != desc or src[i].get("holes", []) for src in files):
            raise ValueError(f"mismatched cap inputs at {mesh.n}/{i}")
        record = files[0][i]
        tight.append(box_at(record))
        quick.append(box_at(files[1][i]))
        full.append(tuple(record["dpbsv"]))
        if tight[-1].binary64() != (tuple(record["double_lo"]), tuple(record["double_hi"])):
            raise ValueError("archive binary64 export changed")
        if mesh == EXACT_MESH:
            truth.append(tuple(map(Q, files[2][i]["truth"])))
            if exact_misses(tight[-1], truth[-1]):
                raise ValueError("archive misses the exact full solve")
    digests = {name: _digest(folder / f"{name}.jsonl.gz") for name in sources}
    return Archive(designs, tight, quick, full, truth, digests)


def _warm_local():
    return _local(np.eye(12), np.zeros(12), 0.0, np.zeros((2, 13)), _parameters(ANCHOR))[0]


def _compile():
    """Charge both compiler CPU and parent process CPU once, before the runs."""
    compile_quick.cache_clear()
    _, quick = measure(compile_quick, compile=True)
    x, local = measure(_warm_local, compile=True)
    _, scan = measure(
        _scan,
        np.zeros((13, 13)),
        np.zeros((1, 4, 3), dtype=np.int64),
        np.zeros((1, 4, 3)),
        x,
        compile=True,
    )
    _, gram = measure(_contract, np.eye(91), x, x, compile=True)
    return {"quick": quick, "common_local": local, "scan": scan, "gram": gram}


@dataclass(slots=True)
class Reassembled:
    """Repeat the entire BandedFull constructor and solve on every query."""

    mesh: Mesh

    def solve(self, design):
        return BandedFull(self.mesh).solve(design)


def _setup(method, mesh):
    if method == "rebuild":
        return Reassembled(mesh)
    if method == "full":
        return BandedFull(mesh)
    if method == "quick":
        return QuickCache.prepare(mesh, BITS)
    return FloatTrace.prepare(mesh, packed=method == "gram")


def _payload(method, store):
    if method == "rebuild":
        return 0
    if method == "quick":
        return len(store._data) * 8
    if method == "full":
        return sum(v.nbytes for v in vars(store).values() if isinstance(v, np.ndarray))
    return store.payload_bytes


def _validated(store, design):
    box = store.evaluate(design)
    return box, box.binary64()


def _stress_batch(fn, args, traces):
    return [fn(*args, x) for x in traces]


def run_one(mesh, archive, rep):
    stores, setup, warm = {}, {}, {}
    for name in rotate(METHODS, rep):
        gc.collect()
        stores[name], setup[name] = measure(_setup, name, mesh)
    methods = {name: store.solve for name, store in stores.items() if name != "quick"}
    methods["quick"] = lambda d: _validated(stores["quick"], d)
    for name in rotate(METHODS, rep):
        _, warm[name] = measure(methods[name], ANCHOR)

    records = []
    for i, design in enumerate(archive.designs):
        row = {"rep": rep, "i": i, "ns": {}}
        # Each complete 120-query cycle visits every permutation once.
        order = ORDERS[(37 * i + 11 * rep) % len(ORDERS)]
        row["order"] = list(order)
        for name in order:
            row[name], row["ns"][name] = measure(methods[name], design)
        records.append(row)

    if any(len(fn.signatures) != 1 for fn in (_local, _scan, _contract)):
        raise ArithmeticError("unexpected extra JIT specialization inside timing window")

    # Extra isolated measurements on the very same traces. Neither replay nor
    # its preparation is included in the end-to-end query timers above.
    scan = stores["scan"]
    traces, caps = [], []
    for d in archive.designs:
        x, _, _, _, cap = _local(*scan.local, _parameters(d))
        traces.append(x)
        caps.append(cap)
    stress_ns = {}
    for name in rotate(("scan", "gram"), rep):
        fn = _scan if name == "scan" else _contract
        values, stress_ns[name] = measure(_stress_batch, fn, stores[name].exterior, traces)
        for row, value, cap in zip(records, values, caps, strict=True):
            if (EPS4 + value + cap) ** 0.25 != row[name][-1]:
                raise ArithmeticError("isolated stress did not reproduce the timed output")
            row[name + "_moment"] = value
    for row in records:
        box, (lo, hi) = row["quick"]
        row["quick"] = {
            "lo": list(map(str, box.lo)),
            "hi": list(map(str, box.hi)),
            "binary_lo": lo,
            "binary_hi": hi,
        }
    return records, {
        "rep": rep,
        "setup_ns": setup,
        "warmup_ns": warm,
        "isolated_stress_ns": stress_ns,
        "numeric_payload_bytes": {m: _payload(m, store) for m, store in stores.items()},
    }


def _distances(box, point):
    """Rational absolute error limits, rounded outward for reporting."""
    lower, upper, relative = [], [], []
    for lo, hi, y in zip(box.lo, box.hi, map(rational, point), strict=True):
        lower.append(directed(max(0, lo - y, y - hi), False))
        bound = max(abs(y - lo), abs(y - hi))
        upper.append(directed(bound, True))
        if lo <= 0 <= hi:
            relative.append(None)
        else:
            relative.append(directed(bound / min(abs(lo), abs(hi)), True))
    return lower, upper, relative


def _relative(data):
    return {
        name: quantiles([x for x in column if x is not None])
        if any(x is not None for x in column)
        else None
        for name, column in zip(OUT, zip(*data, strict=True), strict=True)
    }


def _errors(records, archive):
    if len(records) != len(archive.designs):
        raise ValueError("incorrect query count")
    error = {name: [] for name in METHODS[:-1]}
    widths, spread, moments, changed = [], [], [], []
    for i, row in enumerate(records):
        if i != row["i"]:
            raise ValueError("incorrect query order")
        tight = archive.tight[i]
        if tuple(row["full"]) != archive.full[i]:
            changed.append(i)
        if row["scan"][:3] != row["gram"][:3]:
            raise ArithmeticError("the two trace methods used different local solutions")
        if row["rebuild"] != row["full"]:
            raise ArithmeticError("full reassembly and reused assembly changed the solve")
        for name, samples in error.items():
            samples.append(_distances(tight, row[name]))
        spread.append(abs(row["scan"][3] - row["gram"][3]))
        moments.append(abs(row["scan_moment"] - row["gram_moment"]))
        cert = row["quick"]
        cached = box_at(cert)
        if cached != archive.quick[i]:
            raise ArithmeticError(f"QuickCache changed from archive at index {i}")
        if cached.binary64() != (tuple(cert["binary_lo"]), tuple(cert["binary_hi"])):
            raise ArithmeticError("binary64 endpoints changed")
        binary = Bounds(cert["binary_lo"], cert["binary_hi"])
        if any(
            not binary.lo[j]
            <= cached.lo[j]
            <= tight.lo[j]
            <= tight.hi[j]
            <= cached.hi[j]
            <= binary.hi[j]
            for j in range(len(OUT))
        ):
            raise ArithmeticError("QuickCache nesting or export failed")
        if archive.truth and (
            exact_misses(cached, archive.truth[i]) or exact_misses(binary, archive.truth[i])
        ):
            raise ArithmeticError("QuickCache missed an exact full solution")
        widths.append(
            [directed(h - l, True) for l, h in zip(binary.lo, binary.hi, strict=True)]
        )
    rounded = [box.binary64() for box in archive.tight]
    results = {}
    for name, data in error.items():
        low, high, relative = zip(*data, strict=True)
        outside = [
            [
                not lo <= rational(value) <= hi
                for lo, hi, value in zip(ref.lo, ref.hi, r[name], strict=True)
            ]
            for r, ref in zip(records, archive.tight, strict=True)
        ]
        results[name] = {
            "outside_by_output": {
                k: sum(values)
                for k, values in zip(OUT, zip(*outside, strict=True), strict=True)
            },
            "outside_rows": sum(map(any, outside)),
            "outside_binary64_by_output": {
                label: sum(
                    not l[j] <= rec[name][j] <= h[j]
                    for (l, h), rec in zip(rounded, records, strict=True)
                )
                for j, label in enumerate(OUT)
            },
            "abs_error_lower": by_out(low),
            "abs_error_upper": by_out(high),
            "relative_error_upper": _relative(relative),
            "undefined_relatives": sum(v is None for line in relative for v in line),
        }
    return {
        "uncertified": results,
        "dpbsv_changed_rows": changed,
        "quick_nested": len(records),
        "quick_exact_checked": len(archive.truth),
        "quick_binary64_width": by_out(widths),
        "scan_gram_stress_difference": quantiles(spread),
        "scan_gram_exterior_moment_difference": quantiles(moments),
    }


def _times(records, run, compiled):
    n = len(records)
    result = {}
    for clock in CLOCKS:
        methods = {}
        for name in METHODS:
            durations = [r["ns"][name][clock] for r in records]
            total = sum(durations)
            prep = run["setup_ns"][name][clock]
            cold = compiled[name][clock] if name in compiled else 0
            if name in ("scan", "gram"):
                cold += compiled["common_local"][clock]
            methods[name] = {
                "setup_s": prep / 1e9,
                "queries_s": total / 1e9,
                "total_s": (prep + total) / 1e9,
                "cold_s": (prep + total + cold + run["warmup_ns"][name][clock]) / 1e9,
                "mean_us": total / (1000 * n),
                "query_us": quantiles(np.array(durations) / 1000),
            }
            if name in ("scan", "gram"):
                methods[name]["isolated_stress_mean_us"] = run["isolated_stress_ns"][name][
                    clock
                ] / (1000 * n)
        for name, d in methods.items():
            d["total_relative_to_gram"] = d["total_s"] / methods["gram"]["total_s"]
            d["online_relative_to_gram"] = d["queries_s"] / methods["gram"]["queries_s"]
        result[clock] = methods
    return result


def _pooled(data):
    first = data[0]
    if isinstance(first, dict):
        return {k: _pooled([r[k] for r in data]) for k in first}
    return median(data)


def statistics(rows, archive, runs, compiled):
    n = len(archive.designs)
    if len(rows) != n * len(runs):
        raise ValueError("incorrect record count")
    timing = []
    for rep, run in enumerate(runs):
        block = rows[rep * n : (rep + 1) * n]
        for i, row in enumerate(block):
            if tuple(row["order"]) != ORDERS[(37 * i + 11 * rep) % len(ORDERS)]:
                raise ValueError("measurement order mismatch")
            if row["i"] != i or row["rep"] != rep or run["rep"] != rep:
                raise ValueError("timing record mismatch")
            if any(
                row[name] != rows[i][name] for name in (*METHODS, "scan_moment", "gram_moment")
            ):
                raise ArithmeticError(f"repeat changed outputs at {rep}/{i}")
        timing.append(_times(block, run, compiled))
    return {
        "distinct_designs": len(set(archive.designs)),
        "errors": _errors(rows[:n], archive),
        "timing": timing,
        "median_repeat": _pooled(timing),
    }


def report(folder, out, count, repeats, meshes, dry=False):
    if not dry:
        out.mkdir(exist_ok=True, parents=True)
        if any(
            (out / f"trace-{name}").exists()
            for name in ["summary.json", *[f"{m.n}.jsonl.gz" for m in meshes]]
        ):
            raise FileExistsError("use --check or a fresh --out directory")
    compiled = _compile()
    print("compile ns", compiled, flush=True)
    result = {
        "count": count,
        "repeats": repeats,
        "seed": SEED,
        "machine": hardware(),
        "numba": numba.__version__,
        "source_sha256": _sources(),
        "flint_threads": ctx.threads,
        "affinity": sorted(os.sched_getaffinity(0)),
        "nice": os.getpriority(os.PRIO_PROCESS, 0),
        "compile_ns": compiled,
        "meshes": [],
    }
    for mesh in meshes:
        archive = archived(folder, mesh, count)
        rows, runs = [], []
        for rep in range(repeats):
            block, run = run_one(mesh, archive, rep)
            rows.extend(block)
            runs.append(run)
            timing = _times(block, run, compiled)["cpu"]
            print(
                mesh.n,
                rep,
                "CPU seconds including setup",
                {m: round(d["total_s"], 4) for m, d in timing.items()},
                flush=True,
            )
        summary = {
            "mesh": asdict(mesh),
            "n": mesh.n,
            "runs": runs,
            "inputs": archive.digests,
            "statistics": statistics(rows, archive, runs, compiled),
        }
        if not dry:
            path = out / f"trace-{mesh.n}.jsonl.gz"
            with gzip.open(path, "xt", compresslevel=5) as log:
                for row in rows:
                    save_record(log, row)
            summary["records_sha256"] = _digest(path)
        result["meshes"].append(summary)
    if not dry:
        save_json(out / "trace-summary.json", result)
    return result


def check(folder, out):
    result = json.loads((out / "trace-summary.json").read_text())
    for summary in result["meshes"]:
        mesh = Mesh(**summary["mesh"])
        archive = archived(folder, mesh, result["count"])
        path = out / f"trace-{mesh.n}.jsonl.gz"
        if _digest(path) != summary["records_sha256"] or archive.digests != summary["inputs"]:
            raise ValueError("timing or reference log checksum differs")
        with gzip.open(path, "rt") as log:
            rows = [json.loads(line) for line in log]
        runs = summary["runs"]
        if (
            len(runs) != result["repeats"]
            or statistics(rows, archive, runs, result["compile_ns"]) != summary["statistics"]
        ):
            raise ValueError("statistics do not reproduce")
        print("verified", mesh.n, len(rows), "recorded queries", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path, default=Path("results"))
    parser.add_argument("--out", type=Path, default=Path("results"))
    parser.add_argument("--count", type=int, default=1024)
    parser.add_argument("--repeats", type=int, default=3)
    parser.add_argument("--cpu", type=int)
    parser.add_argument("--mesh", type=int, choices=[m.n for m in SIZES])
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    if not 1 <= args.count <= COUNT or args.repeats < 1:
        parser.error("invalid query or repeat count")
    if args.cpu is not None:
        os.sched_setaffinity(0, {args.cpu})
    meshes = [m for m in SIZES if not args.mesh or m.n == args.mesh]
    ctx.threads = 1
    numba.set_num_threads(1)
    with threadpool_limits(limits=1):
        if args.check:
            check(args.folder, args.out)
        else:
            report(args.folder, args.out, args.count, args.repeats, meshes, args.dry_run)


if __name__ == "__main__":
    main()
