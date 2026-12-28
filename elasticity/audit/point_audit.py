"""Independent exact audit of the two material-point campaign.

No model, interpolation, solution or rounding code from the implementation
under test is used. Run as python -m audit.point_audit from the repo root.
"""

from __future__ import annotations

import argparse
import gzip
import json
import os
from collections import Counter
from fractions import Fraction as F
from hashlib import sha256
from itertools import product
from math import inf, isfinite, lcm, nextafter, ulp
from pathlib import Path
from random import Random
from resource import RUSAGE_SELF, getrusage
from statistics import median
from time import perf_counter_ns, process_time_ns

import flint
from flint import fmpz_mat, nmod_mat

from .oracle import System, add_to, kuhn, require, tetrahedron

ROOT = Path(__file__).resolve().parents[1]
TOTAL, SEED = 1024, 2026123007
NAMES = ["work", "px", "py", "pz", "rx", "ry", "rz", "norm_p", "norm_r", "stress"]
POWERS = [1] * 7 + [2, 2, 4]
RIM = ((3, 1, 1), (3, 2, 1), (3, 2, 2), (3, 1, 2))
# Integer coordinates for both points and all vertices in units of 1/768.
P = (2112, 384, 192)
R = (2496, 1280, 1024)
TIP = "tip"


def designs():
    """Independently reproduce the random decisions, including their order."""
    rng = Random(SEED)
    h = 192
    fins = [(108, 64, 256), None, (98, 52, 200), None]
    for _ in range(TOTAL):
        on = [i for i in range(4) if fins[i] is not None]
        off = [i for i in range(4) if fins[i] is None]
        draw = rng.randrange(3 + 4 * bool(off) + 4 * bool(on))
        if draw < 3:
            d = (2 * rng.randrange(2) - 1) * (1 + rng.randrange(8))
            h = h + d if 160 <= h + d <= 224 else h - d
            kind = "move"
        elif off and draw < 7:
            values = (
                64 + rng.randrange(81),
                32 + rng.randrange(65),
                96 + rng.randrange(417),
            )
            fins[off[rng.randrange(len(off))]] = values
            kind = "add"
        else:
            fins[on[rng.randrange(len(on))]] = None
            kind = "remove"
        encoded = [
            None if f is None else {"depth": f[0], "offset": f[1], "shear": f[2]}
            for f in fins
        ]
        yield kind, {"height": h, "fins": encoded}


def det(a, b, c, d):
    """Oriented six-volume, evaluated entirely with integers."""
    x, y, z = b[0] - a[0], b[1] - a[1], b[2] - a[2]
    u, v, w = c[0] - a[0], c[1] - a[1], c[2] - a[2]
    j, k, l = d[0] - a[0], d[1] - a[1], d[2] - a[2]
    return x * (v * l - k * w) - y * (u * l - j * w) + z * (u * k - j * v)


def locate(cells, point):
    """Find every containing cell, without using a location hint."""
    hits = []
    for i, (ids, (a, b, c, d)) in enumerate(cells):
        vol = det(a, b, c, d)
        require(vol != 0, "degenerate physical cell")
        parts = (
            det(point, b, c, d),
            det(a, point, c, d),
            det(a, b, point, d),
            det(a, b, c, point),
        )
        require(sum(parts) == vol, "volume partition failed")
        if all(v * vol >= 0 for v in parts):
            w = tuple(F(v, vol) for v in parts)
            require(min(w) > 0, "probe on an element boundary")
            for j in range(3):
                require(
                    sum(s * x[j] for s, x in zip(w, (a, b, c, d), strict=True))
                    == point[j],
                    "probe position did not reproduce",
                )
            hits.append((i, ids, w))
    require(len(hits) == 1, "non-unique or missing containing tetrahedron")
    return hits[0]


def beam():
    free = list(product(range(1, 4), range(3), range(3)))
    # Component-major and reversed spatial order, independently of the archive.
    index = {(v, j): 27 * j + i for i, v in enumerate(reversed(free)) for j in range(3)}
    cells, elements = [], []
    for x, y, z in product(range(3), range(2), range(2)):
        for t in kuhn():
            vertices = tuple((x + i, y + j, z + k) for i, j, k in t)
            cells.append((vertices, tuple(tuple(768 * u for u in v) for v in vertices)))
            elements.append(tetrahedron(vertices, vertices, indices=index))
    return index, cells, elements


def build(fixed, design):
    """Make a new assembly. Only the unchanged beam element data are reused."""
    old, body, tets = fixed
    index, cells, elements = old.copy(), body.copy(), tets.copy()
    point = {v: tuple(256 * z for z in v) for v in RIM}
    point[TIP] = (768 + design["height"], 384, 384)
    shapes = [((*RIM[:3], TIP), 256), ((RIM[2], RIM[3], RIM[0], TIP), 256)]
    for i, f in enumerate(design["fins"]):
        if f is None:
            continue
        a, b = RIM[i], RIM[(i + 1) % 4]
        direction = ((0, -1), (1, 0), (0, 1), (-1, 0))[i]
        yz = tuple(
            128 * (a[j + 1] + b[j + 1]) + f["offset"] * direction[j] for j in range(2)
        )
        point[i] = (768 + f["depth"], *yz)
        shapes.append(((a, b, TIP, i), f["shear"]))
    for v in point:
        if v not in RIM:
            for j in (2, 0, 1):
                index[v, j] = len(index)
    for vertices, mu in shapes:
        pts = tuple(point[v] for v in vertices)
        cells.append((vertices, tuple(tuple(3 * z for z in p) for p in pts)))
        elements.append(tetrahedron(pts, vertices, 256, mu, 256, indices=index))
    n = len(index)
    require(84 <= n <= 96 and len(cells) == 74 + (n - 84) // 3, "incorrect active set")
    scale = lcm(60, *(e.kden for e in elements))
    K = [{} for _ in range(n)]
    for e in elements:
        add_to(K, e, scale // e.kden)
    f = {}
    for v, coeffs in (((3, 2, 2), (12, 6, -15)), (TIP, (-30, 6, -60))):
        for j, c in enumerate(coeffs):
            f[index[v, j]] = c * (scale // 60)
    return System(K, scale, f, (), elements), index, cells


def solve(model):
    """Prove full rank by nonzero determinant, then verify the solution exactly."""
    n = len(model.K)
    matrix = [0] * (n * n)
    for i, row in enumerate(model.K):
        for j, v in row.items():
            require(model.K[j].get(i, 0) == v, "asymmetric assembly")
            matrix[n * i + j] = v
    A = fmpz_mat(n, n, matrix)
    modulus = 1000000007
    residue = int(nmod_mat(n, n, [x % modulus for x in matrix], modulus).det())
    if not residue:
        require(A.det() != 0, "singular active matrix")
    rhs = fmpz_mat(n, 1, [model.f.get(i, 0) for i in range(n)])
    u = A.solve(rhs).entries()
    den = lcm(*(int(x.q) for x in u))
    num = [int(x.p) * (den // int(x.q)) for x in u]
    # System.outputs verifies the integer residual before evaluating stresses.
    work, moment = model.outputs(num, den)
    return num, den, work, moment, residue


def interpolate(hit, index, x, den):
    _, ids, w = hit
    field = [[x[index[v, j]] for j in range(3)] for v in ids]
    vec = tuple(sum(w[i] * field[i][j] for i in range(4)) / den for j in range(3))
    # Compute the squared magnitude in nodal form, also check the vector form.
    norm2 = sum(
        w[i] * w[k] * sum(field[i][j] * field[k][j] for j in range(3))
        for i, k in product(range(4), repeat=2)
    ) / (den * den)
    require(norm2 == sum(v * v for v in vec), "wrong squared magnitude")
    return vec, norm2


def outward(y, upper):
    """Use Python's nearest float conversion and exact Fraction comparisons."""
    x = float(y)
    require(isfinite(x), "binary64 overflow")
    if (upper and x < y) or (not upper and x > y):
        x = nextafter(x, inf if upper else -inf)
    require(F(x) >= y if upper else F(x) <= y, "bad directed neighbor")
    return x


def norm_grid(lo, hi, j, k):
    """Test the strongest 160-bit dyadic endpoints for this component box."""
    low = high = F(0)
    for a, b in zip(lo[j : j + 3], hi[j : j + 3], strict=True):
        low += 0 if a <= 0 <= b else min(a * a, b * b)
        high += max(a * a, b * b)
    h = F(1, 2**160)
    require((lo[k] / h).denominator == (hi[k] / h).denominator == 1, "wrong norm grid")
    require(lo[k] ** 2 <= low < (lo[k] + h) ** 2, "lower norm not rounded down exactly")
    require(
        hi[k] ** 2 >= high and (hi[k] == 0 or (hi[k] - h) ** 2 < high),
        "upper norm not rounded up exactly",
    )


def digest(path):
    with path.open("rb") as stream:
        h = sha256()
        for part in iter(lambda: stream.read(1 << 17), b""):
            h.update(part)
    return h.hexdigest()


def compare_width_summary(values, reported):
    errors = []
    for name, columns in values.items():
        for key, samples in columns.items():
            samples.sort()
            z = reported[name][key]
            require(z["n"] == len(samples), "bad width sample count")
            position = F((len(samples) - 1) * 19, 20)
            i = int(position)
            blend = float(position - i)
            p95 = samples[i] + blend * (
                samples[min(i + 1, len(samples) - 1)] - samples[i]
            )
            expected = {"median": median(samples), "p95": p95, "max": samples[-1]}
            for label, actual in expected.items():
                errors.append(abs(actual - z[label]) / ulp(actual))
    # This tolerance is solely for decimal presentation statistics.
    # Every physical and interval decision is exact.
    require(max(errors) <= 4, "display width summaries differ by more than 4 ULP")
    return max(errors)


def audit():
    path = ROOT / "results/points.jsonl.gz"
    summary = ROOT / "results/points.json"
    supplied = json.loads(summary.read_text())
    archived = digest(path)
    require(supplied["archive_sha256"] == archived, "archive digest mismatch")
    for k, v in {
        "count": TOTAL,
        "seed": SEED,
        "mesh": {"nx": 3, "ny": 2, "nz": 2},
        "keys": NAMES,
        "powers": POWERS,
        "point_p": [str(F(t, 768)) for t in P],
        "point_r": [str(F(t, 768)) for t in R],
        "timing_keys": ["cpu", "wall"],
    }.items():
        require(supplied[k] == v, f"metadata mismatch at {k}")
    timing = {k: [0, 0] for k in ("probe", "full")}
    widths = {name: {"absolute": [], "relative": []} for name in NAMES}
    tight, edits, dimensions = Counter(), Counter(), Counter()
    unique, p_weights, r_weights = set(), set(), set()
    residues = []
    membership = 0
    fixed = beam()
    no_hit = []
    misses = []
    rounded_misses = []
    with gzip.open(path, "rt") as stream:
        for i, ((kind, d), line) in enumerate(zip(designs(), stream, strict=True)):
            row = json.loads(line)
            require(
                row["i"] == i and row["design"] == d and row["kind"] == kind,
                f"seeded design differs at row {i}",
            )
            if i == 0:
                require(
                    row["setup_ns"] == supplied["setup_ns"], "setup durations differ"
                )
            for label, pair in timing.items():
                durations = row["ns"][label]
                require(len(durations) == 2 and min(durations) >= 0, "invalid duration")
                for j in range(2):
                    pair[j] += durations[j]
            unique.add(json.dumps(d, sort_keys=True))
            edits[kind] += 1

            model, index, cells = build(fixed, d)
            dimensions[len(index)] += 1
            p, r = locate(cells, P), locate(cells, R)
            membership += 2 * len(cells)
            require((p[0], r[0]) == (48, 72), f"incorrect physical probe at row {i}")
            p_weights.add(p[-1])
            r_weights.add(r[-1])
            x, den, c, m, residue = solve(model)
            residues.append(residue)
            vp, np = interpolate(p, index, x, den)
            vr, nr = interpolate(r, index, x, den)
            independent = (c, *vp, *vr, np, nr, m)
            saved, lo, hi = (tuple(map(F, row[k])) for k in ("truth", "lo", "hi"))
            norm_grid(lo, hi, 1, 7)
            norm_grid(lo, hi, 4, 8)
            for name, y, expected, a, b, power in zip(
                NAMES, independent, saved, lo, hi, POWERS, strict=True
            ):
                if y != expected:
                    no_hit.append([i, name])
                if a > b or (power > 1 and a < 0) or not a**power <= y <= b**power:
                    misses.append([i, name])
                small, big = outward(a, False), outward(b, True)
                low, high = F(small) ** power, F(big) ** power
                if (power > 1 and small < 0) or not low <= y <= high:
                    rounded_misses.append([i, name])
                if (small == big and low == y) or (
                    nextafter(small, inf) == big and low < y < high
                ):
                    tight[name] += 1
                w = float(b - a)
                widths[name]["absolute"].append(w)
                if y:
                    widths[name]["relative"].append(w / abs(float(y)) ** (1 / power))
            if (i + 1) % 128 == 0:
                print("checked", i + 1, "rows", flush=True)
    require(timing == supplied["online_ns"], "timing aggregates differ")
    require(
        edits == supplied["edits"] and len(unique) == supplied["distinct"],
        "edit counters differ",
    )
    require(
        tight == supplied["tightest_binary64"], "minimal binary interval counts differ"
    )
    require(
        misses == supplied["misses"] and rounded_misses == supplied["binary64_misses"],
        "archive miss totals disagree",
    )
    require(
        not no_hit and not misses and not rounded_misses, "exact or enclosure failure"
    )
    width_error = compare_width_summary(widths, supplied["widths"])
    return {
        "source_sha256": digest(Path(__file__)),
        "oracle_sha256": digest(ROOT / "audit/oracle.py"),
        "archive_sha256": archived,
        "summary_sha256": digest(summary),
        "designs": len(residues),
        "distinct": len(unique),
        "edits": dict(edits),
        "free_dof_histogram": {str(k): v for k, v in dimensions.items()},
        "nonsingular": len(residues),
        "modulus": 1000000007,
        "nonzero_modular_determinants": sum(bool(v) for v in residues),
        "exact_determinant_fallbacks": residues.count(0),
        "residues_sha256": sha256(",".join(map(str, residues)).encode()).hexdigest(),
        "zero_integer_residuals": len(residues),
        "probe_element_tests": membership,
        "unique_interior_hits": 2 * len(residues),
        "weights_p": [str(v) for v in next(iter(p_weights))],
        "distinct_weight_vectors": {"p": len(p_weights), "r": len(r_weights)},
        "min_weight_r": str(min(min(w) for w in r_weights)),
        "max_weight_r": str(max(max(w) for w in r_weights)),
        "exact_truth_entries": len(residues) * 10,
        "truth_differences": no_hit,
        "squared_norm_checks": 2 * len(residues),
        "norm_grid_checks": 2 * len(residues),
        "archived_interval_checks": 10 * len(residues),
        "misses": misses,
        "binary64_interval_checks": 10 * len(residues),
        "binary64_misses": rounded_misses,
        "minimal_binary64_intervals": dict(tight),
        "maximum_width_display_difference_in_ulps": width_error,
        "timing_aggregates_match": True,
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--save", action="store_true", help="write a new audit record")
    args = cli.parse_args()
    flint.ctx.threads = 1
    start, clock = process_time_ns(), perf_counter_ns()
    checks = audit()
    run = {
        "cpu_ns": process_time_ns() - start,
        "wall_ns": perf_counter_ns() - clock,
        "peak_rss_kib": getrusage(RUSAGE_SELF).ru_maxrss,
        "python_flint": flint.__version__,
        "affinity": sorted(os.sched_getaffinity(0)),
        "nice": os.nice(0),
    }
    output = Path(__file__).with_suffix(".json")
    if args.save:
        with output.open("x") as f:
            json.dump({"checks": checks, "run": run}, f, sort_keys=True, indent=2)
            f.write("\n")
    require(
        json.loads(output.read_text())["checks"] == checks,
        "changed independent results",
    )
    print("All checks passed", run)


if __name__ == "__main__":
    main()
