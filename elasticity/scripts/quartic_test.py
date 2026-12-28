"""Paired exact checks of projected, grouped and direct Gram Green queries.

Run with python -m scripts.quartic_test. The --check mode replays the recorded
rational comparisons and interval exports without recomputing any linear solve.
"""

from __future__ import annotations

import argparse
import gzip
import json
import os
from bisect import bisect_right
from collections import Counter
from dataclasses import asdict
from fractions import Fraction
from hashlib import sha256
from itertools import product
from math import comb, inf, nextafter
from pathlib import Path
from random import Random
from time import perf_counter, process_time

from flint import ctx
from threadpoolctl import threadpool_limits

from editbounds import Bounds, Green, Region
from editbounds.examples import beam_probes, cap_region, with_cap
from editbounds.experiments import (
    BITS,
    EXACT_MESH,
    by_out,
    hardware,
    quantiles,
    save_json,
    save_record,
    widths,
)
from editbounds.model import CAP_FORCE, OUT, TETS, Design, Fin, Q
from editbounds.quartic import gram_entries, grouped_entries, with_quartic
from editbounds.reference import ExactFull, exact_misses

ANCHOR = Design(192, (None,) * 4)
KINDS = ("holes", "retire", "move", "extend")
NAMES = ("projected", "grouped", "gram")
SEED = 603492257


def catalog(mesh):
    # Each candidate support-side tet has all its free nodes on the selected
    # first slice. On this clamp the two tets with only the far corner free
    # have identical reduced stiffness and stress, so omit the second one.
    front = {mesh.node(1, y + 1, z + 1) for y, z in product(range(mesh.ny), range(mesh.nz))}
    options = []
    for c in range(mesh.ny * mesh.nz):
        nodes = mesh.cell(c)
        valid = [
            6 * c + k
            for k, t in enumerate(TETS)
            if k != 5 and all(nodes[i] < 0 or nodes[i] in front for i in t)
        ]
        options.append([None, *valid])
    pool = []
    for choice in product(*options):
        holes = tuple(j for j in choice if j is not None)
        if 2 <= len(holes) <= 4:
            pool.append(holes)
    eligible = front.union(mesh.trace, [mesh.n // 3])
    return pool, list(product(sorted(eligible), range(3)))


def cases(mesh, count, seed):
    """Paired designs with distinct hole patterns sampled without replacement."""
    pool, sites = catalog(mesh)
    if count <= 0 or count % 4 or count > 4 * len(pool):
        raise ValueError(f"count must be a positive multiple of four up to {4 * len(pool)}")
    gen = Random(seed)
    gen.shuffle(sites)
    heights = [h for h in range(160, 225) if h != ANCHOR.height]
    rows = []
    for holes in gen.sample(pool, count // 4):
        fins = [None] * 4
        for i in gen.sample(range(4), gen.randint(1, 4)):
            fins[i] = Fin(gen.randint(64, 144), gen.randint(32, 96), gen.randint(96, 512))
        moved = Design(gen.choice(heights), ANCHOR.fins)
        extended = Design(ANCHOR.height, tuple(fins))
        for kind, design in zip(KINDS, [ANCHOR, None, moved, extended], strict=True):
            rows.append((kind, holes, design))
    return sites, rows


def patch_for(mesh, base, kind, holes, design):
    remove = holes
    patch = None
    if kind in ("retire", "move"):
        remove = (*holes, *range(6 * mesh.nc, len(base.cells)))
        if kind == "retire":
            cancel = {(mesh.n // 3, j): -f for j, f in enumerate(CAP_FORCE)}
            patch = Region({}, (), loads=cancel)
        else:
            patch = cap_region(mesh, design, include_load=False)
    elif kind == "extend":
        # Keep both original cap tetrahedra. Only the appended fins are new.
        cap = cap_region(mesh, design, include_load=False)
        patch = Region(cap.coordinates, cap.cells[2:])
    cells = {j // 6 for j in holes}
    if kind != "holes":
        cells.add((mesh.nx - 1) * mesh.ny * mesh.nz + (mesh.ny // 2) * mesh.nz + mesh.nz // 2)
    near = sorted({6 * c + k for c in cells for k in range(6)}.difference(holes))
    return remove, patch, near


def encoded_design(design):
    if design is None:
        return None
    fields = asdict(design)
    fields["fins"] = list(fields["fins"])
    return fields


def case_data(mesh, base, sites, i, case):
    kind, holes, design = case
    remove, patch, near = patch_for(mesh, base, kind, holes, design)
    changed = {v for j in remove for v in base.cells[j].nodes}
    if patch:
        changed.update(v for cell in patch.cells for v in cell.nodes)
        changed.update(v for v, _ in patch.loads)
    k = sum(v in changed for v, _ in sites)
    new = 3 * len(changed.difference(base.coordinates))
    description = {
        "i": i,
        "kind": kind,
        "holes": list(holes),
        "remove": list(remove),
        "near": near,
        "design": encoded_design(design),
        "k": k,
        "new": new,
    }
    return description, (remove, patch, near)


def timed(fn, *args, **kwargs):
    wall = perf_counter()
    cpu = process_time()
    out = fn(*args, **kwargs)
    return out, {"cpu_s": process_time() - cpu, "wall_s": perf_counter() - wall}


def memory():
    # Process-wide samples include imported libraries and allocator reuse.
    path = Path("/proc/self/status")
    if not path.exists():
        return {}
    return {
        key: int(rest.split()[0])
        for line in path.read_text().splitlines()
        for key, _, rest in [line.partition(":")]
        if key in ("VmRSS", "VmHWM")
    }


def query(cache, remove, patch, near, project):
    box = cache.evaluate(remove, patch, refine=near, project=project)
    return box, box.binary64()


def encode(box, binary, timing):
    return dict(
        lo=list(map(str, box.lo)),
        hi=list(map(str, box.hi)),
        binary_lo=[x.hex() for x in binary[0]],
        binary_hi=[x.hex() for x in binary[1]],
        **timing,
    )


def decode(record):
    box = Bounds(*(tuple(map(Q, record[side])) for side in ("lo", "hi")))
    endpoints = tuple(
        tuple(map(float.fromhex, record[side])) for side in ("binary_lo", "binary_hi")
    )
    if box.binary64() != endpoints:
        raise AssertionError("binary64 export differs from recorded endpoints")
    binary = Bounds(*(tuple(Q(*x.as_integer_ratio()) for x in side) for side in endpoints))
    return box, binary


def stats(rows, seed):
    # Reconstruct exact rationals even when the input was just written.
    mesh = EXACT_MESH
    base = with_cap(mesh, ANCHOR)
    sites, designs = cases(mesh, len(rows), seed)
    seen, outputs = {}, {}
    duplicates, repeated_truth = [], []
    misses, binary_misses, inward, different_linear, crossing = [], [], [], [], []
    widths_by = {name: [] for name in NAMES}
    double_by = {name: [] for name in NAMES}
    relative = {name: {kind: [] for kind in KINDS} for name in NAMES}
    for i, (row, case) in enumerate(zip(rows, designs, strict=True)):
        expected, _ = case_data(mesh, base, sites, i, case)
        if any(row[key] != value for key, value in expected.items()):
            raise AssertionError(f"case {i} does not match its seed")
        key = case[1:]
        if key in seen:
            duplicates.append([seen[key], i])
        seen[key] = i
        truth = tuple(map(Q, row["truth"]))
        if truth in outputs:
            repeated_truth.append([outputs[truth], i])
        outputs[truth] = i
        projected = None
        for name in NAMES:
            box, binary = decode(row[name])
            if len(box.lo) != len(OUT) or len(binary.lo) != len(OUT):
                raise AssertionError("missing endpoint")
            misses.extend([i, name, OUT[j]] for j in exact_misses(box, truth))
            binary_misses.extend([i, name, OUT[j]] for j in exact_misses(binary, truth))
            inward.extend(
                [i, name, OUT[j]]
                for j in range(len(OUT))
                if binary.lo[j] > box.lo[j] or binary.hi[j] < box.hi[j]
            )
            if projected is None:
                projected = box
            else:
                different_linear.extend(
                    [i, name, OUT[j]]
                    for j in range(len(OUT) - 1)
                    if (projected.lo[j], projected.hi[j]) != (box.lo[j], box.hi[j])
                )
                if projected.lo[-1] > box.lo[-1] or projected.hi[-1] < box.hi[-1]:
                    crossing.append([i, name])
            widths_by[name].append(widths(box))
            double_by[name].append(widths(binary))
            relative[name][row["kind"]].append(
                widths_by[name][-1][-1] / float(truth[-1]) ** 0.25
            )

    variants = {}
    for name in NAMES:
        values = relative[name]
        variants[name] = {
            "absolute_width": by_out(widths_by[name]),
            "binary64_width": by_out(double_by[name]),
            "relative_stress_width": quantiles([v for batch in values.values() for v in batch]),
            "relative_by_kind": {k: quantiles(v) for k, v in values.items()},
        }
    timing = {}
    for name in (*NAMES, "exact"):
        timing[name] = {}
        for clock in ("cpu_s", "wall_s"):
            times = [row[name][clock] for row in rows]
            timing[name][clock] = {
                "total": sum(times),
                "each": quantiles(times),
                "by_kind": {
                    k: quantiles([r[name][clock] for r in rows if r["kind"] == k])
                    for k in KINDS
                },
            }
    return {
        "distinct": len(seen),
        "distinct_outputs": len(outputs),
        "duplicates": duplicates,
        "repeated_truth": repeated_truth,
        "types": dict(Counter(r["kind"] for r in rows)),
        "k_counts": dict(sorted(Counter(str(r["k"]) for r in rows).items())),
        "new_counts": dict(sorted(Counter(str(r["new"]) for r in rows).items())),
        "misses": misses,
        "binary64_misses": binary_misses,
        "inward_exports": inward,
        "differing_linear_bounds": different_linear,
        "quartic_outside_projected": crossing,
        "variants": variants,
        "timing": timing,
    }


def validate(results):
    for name in (
        "misses",
        "binary64_misses",
        "inward_exports",
        "differing_linear_bounds",
        "duplicates",
    ):
        if results[name]:
            raise AssertionError(f"{name}: see the recorded discrepancies")


def run(count, seed, log):
    mesh = EXACT_MESH
    sites, designs = cases(mesh, count, seed)
    base = with_cap(mesh, ANCHOR)
    setup, footprint, stores = {}, {}, {}
    footprint["before"] = memory()
    ref, setup["exact"] = timed(ExactFull, mesh)
    footprint["exact"] = memory()
    g, setup["projected"] = timed(
        Green.prepare, base, beam_probes(mesh), sites=sites, bits=BITS
    )
    stores["projected"] = g
    footprint["projected"] = memory()
    for name in ("grouped", "gram"):
        stores[name], setup[name] = timed(with_quartic, g, grouped=name == "grouped")
        footprint[name] = memory()
    s = len(sites)
    entries = {
        "projected": 3 * s * s + 2 * s + 2,
        "grouped": grouped_entries(s),
        "gram": gram_entries(s),
    }
    if entries["grouped"] != len(stores["grouped"].buckets[0].coefficients):
        raise AssertionError("incorrect grouped size")
    gram = stores["gram"].buckets[0].gram
    if entries["gram"] != gram.nrows() * gram.ncols():
        raise AssertionError("incorrect Gram size")
    print("setup", setup, "entries", entries, flush=True)
    rows = []
    for i, case in enumerate(designs):
        row, args = case_data(mesh, base, sites, i, case)
        _, holes, design = case
        truth, row["exact"] = timed(ref.solve, design, holes)
        row["truth"] = list(map(str, truth))
        # Rotate the three methods. Every edit and near list is identical.
        start = i % len(NAMES)
        for name in (*NAMES[start:], *NAMES[:start]):
            result, times = timed(query, stores[name], *args, name == "projected")
            row[name] = encode(*result, times)
        rows.append(row)
        if log:
            save_record(log, row)
        if not (i + 1) % 64:
            if log:
                log.flush()
            print("paired", i + 1, "cpu", round(process_time(), 2), flush=True)
    footprint["after_queries"] = memory()
    return rows, {
        "count": count,
        "seed": seed,
        "mesh": asdict(mesh),
        "anchor": encoded_design(ANCHOR),
        "sites": sites,
        "bins": 1,
        "bits": BITS,
        "entries": entries,
        "setup": setup,
        "memory_kib": footprint,
        "machine": hardware(),
        "flint_threads": ctx.threads,
        "affinity": sorted(os.sched_getaffinity(0))
        if hasattr(os, "sched_getaffinity")
        else None,
        "nice": os.getpriority(os.PRIO_PROCESS, 0) if hasattr(os, "getpriority") else None,
    }


def independent_replay(rows):
    """Recheck both formats in Fraction and count separated stress pairs."""
    truth = [tuple(map(Fraction, row["truth"])) for row in rows]
    total_pairs = comb(len(rows), 2)
    ties = sum(comb(n, 2) for n in Counter(t[-1] for t in truth).values())
    results = {"pairs": total_pairs, "equal_stresses": ties}
    for name in NAMES:
        adjacent = Counter()
        equal = Counter()
        on_boundary = Counter()
        ranges = []
        for row, exact in zip(rows, truth, strict=True):
            result = row[name]
            low = tuple(map(float.fromhex, result["binary_lo"]))
            high = tuple(map(float.fromhex, result["binary_hi"]))
            raw = [tuple(map(Fraction, result[side])) for side in ("lo", "hi")]
            double = [tuple(map(Fraction, side)) for side in (low, high)]
            for lo, hi in (raw, double):
                if not all(
                    l <= x <= h for l, x, h in zip(lo[:-1], exact[:-1], hi[:-1], strict=True)
                ):
                    raise AssertionError(f"{name} row {row['i']} missed a linear output")
                if hi[-1] < 0 or not max(0, lo[-1]) ** 4 <= exact[-1] <= hi[-1] ** 4:
                    raise AssertionError(f"{name} row {row['i']} missed stress")
            for j, label in enumerate(OUT):
                if not double[0][j] <= raw[0][j] <= raw[1][j] <= double[1][j]:
                    raise AssertionError(f"{name} row {row['i']} rounded inward")
                adjacent[label] += nextafter(low[j], inf) == high[j]
                equal[label] += low[j] == high[j]
                if j == len(OUT) - 1:
                    on_boundary[label] += any(
                        side[j] >= 0 and side[j] ** 4 == exact[j] for side in double
                    )
                else:
                    on_boundary[label] += exact[j] in (double[0][j], double[1][j])
            ranges.append((low[-1], high[-1]))
        # Each strict pair has a unique lower interval. Exact containment above
        # proves correctness of every order certified by disjoint intervals.
        lows = sorted(lo for lo, _ in ranges)
        ordered = sum(len(lows) - bisect_right(lows, hi) for _, hi in ranges)
        results[name] = {
            "adjacent_endpoints": dict(adjacent),
            "equal_endpoints": dict(equal),
            "binary64_boundary_hits": dict(on_boundary),
            "strict_binary64_stress_orders": ordered,
            "unresolved_unequal_pairs": total_pairs - ties - ordered,
        }
    return results


def check(manifest, path):
    meta = json.loads(manifest.read_text())
    if sha256(path.read_bytes()).hexdigest() != meta["log_sha256"]:
        raise AssertionError("log checksum differs")
    with gzip.open(path, "rt") as log:
        rows = [json.loads(line) for line in log]
    sites, _ = cases(EXACT_MESH, meta["count"], meta["seed"])
    if len(rows) != meta["count"] or [list(site) for site in sites] != meta["sites"]:
        raise AssertionError("wrong case count or site order")
    results = stats(rows, meta["seed"])
    if results != meta["statistics"]:
        raise AssertionError("recomputed statistics disagree")
    validate(results)
    print("replayed", len(rows), "records")
    print(json.dumps(independent_replay(rows), indent=2))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path, default=Path("results"))
    parser.add_argument("--count", type=int, default=1024)
    parser.add_argument("--seed", type=int, default=SEED)
    action = parser.add_mutually_exclusive_group()
    action.add_argument("--check", action="store_true")
    action.add_argument("--dry-run", action="store_true", help="run checks without saving")
    args = parser.parse_args()
    path, manifest = (args.folder / f"quartic.{ext}" for ext in ("jsonl.gz", "json"))
    ctx.threads = 1
    with threadpool_limits(limits=1):
        if args.check:
            check(manifest, path)
            return
        if args.dry_run:
            rows, meta = run(args.count, args.seed, None)
        else:
            args.folder.mkdir(exist_ok=True, parents=True)
            if manifest.exists() or path.exists():
                parser.error("use a fresh --folder or replay the existing log with --check")
            with gzip.open(path, "xt", compresslevel=5) as log:
                rows, meta = run(args.count, args.seed, log)
            meta["log_sha256"] = sha256(path.read_bytes()).hexdigest()
        meta["statistics"] = stats(rows, args.seed)
        if not args.dry_run:
            save_json(manifest, meta)
        validate(meta["statistics"])
        print(
            "distinct cases",
            meta["statistics"]["distinct"],
            "distinct reference outputs",
            meta["statistics"]["distinct_outputs"],
        )


if __name__ == "__main__":
    main()
