"""Exact inverse-diagonal screening on the archived 2 x 2 x 2 beam.

Run python -m scripts.diagonal --run once or --check for a read-only replay.
Only the archive and the output location depend on --folder (default results).
The ledger never reads a reference answer. Use read(i) or weighted(row) to
choose displacement probes after preparation. See results/diagonal.md.
"""

import argparse
import gzip
import hashlib
import json
import math
import os
import platform
import statistics
from dataclasses import dataclass, field
from importlib.metadata import version
from operator import index
from pathlib import Path

from flint import ctx
from flint import fmpq as Q
from flint import fmpq_mat as QM
from threadpoolctl import threadpool_limits

from editbounds.binary import directed, rational
from editbounds.model import EPS, TETS, UNIT, dofs, vm2
from scripts import tiny
from scripts.tiny import BITS, MESH, full, require, timed, walk

REPEATS = 3
ORDER = 11
SCALE = 1 << BITS
ZERO = Q(0)


def _rows(cell, k):
    corners = MESH.cell(cell)
    return dofs(corners[i] for i in TETS[k])


def _scatter(A, element, rows):
    for a, i in enumerate(rows):
        if i >= 0:
            for b, j in enumerate(rows):
                if j >= 0:
                    A[i, j] += element[a, b]


def _check_psd(A, strict=False):
    """Exact Schur complements. A zero pivot needs a zero remaining column."""
    require(A == A.transpose(), "asymmetric matrix")
    n = A.nrows()
    a = A.tolist()
    for j in range(n):
        p = a[j][j]
        require(p >= 0 and (not strict or p > 0), "invalid energy pivot")
        for i in range(j + 1, n):
            if a[i][j]:
                require(p > 0, "zero pivot with nonzero coupling")
                ratio = a[i][j] / p
                for k in range(j + 1, n):
                    a[i][k] -= ratio * a[j][k]


def _check_cube():
    terms = []
    for tet, el in zip(TETS, UNIT, strict=True):
        term = QM(24, 24)
        _scatter(term, el.K, dofs(tet))
        terms.append(term)
        require(el.vol == Q(1, 6), "expected unit Kuhn elements")
    intact = sum(terms, QM(24, 24))
    for term in terms:
        _check_psd((intact - term) * ORDER - intact)


def _upper_root(d):
    require(d > 0, "nonpositive diagonal compliance")
    s = math.isqrt((int(d.p) << (2 * BITS)) // int(d.q))
    t = Q(s, SCALE)
    return t if t * t == d else Q(s + 1, SCALE)


def _fourth(m):
    require(m >= 0, "negative trial stress moment")
    s = math.isqrt(math.isqrt((int(m.p) << (4 * BITS)) // int(m.q)))
    lo = Q(s, SCALE)
    return lo, lo if lo**4 == m else Q(s + 1, SCALE)


def _local(u, rows):
    return QM(12, 1, [u[i] if i >= 0 else ZERO for i in rows])


def _moment(el, x):
    return vm2((el.stress * x).entries()) ** 2


@dataclass(slots=True)
class Diagonal:
    """A mutable ledger for the fixed beam. Start at prepare(), then use set_cell.

    The immutable response vectors are u and t. Each t[i] is the upward
    square root on the 2^(-160) grid of the exact diagonal entry, the only inverse data kept.
    """

    u: tuple
    t: tuple
    floor: Q
    moment: Q
    eta: Q = field(default_factory=lambda: Q(0))
    active: dict = field(default_factory=dict)
    residual: dict = field(default_factory=dict)

    @classmethod
    def prepare(cls):
        _check_cube()
        n = MESH.n
        K = QM(n, n)
        for cell in range(MESH.nc):
            for k, el in enumerate(UNIT):
                _scatter(K, el.K, _rows(cell, k))
        _check_psd(K, strict=True)
        loads = MESH.loads()
        rhs = QM(n, 1, [loads.get(i, ZERO) for i in range(n)])
        # Transient dense inverse for this small example only.
        inverse = K.inv()
        identity = K * inverse
        require(
            all(identity[i, j] == int(i == j) for i in range(n) for j in range(n)),
            "invalid inverse",
        )
        u = tuple((inverse * rhs).entries())
        t = tuple(_upper_root(inverse[i, i]) for i in range(n))
        require(
            all(
                (t[i] - Q(1, SCALE)) ** 2 < inverse[i, i] <= t[i] ** 2 for i in range(n)
            ),
            "diagonal rounding failed",
        )
        floor = sum(weight * u[i] for i, weight in loads.items())
        moment = EPS**4
        for cell in range(MESH.nc):
            for k, el in enumerate(UNIT):
                moment += _moment(el, _local(u, _rows(cell, k)))
        return cls(u, t, floor, moment)

    def _adjust(self, cell, k, sign):
        rows = _rows(cell, k)
        el = UNIT[k]
        v = _local(self.u, rows)
        f = el.K * v
        self.floor += sign * (v.transpose() * f)[0, 0]
        self.moment -= sign * _moment(el, v)
        for i, delta in zip(rows, f.entries(), strict=True):
            if i < 0 or not delta:
                continue
            old = self.residual.get(i, ZERO)
            new = old + sign * delta
            self.eta += self.t[i] * (abs(new) - abs(old))
            if new:
                self.residual[i] = new
            else:
                self.residual.pop(i)

    def set_cell(self, cell, missing):
        """Set the only hole in this cube (0..5), or restore it with None."""
        cell = index(cell)
        k = None if missing is None else index(missing)
        if not 0 <= cell < MESH.nc or (k is not None and not 0 <= k < 6):
            raise IndexError((cell, k))
        old = self.active.get(cell)
        if k == old:
            return
        if old is not None:
            self._adjust(cell, old, -1)
            del self.active[cell]
        if k is not None:
            self._adjust(cell, k, 1)
            self.active[cell] = k
        require(self.eta >= 0 and self.moment >= EPS**4, "invalid ledger total")

    def read(self, i):
        """Displacement bounds for an arbitrary free component."""
        i = index(i)
        if not 0 <= i < len(self.u):
            raise IndexError(i)
        radius = ORDER * self.t[i] * self.eta
        return self.u[i] - radius, self.u[i] + radius

    def weighted(self, row):
        """A sparse signed probe given by a mapping from free index to weight."""
        lo = hi = ZERO
        for i, c in row.items():
            a, b = self.read(i)
            w = rational(c)
            lo += w * (a if w >= 0 else b)
            hi += w * (b if w >= 0 else a)
        return lo, hi

    def work(self):
        return self.floor, self.floor + ORDER * self.eta**2

    def stress(self):
        lo, hi = _fourth(self.moment)
        radius = 15 * self.eta
        return max(ZERO, lo - radius), hi + radius

    def bounds(self):
        return (self.work(), *(self.read(i) for i in MESH.observations), self.stress())


def _run(state, path, all_probes):
    rows = []
    for cell, k, _ in path:
        state.set_cell(cell, None if k == 6 else k)
        if all_probes:
            rows.append(
                (
                    state.work(),
                    tuple(state.read(j) for j in range(MESH.n)),
                    state.stress(),
                )
            )
        else:
            rows.append(state.bounds())
    return rows


def _measure(path, all_probes):
    repeats = []
    data = None
    for _ in range(REPEATS):
        state, setup = timed(Diagonal.prepare)
        rows, queries = timed(lambda state=state: _run(state, path, all_probes))
        totals = {k: queries[k] + setup[k] for k in setup}
        repeats.append({"setup": setup, "queries": queries, "total": totals})
        require(data is None or data == rows, "diagonal repeat mismatch")
        data = rows
    return data, repeats


def _recompute(state, mask, base):
    """Audit only. Rebuild all missing contributions, without incremental updates."""
    f = [ZERO] * MESH.n
    moment = base
    for j, k in enumerate(mask):
        if k == 6:
            continue
        rows = _rows(j, k)
        v = _local(state.u, rows)
        moment -= _moment(UNIT[k], v)
        for a, i in enumerate(rows):
            if i >= 0:
                f[i] += sum(UNIT[k].K[a, b] * v[b, 0] for b in range(12))
    require(
        state.residual == {i: r for i, r in enumerate(f) if r}, "aggregated residual"
    )
    require(
        state.eta == sum(t * abs(r) for t, r in zip(state.t, f, strict=True)),
        "eta update",
    )
    require(
        state.floor
        == sum(state.u[i] * f0 for i, f0 in MESH.loads().items())
        + sum(u * r for u, r in zip(state.u, f, strict=True)),
        "work floor update",
    )
    require(state.moment == moment, "missing moment update")


def _archive(folder, path):
    meta = json.loads((folder / "tiny.json").read_text())
    data = (folder / "tiny.jsonl.gz").read_bytes()
    require(tiny.digest(data) == meta["archive_sha256"], "tiny archive checksum")
    rows = [json.loads(line) for line in gzip.decompress(data).splitlines()]
    require(
        len(rows) == len(path) == meta["summary"]["rows"] == tiny.COUNT,
        "archive length",
    )
    for i, ((_, _, mask), row) in enumerate(zip(path, rows, strict=True)):
        require(i == row["i"] and tuple(row["mask"]) == mask, "walk mismatch")
    return rows, meta


def _fidelity(path, records, meta, standard, all_outputs):
    """Independent cancellation, arbitrary-probe, reference and output checks."""
    state = Diagonal.prepare()
    intact = state.bounds()
    base = state.moment
    x, d, truth = full(tiny.INITIAL)
    require(
        state.u == tuple(Q(t, d) for t in x)
        and state.floor == truth[0]
        and base == truth[3],
        "intact field or outputs",
    )
    audit_hash = hashlib.sha256()
    issues = []
    eta = []
    residual_count = []
    stress_zero = signed_zero = 0
    maximum_active = 0
    widths = {label: [] for label in (*tiny.OUTPUTS, "all_components", "signed_pair")}
    relative = {label: [] for label in widths}
    components = [[] for _ in range(MESH.n)]
    original = {name: {label: [] for label in tiny.OUTPUTS} for name in tiny.METHODS}

    def check(i, label, y, interval, root=False):
        lo, hi = interval
        require(lo <= hi, "inverted interval")
        audit_hash.update(f"{lo} {hi}\n".encode())
        if not tiny.contains(3 if root else 0, y, lo, hi):
            issues.append([i, label, "rational", str(lo), str(hi), str(y)])
        low, high = rational(directed(lo, False)), rational(directed(hi, True))
        if not (
            low <= lo and hi <= high and tiny.contains(3 if root else 0, y, low, high)
        ):
            issues.append([i, label, "binary64", str(low), str(high), str(y)])

    def measure(label, value, interval):
        w = float(interval[1] - interval[0])
        widths[label].append(w)
        absolute = abs(float(value))
        if label == "stress":
            absolute = math.sqrt(math.sqrt(absolute))
        if absolute:
            relative[label].append(w / absolute)
        return absolute

    for i, ((cell, k, mask), rec, box, (work, readings, stress)) in enumerate(
        zip(path, records, standard, all_outputs, strict=True)
    ):
        state.set_cell(cell, None if k == 6 else k)
        require(
            state.active == {j: t for j, t in enumerate(mask) if t != 6}, "active map"
        )
        _recompute(state, mask, base)
        eta.append(float(state.eta))
        residual_count.append(len(state.residual))
        maximum_active = max(maximum_active, len(state.active))
        require(
            box
            == state.bounds()
            == (work, *(readings[j] for j in MESH.observations), stress),
            "query methods disagree",
        )
        x, d = rec["x"], rec["d"]
        reference = tuple(map(Q, rec["truth"]))
        require(len(x) == MESH.n and d > 0, "bad displacement witness")
        check(i, "work", reference[0], work)
        check(i, "stress", reference[3], stress, True)
        stress_zero += stress[0] == 0
        for j, (a, interval) in enumerate(zip(x, readings, strict=True)):
            y = Q(a, d)
            check(i, j, y, interval)
            signed_zero += interval[0] <= 0 <= interval[1]
            if measure("all_components", y, interval):
                components[j].append(relative["all_components"][-1])
        posthoc = {i % MESH.n: Q(1, 3), (i + 1) % MESH.n: Q(-2, 3)}
        paired = state.weighted(posthoc)
        exact_pair = sum(w * x[j] for j, w in posthoc.items()) / d
        check(i, "signed_pair", exact_pair, paired)
        measure("signed_pair", exact_pair, paired)
        for j, (label, y, interval) in enumerate(
            zip(tiny.OUTPUTS, reference, box, strict=True)
        ):
            scale = measure(label, y, interval)
            if j in (1, 2):
                require(y == Q(x[MESH.observations[j - 1]], d), "archived point")
            for name in tiny.METHODS:
                old = rec[name]
                if scale:
                    original[name][label].append(
                        float(Q(old["hi"][j]) - Q(old["lo"][j])) / scale
                    )
    for cell in list(state.active):
        state.set_cell(cell, None)
    require(
        state.bounds() == intact and not state.residual and state.eta == 0,
        "noncancelling final restoration",
    )
    old_widths = {
        name: {label: tiny.statistics_row(vals) for label, vals in data.items()}
        for name, data in original.items()
    }
    require(
        old_widths == meta["summary"]["relative_width_nonzero_truth"],
        "tiny width summary mismatch",
    )
    return {
        "issues": issues,
        "checks_per_format": {
            "component": len(path) * MESH.n,
            "work": len(path),
            "stress": len(path),
            "signed_pair": len(path),
        },
        "formats": ["rational", "outward binary64"],
        "endpoint_sha256": audit_hash.hexdigest(),
        "zero_stress_lower": stress_zero,
        "component_intervals_covering_zero": signed_zero,
        "free_components": [
            {
                "i": j,
                "absolute": tiny.statistics_row(widths["all_components"][j :: MESH.n]),
                "relative_nonzero_truth": tiny.statistics_row(values)
                if values
                else None,
                "excluded_zero_truth": len(path) - len(values),
            }
            for j, values in enumerate(components)
        ],
        "eta": tiny.statistics_row(eta),
        "residual_nonzeros": tiny.statistics_row(residual_count),
        "peak_active": maximum_active,
        "absolute_width": {
            label: tiny.statistics_row(values) for label, values in widths.items()
        },
        "relative_width_nonzero_truth": {
            label: tiny.statistics_row(values) for label, values in relative.items()
        },
        "excluded_zero_truth": {
            label: len(widths[label]) - len(values)
            for label, values in relative.items()
        },
        "archived_relative_width_nonzero_truth": old_widths,
        "roundtrip_exact": True,
        "diagonal_weights": [str(v) for v in state.t],
        "intact_displacement": [str(v) for v in state.u],
    }


def _fresh(path, archives):
    """Complete reanalysis, timed separately from the ledger and validation."""
    repeats = []
    for _ in range(REPEATS):
        data, clock = timed(lambda: [full(m) for _, _, m in path])
        for i, ((x, d, truth), row) in enumerate(zip(data, archives, strict=True)):
            require(
                x == row["x"]
                and d == row["d"]
                and list(map(str, truth)) == row["truth"],
                f"fresh full solve differs at {i}",
            )
        repeats.append({"total": clock})
    return repeats


def _clocks(repeats):
    return {
        label: statistics.median(r["total"][label] for r in repeats)
        for label in ("cpu_ns", "wall_ns")
    }


def run(folder, write):
    target = folder / "diagonal.json"
    if write and target.exists():
        raise FileExistsError("refusing to overwrite diagonal.json")
    path, restarts = walk()
    standard, clocks4 = _measure(path, False)
    all_outputs, clocks54 = _measure(path, True)
    rows, meta = _archive(folder, path)
    summary = _fidelity(path, rows, meta, standard, all_outputs)
    del standard, all_outputs
    clocks_full = _fresh(path, rows)
    require(
        meta["seed"] == tiny.SEED
        and meta["restarts"] == restarts
        and not meta["summary"]["issues"],
        "tiny metadata",
    )
    sources = tiny.sources()
    for name, digest in sources.items():
        require(
            meta["source_sha256"][name] == digest, f"source changed since tiny: {name}"
        )
    sources["scripts/diagonal.py"] = tiny.digest(Path(__file__).read_bytes())
    result = {
        "seed": tiny.SEED,
        "rows": len(path),
        "restarts": restarts,
        "root_bits": BITS,
        "rounding": "t_i = ceil(2^160 sqrt((K0^-1)_ii))/2^160. Rooted trial stress uses a 2^-160 outward grid.",
        "widths": "Raw interval width and width over absolute nonzero true value, rooted stress scale. Binary64 statistics, nearest-rank p95.",
        "timing_scope": "Three separate passes per method on a shared host. Standard requests work, two points and stress. All components requests work, 54 points and stress. Includes fresh exact preparation each pass. Full reassembles and solves in every query. Audit, logging and imports excluded.",
        "order_constant": ORDER,
        "stress_radius_multiplier": 15,
        "fresh_exact_comparisons": len(path) * REPEATS,
        "tiny_archive_sha256": meta["archive_sha256"],
        "tiny_summary_sha256": tiny.digest((folder / "tiny.json").read_bytes()),
        "source_sha256": sources,
        "summary": summary,
        "storage": {
            "diagonal_field_entries": 2 * MESH.n,
            "diagonal_totals": 3,
            "diagonal_peak_residual_entries": summary["residual_nonzeros"]["max"],
            "diagonal_peak_active_ids": summary["peak_active"],
            "full_inverse_entries": MESH.n**2,
            "ledger_field_entries_with_clamp": 3 * (MESH.n + MESH.block),
            "taylor_field_entries_with_clamp": 4 * (MESH.n + MESH.block),
            "ledger_active_endpoint_pairs_per_cube": 9,
            "taylor_active_endpoint_pairs_per_cube": 12,
        },
        "repeats": REPEATS,
    }
    if write:
        clocks = {"standard": clocks4, "all_components": clocks54, "full": clocks_full}
        result["timings"] = clocks
        result["median_totals"] = {m: _clocks(c) for m, c in clocks.items()}
        result["environment"] = {
            "python": platform.python_version(),
            "python-flint": version("python-flint"),
            "flint_threads": ctx.threads,
            "threadpool_limit": 1,
            "affinity": sorted(os.sched_getaffinity(0))
            if hasattr(os, "sched_getaffinity")
            else None,
            "platform": platform.platform(),
        }
        with target.open("x") as stream:
            json.dump(result, stream, sort_keys=True, indent=2, allow_nan=False)
            stream.write("\n")
    else:
        saved = json.loads(target.read_text())
        for key, value in result.items():
            require(saved[key] == value, f"diagonal replay mismatch in {key}")
        for method in ("standard", "all_components", "full"):
            times = saved["timings"][method]
            require(
                len(times) == REPEATS
                and saved["median_totals"][method] == _clocks(times),
                "timing medians",
            )
            for record in times:
                for key in ("cpu_ns", "wall_ns"):
                    require(record["total"][key] > 0, "timing sign")
                    if method != "full":
                        require(
                            record["setup"][key] + record["queries"][key]
                            == record["total"][key],
                            "timing sum",
                        )
    print(
        "Wrote" if write else "Verified",
        target,
        len(path),
        "cases,",
        len(summary["issues"]),
        "breaches",
    )
    require(not summary["issues"], "see diagonal.json for breaches")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", default=Path("results"), type=Path)
    options = parser.add_mutually_exclusive_group()
    options.add_argument("--run", action="store_true", help="write new diagonal.json")
    options.add_argument(
        "--check", action="store_true", help="replay without writing (default)"
    )
    args = parser.parse_args()
    threads = ctx.threads
    try:
        ctx.threads = 1
        with threadpool_limits(limits=1):
            run(args.folder, args.run)
    finally:
        ctx.threads = threads


if __name__ == "__main__":
    main()
