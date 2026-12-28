"""What can one old solution tell us? Three nested patches on the same edits.

The oracle uses exact tensor elements and a full solve per edit. The local
prediction gets a global work scalar, old displacements and loads on the patch
and the probe coordinates, an outside-load flag and two stress summaries.
Every statement about finite bounds presumes the true system is supported.
"""

from __future__ import annotations

import argparse
import gzip
import json
from collections import Counter
from hashlib import sha256
from pathlib import Path
from random import Random
from statistics import median
from time import perf_counter_ns, process_time_ns

from editbounds.envelope import envelope
from editbounds.model import EPS, QM, TETS, UNIT, Mesh, Q, dofs, vm2
from editbounds.reference import ExactFull, exact_assemble, tensor_moment

M = Mesh(3, 2, 2)
COUNT = 1152
SEED = 2026123101
PROBES = (3 * M.node(3, 1, 1) + 2, 3 * M.node(1, 1, 1) + 1)
GAPS = tuple(6 * j + j % 6 for j in range(M.nc))
PATCHES = ("tet", "cube", "strip")
NAMES = ("compliance", "tip_z", "near_y", "stress")
KINDS = ("remove", "add", "resize")


def stream(count):
    rng = Random(SEED)
    for i in range(count):
        kind = KINDS[i % 3]
        e = rng.choice(GAPS) if kind == "add" else rng.randrange(6 * M.nc)
        num = (
            rng.choice([v for v in range(64, 513) if v != 256])
            if kind != "remove"
            else 0
        )
        yield kind, e, num, rng.randrange(-256, 257)


def element_ids(e):
    c, k = divmod(e, 6)
    nodes = M.cell(c)
    return dofs(nodes[j] for j in TETS[k])


def dipole(e, force):
    # The final oriented edge of a Freudenthal tetrahedron is axis aligned.
    t = TETS[e % 6]
    axis = 3 - (t[3] - t[2]).bit_length()
    ids = element_ids(e)
    pair = (ids[6 + axis], ids[9 + axis])
    return {i: Q(f, 4096) for i, f in zip(pair, (-force, force), strict=True) if i >= 0}


def patch(e, name):
    if name == "tet":
        return [e]
    cell = e // 6
    if name == "cube":
        return list(range(6 * cell, 6 * cell + 6))
    stride = M.nz * M.ny
    return [6 * i + k for i in range(cell % stride, M.nc, stride) for k in range(6)]


def material(kind, j):
    return Q(0 if kind == "add" and j in GAPS else 1)


def full(base, item=None, *, gapped=False):
    # Unchanged beam tensor assembly may be reused. All edited systems
    # are freshly factored, including for repeated designs.
    kind, e, num, force = item or ("add" if gapped else "remove", -1, 0, 0)
    f = QM(M.n, 1)
    for i, val in M.loads().items():
        f[i, 0] = val
    if item:
        for i, val in dipole(e, force).items():
            f[i, 0] += val
    K = QM(base.K)
    active = []
    for j, (ids, G, _, Ke) in enumerate(base.elements):
        mu = Q(num, 256) if j == e else material(kind, j)
        if mu != 1:
            exact_assemble(K, Ke, ids, mu - 1)
        if mu:
            active.append((ids, G, mu))
    u = K.solve(f, algorithm="dixon")
    if K * u != f:
        raise ArithmeticError("invalid rational residual")
    v = u.entries()
    old_work = (f.transpose() * u)[0, 0]
    moment = sum(
        tensor_moment(G, mu, [v[i] if i >= 0 else Q(0) for i in ids])
        for ids, G, mu in active
    )
    return (
        (old_work, *(v[i] for i in PROBES), moment + EPS**4)
        if item
        else (v, old_work, moment)
    )


def contribution(el, ids, values, mu):
    local = QM(12, 1, [values[i] if i >= 0 else Q(0) for i in ids])
    return mu**4 * vm2((el.stress * local).entries()) ** 2


def predict(anchor, item, name):
    v, work, total = anchor
    kind, e, num, force = item
    change = dipole(e, force)
    ids = {j: element_ids(j) for j in patch(e, name)}
    ix = sorted(set(PROBES).union(i for dof in ids.values() for i in dof if i >= 0))
    local = {i: j for j, i in enumerate(ix)}
    n = len(ix)
    P, L = QM(n, n), QM(n, n)
    unchanged = total
    cells = []
    for j, dof in ids.items():
        loc = [local.get(i, -1) for i in dof]
        el = UNIT[j % 6]
        old = material(kind, j)
        now = Q(num, 256) if j == e else old
        if old:
            unchanged -= contribution(el, dof, v, old)
            exact_assemble(P, el.K, loc, old)
        if now:
            cells.append((el, loc, now))
            exact_assemble(L, el.K, loc, now)
    forces = M.loads()
    outside = bool(set(forces).difference(ix))
    rows = [[int(p == i) for i in ix] for p in PROBES]
    out = envelope(
        P,
        L,
        [v[i] for i in ix],
        [forces.get(i, 0) for i in ix],
        work,
        [change.get(i, 0) for i in ix],
        rows,
        outside=outside,
    )
    intervals = [out.compliance.interval(), *(p.interval() for p in out.points)]
    if out.local_midpoint is None:
        stress = (EPS, None)
    else:
        here = sum(
            (contribution(el, loc, out.local_midpoint, mu) for el, loc, mu in cells),
            Q(0),
        )
        stress = out.stress(unchanged, here, 18 * max(Q(1), Q(num, 256)))
    return out, [*intervals, stress], outside, n + int(outside)


def measure(fn, *args, **kwargs):
    cpu, wall = process_time_ns(), perf_counter_ns()
    out = fn(*args, **kwargs)
    return out, [process_time_ns() - cpu, perf_counter_ns() - wall]


def archive(path, count):
    base, setup = measure(ExactFull, M)
    intact, a = measure(full, base)
    gapped, b = measure(full, base, gapped=True)
    raw_misses = []
    with gzip.open(path, "wt", compresslevel=6) as f:
        for i, item in enumerate(stream(count)):
            results = {}
            anchor = gapped if item[0] == "add" else intact
            truth, t = measure(full, base, item)
            row = dict(
                i=i, edit=item, truth=list(map(str, truth)), ref_ns=t, patches=results
            )
            for name in PATCHES:
                (out, bounds, outside, size), time = measure(
                    predict, anchor, item, name
                )
                for j, span in enumerate((out.compliance, *out.points)):
                    if not span.contains(truth[j]):
                        raw_misses.append([i, name, NAMES[j]])
                results[name] = dict(
                    outside=outside,
                    size=size,
                    bounds=[
                        [str(y) if y is not None else None for y in x] for x in bounds
                    ],
                    ns=time,
                )
            f.write(json.dumps(row, separators=(",", ":")) + "\n")
            if (i + 1) % 128 == 0:
                print(i + 1, "/", count, flush=True)
    return dict(
        reference_setup_ns=setup, old_input_ns=[a, b], algebraic_misses=raw_misses
    )


def stats(values):
    if not values:
        return {}
    values = sorted(values)
    return dict(
        n=len(values),
        median=median(values),
        p95=values[(95 * len(values) - 1) // 100],
        max=values[-1],
    )


def summarize(path, count):
    misses = []
    counts = Counter()
    widths = {}
    dims = {}
    timing = {k: [0, 0] for k in (*PATCHES, "full")}
    distinct = set()
    with gzip.open(path, "rt") as f:
        for i, (line, item) in enumerate(zip(f, stream(count), strict=True)):
            row = json.loads(line)
            if row["i"] != i or list(item) != row["edit"]:
                raise ValueError("stream order")
            distinct.add(item)
            y = list(map(Q, row["truth"]))
            for k in range(2):
                timing["full"][k] += row["ref_ns"][k]
            for name in PATCHES:
                record = row["patches"][name]
                dims.setdefault(name, set()).add(record["size"])
                for k in range(2):
                    timing[name][k] += record["ns"][k]
                counts[(name, record["outside"])] += 1
                for j, (low, high) in enumerate(record["bounds"]):
                    p = 4 if j == 3 else 1
                    lo = Q(low) if low is not None else None
                    hi = Q(high) if high is not None else None
                    if (lo is not None and (lo**p > y[j] or (j == 3 and lo < 0))) or (
                        hi is not None and (hi**p < y[j] or (j == 3 and hi < 0))
                    ):
                        misses.append([i, name, NAMES[j]])
                    for kind in ("all", item[0]):
                        v = widths.setdefault((kind, name, NAMES[j]), [[], [], 0, 0])
                        if lo is None:
                            v[2] += 1
                        if hi is None:
                            v[3] += 1
                        if lo is not None and hi is not None:
                            v[0].append(float(hi - lo))
                            if y[j]:
                                v[1].append(
                                    float(hi - lo) / abs(float(y[j])) ** (1 / p)
                                )
    return dict(
        cases=count,
        distinct=len(distinct),
        sha256=sha256(path.read_bytes()).hexdigest(),
        seed=SEED,
        misses=misses,
        op_counts=dict(Counter(x[0] for x in stream(count))),
        dimensions={name: sorted(vals) for name, vals in dims.items()},
        outside_true={name: counts[name, True] for name in PATCHES},
        query_ns=timing,
        stats={
            kind: {
                name: {
                    key: dict(
                        absolute=stats(a),
                        relative=stats(b),
                        minus_inf=neg,
                        plus_inf=pos,
                    )
                    for (k, n, key), (a, b, neg, pos) in widths.items()
                    if k == kind and n == name
                }
                for name in PATCHES
            }
            for kind in ("all", *KINDS)
        },
    )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--folder", type=Path, default=Path("results"))
    ap.add_argument("--count", type=int, default=COUNT)
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()
    args.folder.mkdir(exist_ok=True, parents=True)
    path = args.folder / "envelope.jsonl.gz"
    report = args.folder / "envelope.json"
    if args.check:
        d = json.loads(report.read_text())
        if any(d[k] != v for k, v in summarize(path, d["cases"]).items()):
            raise ValueError("summary discrepancy")
    else:
        d = archive(path, args.count)
        d.update(summarize(path, args.count))
        report.write_text(json.dumps(d, indent=2) + "\n")
    print(
        d["cases"],
        d["op_counts"],
        d["query_ns"],
        d["misses"][:10],
        d["algebraic_misses"][:10],
    )
    if d["misses"] or d["algebraic_misses"]:
        raise ArithmeticError("containment failure")


if __name__ == "__main__":
    main()
