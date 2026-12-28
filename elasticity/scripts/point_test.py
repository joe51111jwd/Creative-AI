"""Two fixed non-nodal material probes during a chain of additions, cuts and moves."""

from __future__ import annotations

import argparse
import gzip
import json
from collections import Counter
from dataclasses import asdict
from hashlib import sha256
from math import nextafter
from pathlib import Path
from statistics import median
from time import perf_counter_ns, process_time_ns

from flint import fmpq as Q
from flint import fmpq_mat as QM

from editbounds.binary import rational
from editbounds.examples import beam_region, cap_region
from editbounds.general import Exterior
from editbounds.model import CAP_FORCE, EPS, Mesh, chain, dofs
from editbounds.points import displacement_rows, norm_interval
from editbounds.reference import (
    ExactFull,
    exact_assemble,
    tensor_element,
    tensor_moment,
)
from editbounds.verified import Bounds

MESH = Mesh(3, 2, 2)
SEED = 2026123007
COUNT = 1024
CELL = 6 * (MESH.nx - 1) * MESH.ny * MESH.nz
P = (MESH.nx - Q(1, 4), Q(1, 2), Q(1, 4))
R = (MESH.nx + Q(1, 4), Q(5, 3), Q(4, 3))
NAMES = ("work", "px", "py", "pz", "rx", "ry", "rz", "norm_p", "norm_r", "stress")
POWERS = (1, 1, 1, 1, 1, 1, 1, 2, 2, 4)


def prepare():
    base = beam_region(MESH)
    return Exterior.prepare(base, MESH.trace, displacement_rows(base, CELL, P))


def probe(cache, design):
    patch = cap_region(MESH, design)
    local = displacement_rows(patch, 0, R)
    b = cache.evaluate(patch, local)
    p, r = norm_interval(b, 1), norm_interval(b, 4)
    return Bounds(
        (*b.lo[:-1], p[0], r[0], b.lo[-1]), (*b.hi[:-1], p[1], r[1], b.hi[-1])
    )


def weights(design):
    # Independent formulas from the two physical locations. Both are strictly
    # inside their cells. The apex weight changes whenever its height changes.
    m = MESH
    xyz = ((m.nx - 1, 0, 0), (m.nx, 0, 0), (m.nx, 1, 0), (m.nx, 1, 1))
    h = Q(64, design.height)
    a = Q(1, 3) - h / 2
    group_p = tuple((m.node(*v), Q(1, 4)) for v in xyz)
    group_r = tuple(zip((*m.trace[:3], m.n // 3), (a, Q(1, 3), a, h), strict=True))
    return group_p, group_r


def full(base, design):
    # A fresh full rational solve with tensor-form element matrices. Keep
    # the unchanged assembly, as for ExactFull. No condensed rows or bounds.
    n = MESH.n + design.private
    k = QM(
        [row + [0] * design.private for row in base.K.tolist()]
        + [[0] * n for _ in range(design.private)]
    )
    f = QM(n, 1)
    for i, val in MESH.loads().items():
        f[i, 0] = val
    for j, val in enumerate(CAP_FORCE):
        f[MESH.n + j, 0] = val
    nodes = (*MESH.trace, *range(MESH.n // 3, n // 3))
    xyz, cells = design.geometry()
    elements = list(base.elements)
    for t, mu in cells:
        ids = dofs([nodes[i] for i in t])
        ke, grad = tensor_element([xyz[i] for i in t], mu)
        elements.append((ids, grad, mu, ke))
        exact_assemble(k, ke, ids)
    u = k.solve(f, algorithm="dixon")
    if k * u != f:
        raise ArithmeticError("nonzero rational residual")
    v = u.entries()
    moment = EPS**4 + sum(
        tensor_moment(grad, mu, [v[i] if i >= 0 else Q(0) for i in ids])
        for ids, grad, mu, _ in elements
    )
    a, b = (
        [sum(w * v[3 * i + j] for i, w in group) for j in range(3)]
        for group in weights(design)
    )
    return (
        (f.transpose() * u)[0, 0],
        *a,
        *b,
        sum(x * x for x in a),
        sum(x * x for x in b),
        moment,
    )


def timed(fn, *args):
    t, c = perf_counter_ns(), process_time_ns()
    result = fn(*args)
    return result, (process_time_ns() - c, perf_counter_ns() - t)


def make(folder, count):
    folder.mkdir(exist_ok=True, parents=True)
    a, setup = timed(prepare)
    b, ref = timed(ExactFull, MESH)
    path = folder / "points.jsonl.gz"
    with gzip.open(path, "wt", compresslevel=6) as out:
        for i, (kind, design) in enumerate(chain(count, SEED)):
            queries = [(probe, a), (full, b)]
            times, items = {}, {}
            for fn, obj in queries if i % 2 == 0 else reversed(queries):
                items[fn], times[fn.__name__] = timed(fn, obj, design)
            row = {
                "i": i,
                "kind": kind,
                "design": asdict(design),
                "ns": times,
                "lo": list(map(str, items[probe].lo)),
                "hi": list(map(str, items[probe].hi)),
                "truth": list(map(str, items[full])),
            }
            if i == 0:
                row["setup_ns"] = {"probe": setup, "full": ref}
            out.write(json.dumps(row, separators=(",", ":")) + "\n")
            if (i + 1) % 128 == 0:
                print(i + 1, "point queries", flush=True)


def validate(folder, count, *, fresh=False, save=False):
    path = folder / "points.jsonl.gz"
    if fresh:
        a, b = prepare(), ExactFull(MESH)
    misses, outside = [], []
    widths = {k: [] for k in NAMES}
    tight, changes, distinct = Counter(), Counter(), set()
    timing = {k: [0, 0] for k in ("probe", "full")}
    with gzip.open(path, "rt") as inp:
        for i, ((kind, design), text) in enumerate(
            zip(chain(count, SEED), inp, strict=True)
        ):
            item = json.loads(text)
            if (
                item["i"] != i
                or kind != item["kind"]
                or json.loads(json.dumps(asdict(design))) != item["design"]
            ):
                raise ValueError(f"wrong design at {i}")
            distinct.add(design)
            changes[kind] += 1
            if i == 0:
                setup = item["setup_ns"]
            for k, times in timing.items():
                for j in range(2):
                    times[j] += item["ns"][k][j]
            truth = tuple(Q(x) for x in item["truth"])
            box = Bounds(*(tuple(Q(x) for x in item[k]) for k in ("lo", "hi")))
            if fresh and (box != probe(a, design) or truth != full(b, design)):
                raise ArithmeticError(f"changed result at row {i}")
            lower, upper = box.binary64()
            for name, y, p, lo, hi, x, z in zip(
                NAMES, truth, POWERS, box.lo, box.hi, lower, upper, strict=True
            ):
                if lo**p > y or y > hi**p or (p != 1 and lo < 0):
                    misses.append([i, name])
                if rational(x) ** p > y or y > rational(z) ** p or (p != 1 and x < 0):
                    outside.append([i, name])
                if (x == z and rational(x) ** p == y) or (
                    nextafter(x, float("inf")) == z
                    and rational(x) ** p < y < rational(z) ** p
                ):
                    tight[name] += 1
                widths[name].append(
                    (
                        float(hi - lo),
                        float(hi - lo) / abs(float(y)) ** (1 / p) if y else None,
                    )
                )

    stats = {}
    for name, pairs in widths.items():
        stats[name] = {}
        for j, k in enumerate(("absolute", "relative")):
            vals = sorted(v[j] for v in pairs if v[j] is not None)
            if vals:
                i = (len(vals) - 1) * 95
                p95 = (
                    vals[i // 100]
                    + (vals[(i + 99) // 100] - vals[i // 100]) * (i % 100) / 100
                )
                stats[name][k] = {
                    "n": len(vals),
                    "median": median(vals),
                    "p95": p95,
                    "max": max(vals),
                }
    summary = {
        "count": count,
        "seed": SEED,
        "mesh": asdict(MESH),
        "point_p": list(map(str, P)),
        "point_r": list(map(str, R)),
        "keys": NAMES,
        "powers": POWERS,
        "edits": changes,
        "distinct": len(distinct),
        "misses": misses,
        "binary64_misses": outside,
        "tightest_binary64": tight,
        "widths": stats,
        "timing_keys": ("cpu", "wall"),
        "setup_ns": setup,
        "online_ns": timing,
        "archive_sha256": sha256(path.read_bytes()).hexdigest(),
    }
    dest = folder / "points.json"
    report = json.dumps(summary, indent=2) + "\n"
    if save:
        with dest.open("x") as out:
            out.write(report)
    if dest.read_text() != report:
        raise ArithmeticError("point summary disagrees with archive")
    print(
        count,
        "edits,",
        len(distinct),
        "distinct designs,",
        sum(tight.values()),
        "minimal intervals",
    )
    if misses or outside:
        raise ArithmeticError((misses, outside))


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true", help="read the archive only")
    cli.add_argument(
        "--fresh", action="store_true", help="recompute both paths against the archive"
    )
    cli.add_argument("--count", type=int, default=COUNT)
    cli.add_argument("--folder", type=Path, default=Path("results"))
    args = cli.parse_args()
    if args.count < 1:
        cli.error("positive count needed")
    if not (args.check or args.fresh):
        if (args.folder / "points.json").exists() or (
            args.folder / "points.jsonl.gz"
        ).exists():
            cli.error("supply --folder with fresh paths or select --check")
        make(args.folder, args.count)
    validate(
        args.folder, args.count, fresh=args.fresh, save=not (args.check or args.fresh)
    )
