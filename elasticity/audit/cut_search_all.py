"""Independent integer enclosures for every single-cut design.

Generate or replay the short trial summaries with python -m audit.cut_search_all.
Inputs consist solely of the intact lattice, load and support specification.
No files from the search or its control are read by this module.
"""

from __future__ import annotations

import argparse
import gzip
import json
from hashlib import sha256
from itertools import permutations
from pathlib import Path

import numpy as np
from scipy.linalg import cho_solve_banded, cholesky_banded
from scipy.sparse import csr_matrix
from threadpoolctl import threadpool_limits

from .large_edges import EPS4, HERE, MESHES, Grid, Q, column_constants, require, root4

N, COUNT = 6048, 9216
SHAPE = (32, 8, 6)
PATHS = tuple("".join(p) for p in permutations("xyz"))
STABILITY, VM = 348, 5
BITS, STRAIN, SQUARED = 48, 28, 27
D, FOURTH = 1 << BITS, 1 << (2 * SQUARED)
ALL = "cut_search_all.jsonl.gz"


def item(i):
    return {"design": None, "holes": [] if i == -1 else [i], "i": i}


def vertices(i):
    """Recover the four global lattice vertices from the public zero-based ID."""
    require(type(i) is int and 0 <= i < COUNT, "index")
    cell, k = divmod(i, 6)
    x, r = divmod(cell, 48)
    y, z = divmod(r, 6)
    loc = [x, y, z]
    points = [tuple(loc)]
    for c in PATHS[k]:
        loc["xyz".index(c)] += 1
        points.append(tuple(loc))
    return points


def expected(i):
    """Three coordinates per node, using one dummy index at the clamp."""
    indices = []
    points = vertices(i)
    for x, y, z in (points[1], points[0], *points[2:]):
        start = 3 * ((x - 1) * 63 + y * 7 + z)
        indices.extend(N if x == 0 else start + j for j in range(3))
    return indices


def layout(el):
    """Integer matrix 60 Ke and signed indices for stress differences and shears."""
    K = [[0] * 12 for _ in range(12)]
    require(60 % el.den == 0, "stiffness denominator")
    for i, row in enumerate(el.stiffness):
        for j, coefficient in row:
            K[i][j] = coefficient * (60 // el.den)
    require(max(sum(map(abs, row)) for row in K) <= 140, "local row bound")
    # Use (sigma_xx - sigma_yy)/2 and cyclic shifts, then physical shears.
    stress = [dict(r) for r in el.stress]
    comb = []
    for i in range(6):
        row = [
            Q(stress[i].get(j, 0) - stress[(i + 1) % 3].get(j, 0), 2 * el.eden)
            if i < 3
            else Q(stress[i].get(j, 0), el.eden)
            for j in range(12)
        ]
        indices = [j for sign in (1, -1) for j, v in enumerate(row) if v == sign]
        require(row.count(1) == row.count(-1) == 2 and row.count(0) == 8, "stress row")
        comb.append(indices)
    return K, comb


def indexed(rows):
    data, idx, ptr = [], [], [0]
    for r in rows:
        require(sum(map(abs, r.values())) <= 2160, "global row bound")
        data.extend(r.values())
        idx.extend(r)
        ptr.append(len(idx))
    return csr_matrix((data, idx, ptr), shape=(N, N), dtype=np.int64)


def geometry():
    require(MESHES[N] == SHAPE and column_constants()[N, True][0] == STABILITY, "grid")
    grid = Grid(N)
    base = grid.build(item(-1))
    require(len(base.cells) == COUNT and base.scale == 60, "intact size")
    rows, f, obs = base.canonical_system()
    require(f == {6045: 12, 6046: 6, 6047: -15} and obs == (5861, 3004), "load or reading")
    A = indexed(rows)
    rhs = np.zeros(N, dtype=np.int64)
    for i, v in f.items():
        rhs[i] = v
    templates = [cell[1] for cell in base.cells[:6]]
    local, comb = zip(*(layout(el) for el in templates), strict=True)
    ids = []
    for i, (native_ids, element) in enumerate(base.cells):
        ix = [base.inverse[j] if j >= 0 else N for j in native_ids]
        require(element == templates[i % 6] and ix == expected(i), "tetrahedron indexing")
        ids.append(ix)
    ids = np.asarray(ids, dtype=np.int32)
    signs = np.asarray(comb, dtype=np.int32)[np.arange(COUNT) % 6]
    pairs = ids[np.arange(COUNT)[:, None, None], signs]
    return grid, A, rhs, ids, np.asarray(local, dtype=np.int64), pairs


def moment_interval(x, pairs, cuts):
    """Simultaneous lower and upper bounds for all unregularized trial moments."""
    batch = len(cuts)
    q = np.zeros((COUNT, batch), dtype=np.int64)
    upper = np.zeros_like(q)
    for j in range(6):
        a, b, c, d = pairs[:, j, :].T
        # The largest possible sum of absolute terms is 4 * (14 * D).
        s = np.abs(x[a] + x[b] - x[c] - x[d]) >> (BITS - STRAIN)
        require(s.max() < 1 << 29, "strain envelope")
        weight = 2 if j < 3 else 3
        q += weight * s**2
        upper += weight * (s + 1) ** 2
    # Up to 15 * 2**58 plus an outward rounding unit fits in signed 64 bits.
    shift = 2 * STRAIN - SQUARED
    q >>= shift
    upper = (upper + ((1 << shift) - 1)) >> shift
    upper[cuts, np.arange(batch)] = q[cuts, np.arange(batch)] = 0
    require(upper.max() < 1 << SQUARED, "squared stress envelope")

    def fourth(a):
        # Blocks of 256 squares, each below 2**54. Finish in Python integers.
        blocks = (a**2).reshape(-1, 256, batch).sum(axis=1)
        return [sum(row) for row in blocks.T.tolist()]

    return fourth(q), fourth(upper)


class AllCuts:
    """One intact inverse proposes edited fields. Only integer checks certify them."""

    def __init__(self):
        self.grid, self.A, self.f, self.ids, self.local, self.pairs = geometry()

    def invert(self):
        A = self.A.tocoo()
        ok = A.row >= A.col
        gap = A.row[ok] - A.col[ok]
        band = np.zeros((int(gap.max()) + 1, N), order="F")
        band[gap, A.col[ok]] = A.data[ok]
        self.factor = cholesky_banded(band, lower=True, overwrite_ab=True)
        H = np.zeros((N + 1, N + 1), dtype=float, order="F")
        np.fill_diagonal(H[:N, :N], 1)
        for j in range(0, N, 128):
            slab = H[:N, j : min(N, j + 128)]
            slab[:] = self.solve(slab)
        self.inverse = H
        self.intact = self.solve(self.f)

    def solve(self, rhs):
        return cho_solve_banded((self.factor, True), rhs, check_finite=True)

    def residual(self, x, rows, ke):
        """R = 60 (K_i x - D f). All arithmetic is signed 64-bit within checked bounds."""
        require(
            x.dtype == np.int64
            and x.min() >= -(14 * D)
            and x.max() <= 14 * D
            and (x[N] == 0).all(),
            "integer field envelope",
        )
        # (2160 + 140) * (14 * D) + 15 * 2**48 < 2**63.
        r = self.A @ x[:N] - (self.f[:, None] * D)
        b, j = np.nonzero(rows != N)
        loc = x[rows, np.arange(len(rows))[:, None]]
        local = (ke @ loc[..., None])[..., 0]
        r[rows[b, j], b] -= local[b, j]
        return r

    def batch(self, cuts):
        rows = self.ids[cuts]
        ke = self.local[cuts % 6]
        count = len(cuts)
        block = self.inverse[rows[:, :, None], rows[:, None, :]]
        response = self.inverse.T[rows]
        op = np.eye(12) - block @ ke
        k = np.arange(count)[:, None]

        def update(u):
            # For A_i = A - P' B P, solve (I - P A^-1 P' B) t = P u.
            w = np.zeros((count, N + 1))
            w[:, :N] = u.T
            selected = np.linalg.solve(op, w[k, rows, None])
            dx = ((ke @ selected).transpose(0, 2, 1) @ response)[:, 0, :]
            return (w + dx).T

        def integers(u):
            require(np.isfinite(u).all() and np.abs(u).max() <= 14 * D, "proposal")
            return np.ascontiguousarray(np.rint(u), dtype=np.int64)

        x = integers(D * update(self.intact))
        # Two residual corrections target reproducible near-nearest integers.
        for _ in range(2):
            r = self.residual(x, rows, ke)
            x -= integers(update(self.solve(r.astype(float))))
        r = self.residual(x, rows, ke)
        require(np.abs(r).max() < (1 << 63) // N, "residual sum")
        rho = np.abs(r).sum(axis=0)
        low, high = moment_interval(x, self.pairs, cuts)
        for b, cut in enumerate(cuts):
            u = x[:N, b]
            row = {
                "i": int(cut),
                "sha256": sha256(u.astype("<i8").tobytes()).hexdigest(),
                "work60": int(self.f @ u),
                "tip": int(u[5861]),
                "mid": int(u[3004]),
                "rho60": int(rho[b]),
                "moment": [low[b], high[b]],
            }
            yield row, u


def enclose(row):
    """Recover an exact rational interval for each output from a trial summary."""
    a, b = row["moment"]
    require(
        all(type(t) is int for t in (a, b, row["rho60"], row["work60"], row["tip"], row["mid"]))
        and 0 <= a <= b
        and row["rho60"] >= 0
        and len(bytes.fromhex(row["sha256"])) == 32,
        "invalid integer summary",
    )
    rho = Q(row["rho60"], 60 * D)
    delta = STABILITY**2 * rho
    rad = STABILITY * VM * rho
    work = Q(row["work60"], 60 * D)
    tip, mid = Q(row["tip"], D), Q(row["mid"], D)
    lo = root4(EPS4 + Q(a, FOURTH), 128)[0]
    hi = root4(EPS4 + Q(b, FOURTH), 128)[1]
    return (
        (work - Q(11, 20) * delta, work + Q(11, 20) * delta),
        (tip - delta, tip + delta),
        (mid - delta, mid + delta),
        (lo - rad, hi + rad),
    )


def cross_check(grid, trial, u):
    """Read one displacement in native order and reassemble without fixed widths."""
    system = grid.build(item(trial["i"]))
    field = system.native(u.tolist())
    center, moment = system.outputs(field, D)
    require(
        sum(map(abs, system.residual(field, D))) == trial["rho60"]
        and [Q(trial["work60"], 60 * D), Q(trial["tip"], D), Q(trial["mid"], D)] == center
        and trial["moment"][0] <= (moment - EPS4) * FOURTH <= trial["moment"][1],
        "direct integer cross-check",
    )


def generate(batch=32):
    solver = AllCuts()
    solver.invert()
    result = []
    for start in range(0, COUNT, batch):
        cuts = np.arange(start, min(COUNT, start + batch))
        for k, (row, u) in zip(cuts, solver.batch(cuts), strict=True):
            i = row["i"]
            require(i == k, "batch index")
            enclose(row)
            if i % 512 == 0 or i == COUNT - 1:
                cross_check(solver.grid, row, u)
                print("checked", i + 1, "cuts", flush=True)
            result.append(row)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path, default=HERE)
    parser.add_argument("--batch", type=int, choices=(8, 16, 32, 64), default=32)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--generate", action="store_true", help="write new summaries")
    mode.add_argument(
        "--check", action="store_true", help="recompute all summaries and digests (default)"
    )
    args = parser.parse_args()
    file = args.folder / ALL
    if args.generate:
        require(not file.exists(), "output already exists")
    with threadpool_limits(limits=1):
        records = generate(args.batch)
    if args.generate:
        args.folder.mkdir(parents=True, exist_ok=True)
        with gzip.open(file, "xt", compresslevel=6) as out:
            for row in records:
                out.write(json.dumps(row, separators=(",", ":")) + "\n")
    else:
        with gzip.open(file, "rt") as stream:
            require(
                records == [json.loads(line) for line in stream], "changed summaries or fields"
            )
    print("verified", len(records), "independent integer trials")


if __name__ == "__main__":
    main()
