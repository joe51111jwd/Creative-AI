"""Reproduce and verify a tiny beam walk with exact displacement witnesses.

Run as python -m scripts.tiny --folder results --run to write a fresh archive.
Omit --run to verify the archive with a complete fresh replay. A fixed geometry,
seed and precision keep the script and its witnesses self-contained.
"""

import argparse
import gzip
import hashlib
import json
import math
import os
import platform
import statistics
import sys
import time
from collections import Counter
from importlib.metadata import version
from itertools import permutations, product
from pathlib import Path
from random import Random

from flint import ctx
from flint import fmpq as Q
from flint import fmpq_mat as QM
from flint import fmpz_mat as Z
from threadpoolctl import threadpool_info, threadpool_limits

from editbounds.model import TETS, UNIT, Mesh, dofs, vm2
from editbounds.patch import Ledger, template
from editbounds.quick import quick_anchor
from editbounds.taylor import TaylorLedger

SEED = 0x54494E59
COUNT = 1024
BITS = 160
INITIAL = (6,) * 8
MESH = Mesh(2, 2, 2)
METHODS = ("ledger", "taylor")
OUTPUTS = ("compliance", "tip_z", "mid_y", "stress")


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


def signature(mask):
    # With x=0 clamped, yzx and zyx leave just the same final free vertex
    # with the same gradient (1,0,0). Avoid even these paired aliases.
    return tuple(3 if j < 4 and k == 5 else k for j, k in enumerate(mask))


def walk():
    rng = Random(SEED)
    restarts = 0
    while True:
        current = INITIAL
        seen = {signature(current)}
        path = []
        for _ in range(COUNT):
            choices = []
            for j, old in enumerate(current):
                for k in range(6) if old == 6 else (6,):
                    candidate = current[:j] + (k,) + current[j + 1 :]
                    if signature(candidate) not in seen:
                        choices.append((j, k, candidate))
            if not choices:
                restarts += 1
                break
            j, k, current = rng.choice(choices)
            seen.add(signature(current))
            path.append((j, k, current))
        else:
            return path, restarts


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def elements(mask):
    """Fresh global coordinates, signed inverse Jacobians, constrained row map."""
    for origin, missing in zip(product(range(2), repeat=3), mask, strict=True):
        for k, axes in enumerate(permutations(range(3))):
            if k == missing:
                continue
            nodes = [origin]
            for axis in axes:
                p = list(nodes[-1])
                p[axis] += 1
                nodes.append(tuple(p))
            a, b, c = [tuple(p[t] - origin[t] for t in range(3)) for p in nodes[1:]]
            cof = [cross(b, c), cross(c, a), cross(a, b)]
            det = sum(a[t] * cof[0][t] for t in range(3))
            require(abs(det) == 1, "unexpected volume")
            gradients = [tuple(det * v for v in row) for row in cof]
            gradients.insert(0, tuple(-sum(col) for col in zip(*gradients)))
            offsets = [-1 if x == 0 else 3 * ((x - 1) * 9 + 3 * y + z) for x, y, z in nodes]
            yield list(zip(offsets, gradients, strict=True))


def full(mask):
    """Independent integer assembly, exact solve and integer stress evaluation.

    K_ia,jb / volume is delta_ab (g_i dot g_j) + g_ia g_jb + g_ib g_ja
    for lambda=mu=1. Use 60K and 60f throughout the solve. Neither anchor
    nor any model tables or element factors are read here.
    """
    tets = list(elements(mask))
    rows = [[0] * 54 for _ in range(54)]
    for tet in tets:
        for i, g in tet:
            if i < 0:
                continue
            for j, h in tet:
                if j < 0:
                    continue
                dot = g[0] * h[0] + g[1] * h[1] + g[2] * h[2]
                for a in range(3):
                    row = rows[i + a]
                    for b in range(3):
                        row[j + b] += 10 * ((dot if a == b else 0) + g[a] * h[b] + g[b] * h[a])
    load = [0] * 51 + [12, 6, -15]
    stiffness = Z(rows)
    rhs = Z(54, 1, load)
    solution = stiffness.solve(rhs).entries()
    d = math.lcm(*(int(v.q) for v in solution))
    x = [int(v.p) * (d // int(v.q)) for v in solution]
    require(d > 0 and math.gcd(d, *x) == 1, "noncanonical displacement")
    require(stiffness * Z(54, 1, x) == rhs * d, "solve residual")
    work = Q(12 * x[51] + 6 * x[52] - 15 * x[53], 60 * d)
    forces = [0] * 54
    energy6 = moment4 = 0
    for tet in tets:
        # G and sigma carry a common implicit denominator d. The symmetric
        # stress tensor supplies an independent equilibrium check as well.
        G = [
            [sum(x[i + a] * g[b] for i, g in tet if i >= 0) for b in range(3)] for a in range(3)
        ]
        trace = sum(G[a][a] for a in range(3))
        sigma = [
            [G[a][b] + G[b][a] + (trace if a == b else 0) for b in range(3)] for a in range(3)
        ]
        for i, g in tet:
            if i >= 0:
                for a in range(3):
                    forces[i + a] += 10 * sum(sigma[a][b] * g[b] for b in range(3))
        energy6 += sum(sigma[a][b] * G[a][b] for a in range(3) for b in range(3))
        twice_vm2 = (
            3 * sum(s * s for row in sigma for s in row)
            - sum(sigma[a][a] for a in range(3)) ** 2
        )
        require(twice_vm2 >= 0, "negative squared von Mises stress")
        moment4 += twice_vm2**2
    require(forces == [d * f for f in load], "stress equilibrium")
    require(work == Q(energy6, 6 * d * d), "strain energy")
    return x, d, (work, Q(x[29], d), Q(x[19], d), Q(moment4, 4 * d**4) + Q(1, 10**12))


def public_check(mask, x, d, truth):
    """Re-evaluate the witness using the public P1 tables outside timing."""
    f = [Q(0)] * MESH.n
    moment = Q(1, 10**12)
    for j, missing in enumerate(mask):
        nodes = MESH.cell(j)
        for k, tet in enumerate(TETS):
            if k == missing:
                continue
            ids = dofs(nodes[t] for t in tet)
            u = QM(12, 1, [Q(x[i], d) if i >= 0 else Q(0) for i in ids])
            for i, force in zip(ids, (UNIT[k].K * u).entries(), strict=True):
                if i >= 0:
                    f[i] += force
            moment += vm2((UNIT[k].stress * u).entries()) ** 2
    load = MESH.loads()
    require(f == [load.get(i, Q(0)) for i in range(MESH.n)], "public element residual")
    require(
        truth
        == (
            sum(v * x[i] for i, v in load.items()) / d,
            *(Q(x[i], d) for i in MESH.observations),
            moment,
        ),
        "public outputs",
    )


def contains(j, value, lo, hi):
    if j == 3:
        return hi >= 0 and max(Q(0), lo) ** 4 <= value <= hi**4
    return lo <= value <= hi


def statistics_row(values):
    ordered = sorted(values)
    return {
        "min": ordered[0],
        "median": statistics.median(ordered),
        "mean": statistics.fmean(ordered),
        "p95": ordered[math.ceil(len(ordered) * 0.95) - 1],
        "max": ordered[-1],
    }


def timed(call):
    start = time.perf_counter_ns()
    cpu = time.process_time_ns()
    result = call()
    return result, {
        "cpu_ns": time.process_time_ns() - cpu,
        "wall_ns": time.perf_counter_ns() - start,
    }


def replay(path):
    boxes = {}
    times = {}
    for name in METHODS:
        template.cache_clear()
        prepare = (
            (lambda: Ledger(quick_anchor(MESH, bits=BITS)))
            if name == "ledger"
            else (lambda: TaylorLedger.prepare(MESH, bits=BITS))
        )
        state, setup = timed(prepare)
        boxes[name], queries = timed(
            lambda state=state: [state.set_cell(j, k if k < 6 else None) for j, k, _ in path]
        )
        times[name] = {"setup": setup, "queries": queries}
    exact, queries = timed(lambda: [full(mask) for _, _, mask in path])
    times["full"] = {"setup": {"cpu_ns": 0, "wall_ns": 0}, "queries": queries}
    for entry in times.values():
        entry["total"] = {key: entry["setup"][key] + entry["queries"][key] for key in queries}
    return boxes, exact, times


def checks(path, boxes, exact):
    width = {name: [[] for _ in OUTPUTS] for name in METHODS}
    relative = {name: [[] for _ in OUTPUTS] for name in METHODS}
    issues = []
    seen = {INITIAL}
    previous = INITIAL
    strict = smaller = 0
    ratio = []
    raw = bytearray()
    for i, ((cell, k, mask), (x, d, truth)) in enumerate(zip(path, exact, strict=True)):
        require(
            mask not in seen and len(mask) == 8 and all(0 <= v <= 6 for v in mask),
            f"invalid mask {i}",
        )
        require(
            [j for j in range(8) if mask[j] != previous[j]] == [cell]
            and mask[cell] == k
            and 6 in (previous[cell], k),
            f"invalid edit {i}",
        )
        seen.add(mask)
        previous = mask
        public_check(mask, x, d, truth)
        row = {"i": i, "mask": list(mask), "x": x, "d": d, "truth": list(map(str, truth))}
        for name in METHODS:
            box = boxes[name][i]
            row[name] = {"lo": list(map(str, box.lo)), "hi": list(map(str, box.hi))}
            lo64, hi64 = box.binary64()
            for j, label in enumerate(OUTPUTS):
                lo, hi = box.lo[j], box.hi[j]
                l64, h64 = Q(*lo64[j].as_integer_ratio()), Q(*hi64[j].as_integer_ratio())
                for kind, ok in [
                    ("rational", contains(j, truth[j], lo, hi)),
                    ("binary64", contains(j, truth[j], l64, h64)),
                    ("binary64_outward", l64 <= lo <= hi <= h64),
                ]:
                    if not ok:
                        issues.append([i, name, label, kind])
                w = float(hi - lo)
                width[name][j].append(w)
                magnitude = abs(float(truth[j]))
                if j == 3:
                    magnitude = math.sqrt(math.sqrt(magnitude))
                if magnitude:
                    relative[name][j].append(w / magnitude)
        old, new = (boxes[name][i] for name in METHODS)
        if not (old.lo[:3] == new.lo[:3] and old.hi[:3] == new.hi[:3]):
            issues.append([i, "linear outputs differ"])
        if not old.lo[3] <= new.lo[3] <= new.hi[3] <= old.hi[3]:
            issues.append([i, "stress not nested"])
        if old.lo[3] < new.lo[3] or old.hi[3] > new.hi[3]:
            strict += 1
        if old.lo[3] < old.hi[3]:
            ratio.append(float((new.hi[3] - new.lo[3]) / (old.hi[3] - old.lo[3])))
        smaller += (new.hi[3] - new.lo[3]) * 2 <= (old.hi[3] - old.lo[3])
        raw.extend(json.dumps(row, separators=(",", ":")).encode() + b"\n")
    summary = {
        "rows": len(path),
        "distinct_masks": len(seen) - 1,
        "distinct_displacements": len({(tuple(x), d) for x, d, _ in exact}),
        "distinct_truth_tuples": len({tuple(map(str, t)) for _, _, t in exact}),
        "removals": sum(k < 6 for _, k, _ in path),
        "restorations": sum(k == 6 for _, k, _ in path),
        "holes_histogram": dict(
            sorted(Counter(str(8 - m.count(6)) for _, _, m in path).items())
        ),
        "max_denominator_bits": max(d.bit_length() for _, d, _ in exact),
        "public_P1_checks": len(path),
        "checks_per_method": {
            kind: len(path) * 4
            for kind in ("rational_containment", "binary64_containment", "binary64_outward")
        },
        "issues": issues,
        "strictly_narrower_stress": strict,
        "at_most_half_stress_width": smaller,
        "stress_width_taylor_over_ledger": statistics_row(ratio),
        "absolute_width": {
            name: {
                label: statistics_row(values)
                for label, values in zip(OUTPUTS, width[name], strict=True)
            }
            for name in METHODS
        },
        "relative_width_nonzero_truth": {
            name: {
                label: statistics_row(values)
                for label, values in zip(OUTPUTS, relative[name], strict=True)
            }
            for name in METHODS
        },
    }
    return bytes(raw), summary


def digest(data):
    return hashlib.sha256(data).hexdigest()


def sources():
    root = Path(__file__).resolve().parents[1]
    files = [Path(__file__).resolve()]
    files.extend(
        Path(module.__file__).resolve()
        for module_name, module in sys.modules.items()
        if module_name == "editbounds" or module_name.startswith("editbounds.")
    )
    return {str(path.relative_to(root)): digest(path.read_bytes()) for path in sorted(files)}


def run(folder, write):
    archive = folder / "tiny.jsonl.gz"
    manifest = folder / "tiny.json"
    if write:
        folder.mkdir(parents=True, exist_ok=True)
        if any(p.exists() for p in (archive, manifest)):
            raise FileExistsError("refusing to overwrite tiny results")
    else:
        saved = json.loads(manifest.read_text())
        compressed = archive.read_bytes()
        require(saved["archive_sha256"] == digest(compressed), "archive checksum mismatch")
    path, restarts = walk()
    boxes, exact, times = replay(path)
    raw, summary = checks(path, boxes, exact)
    details = {
        "seed": SEED,
        "restarts": restarts,
        "generation": "Python Random.choice among legal one-tet moves to new masks, ordered by cube then tetrahedron. Start intact. Exclude equivalent yzx and zyx losses at x=0 for the revisit test. Restart with continuing RNG on dead end.",
        "mesh": "2 x 2 x 2 unit cubes, 48 Kuhn tetrahedra before edits, lambda = mu = 1, x=0 clamped",
        "mask": "Lexicographic xyz cubes. 6 for intact, 0..5 for missing xyz, xzy, yxz, yzx, zxy, zyx path respectively.",
        "x_over_d": "54 free components, xyz at each node, lexicographic xyz nodes, x=1,2. Force (1/5,1/10,-1/4) at (2,2,2).",
        "truth": "Work, z at (2,0,0), y at (1,2,0), 1/10^12 + sum von Mises^4. The ledger and taylor endpoints bound the positive fourth root in slot four.",
        "reference": "Fresh signed Jacobians, full 60K assembly, FLINT exact solve, residual, energy, stress equilibrium and squared deviatoric invariant at every step. Then separate model.UNIT residual and vm2 checks.",
        "methods": "Ledger(quick_anchor(mesh)) and TaylorLedger.prepare(mesh)",
        "bits": BITS,
        "widths": "hi - lo on the reported (rooted stress) scale. Relative widths divide by absolute nonzero truth. Statistics use binary64 with nearest-rank p95. Containment checks use exact rational comparisons, raising nonnegative stress endpoints to the fourth power.",
        "summary": summary,
        "source_sha256": sources(),
    }
    if write:
        compressed = gzip.compress(raw, compresslevel=6, mtime=0)
        details.update(
            {
                "archive_sha256": digest(compressed),
                "timing": "One sequential pass per method. Wall and process CPU nanoseconds from perf_counter_ns and process_time_ns. Each ledger starts with its own setup after clearing the element template cache. The total charges setup and all 1,024 queries. Full solves include assembly, all witness and output computations and internal checks in every query. Imports, walk, cache clearing, public-table recheck, comparisons and archive I/O excluded. Observational timings in a shared environment.",
                "times": times,
                "environment": {
                    "python": platform.python_version(),
                    "platform": platform.platform(),
                    "packages": {
                        p: version(p)
                        for p in ("python-flint", "numpy", "scipy", "threadpoolctl")
                    },
                    "cpu_affinity": sorted(os.sched_getaffinity(0))
                    if hasattr(os, "sched_getaffinity")
                    else None,
                    "flint_threads": ctx.threads,
                    "pools": [
                        {
                            key: pool.get(key)
                            for key in (
                                "user_api",
                                "internal_api",
                                "num_threads",
                                "version",
                                "architecture",
                            )
                        }
                        for pool in threadpool_info()
                    ],
                },
            }
        )
        with archive.open("xb") as stream:
            stream.write(compressed)
        with manifest.open("x") as stream:
            json.dump(details, stream, sort_keys=True, indent=2, allow_nan=False)
            stream.write("\n")
    else:
        for key, value in details.items():
            require(saved[key] == value, f"manifest mismatch in {key}")
        require(gzip.decompress(compressed) == raw, "full replay disagrees with the archive")
        for method in (*METHODS, "full"):
            record = saved["times"][method]
            for key in ("cpu_ns", "wall_ns"):
                require(
                    record["setup"][key] + record["queries"][key] == record["total"][key],
                    f"invalid timing total {method}",
                )
    print(
        "Wrote" if write else "Verified",
        archive,
        digest(compressed),
        len(path),
        "steps",
        len(summary["issues"]),
        "issues",
    )
    require(not summary["issues"], "see tiny.json for all disagreements")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path, default=Path("results"))
    parser.add_argument("--run", action="store_true", help="create new results")
    args = parser.parse_args()
    prior_threads = ctx.threads
    try:
        ctx.threads = 1
        with threadpool_limits(limits=1):
            run(args.folder, args.run)
    finally:
        ctx.threads = prior_threads


if __name__ == "__main__":
    main()
