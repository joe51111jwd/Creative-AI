"""Local Neumann bounds for dispersed removals, with exact reversible bookkeeping.

The anchor is an intact beam. Each active edit deletes at most one of the six
tetrahedra from a cube. Adding it back erases the edit. Different cubes can
share vertices. No inverse entries or stress-response Gram matrices are used.
"""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
from operator import index
from random import Random

from flint import arb as Ball
from flint import arb_mat as Mat

from .model import EPS, QM, TETS, UNIT, Mesh, Q, dofs, scatter_add, select, vm2
from .precision import workprec
from .verified import Bounds, Uncertified, _base_rhs, beam, fourth_root, solve


def compatible_factor(L, D):
    """Find Z with L Z = D for PSD L. Exact verification, including skipped rows."""
    echelon, rank = L.rref()
    pivots = [
        next(j for j in range(L.ncols()) if echelon[i, j] != 0) for i in range(rank)
    ]
    Z = QM(L.ncols(), D.ncols())
    if rank:
        rows = select(L, pivots, pivots).solve(select(D, pivots, range(D.ncols())))
        for i, p in enumerate(pivots):
            for j in range(D.ncols()):
                Z[p, j] = rows[i, j]
    if L * Z != D:
        raise Uncertified("local load is incompatible with a null mode")
    return Z, rank


@lru_cache(maxsize=6)
def template(k):
    """Each of the six material removals has a position-independent certificate."""
    P, D = QM(24, 24), QM(24, 24)
    for i, tet in enumerate(TETS):
        scatter_add(D if i == k else P, UNIT[i].K, dofs(tet))
    Z, rank = compatible_factor(P, D)
    ids = dofs(TETS[k])
    H = Z.transpose() * D
    if H != H.transpose() or rank != 18:
        raise Uncertified("invalid Neumann certificate")
    # D (and hence H) has support on exactly the edited tetrahedron.
    if any(
        H[i, j] for i in range(24) for j in range(24) if i not in ids or j not in ids
    ):
        raise Uncertified("unexpected support of the energy correction")
    # All 24 in-patch trial displacements and the 12 values driving Z
    # determine the midpoint stress on the five surviving elements.
    columns = select(Z, range(24), ids)
    if any(Z[i, j] for j in range(24) if j not in ids for i in range(24)):
        raise Uncertified("unexpected support of the local solve")
    return select(H, ids, ids), columns, rank


def fields(mesh):
    """One primal and two adjoint solutions on the anchor (global work)."""
    s = beam(mesh)
    m = mesh.block
    # Loads in order: primal, end z observation, middle y observation.
    F = _base_rhs(mesh, 3)
    F[mesh.observations[0] % m, 1] = 1
    Fmid = Mat(m, 3)
    Fmid[mesh.observations[1] % m, 2] = 1
    W = solve(s.head.right + s.tail.left, Fmid)
    end = solve(s.right, F - s.tail.cross.transpose() * W)
    mid = W + s.Qr * end
    clamp = Mat(m, 3)
    slices = (
        [clamp]
        + s.head.interior(clamp, mid)
        + [mid]
        + s.tail.interior(mid, end)
        + [end]
    )
    return [row for sl in slices for row in sl.tolist()]


def dyadic_limits(values):
    if not all(x.is_finite() for x in values):
        raise Uncertified("non-finite field")
    return tuple((x.lower().fmpq(), x.upper().fmpq()) for x in values)


@dataclass(slots=True)
class PatchAnchor:
    mesh: Mesh
    U: list
    base: tuple
    K: list
    H: list
    Z: list
    stress: list
    bits: int

    @classmethod
    def prepare(cls, mesh: Mesh, bits=160):
        with workprec(bits):
            U = fields(mesh)
            return cls._from_fields(mesh, U, bits)

    @classmethod
    def _from_fields(cls, mesh, U, bits):
        """U must enclose the anchor primal and both exact adjoints."""
        compliance = sum(
            Ball(v) * U[mesh.block + i][0] for i, v in mesh.loads().items()
        )
        points = [U[mesh.block + i][0] for i in mesh.observations]
        stress = [Mat(e.stress) for e in UNIT]
        moment = Ball(EPS**4)
        for j in range(mesh.nc):
            nodes = mesh.cell(j)
            for k, tet in enumerate(TETS):
                vals = [U[mesh.block + i][0] for i in dofs([nodes[a] for a in tet])]
                q = vm2((stress[k] * Mat(12, 1, vals)).entries())
                moment += q * q
        return cls(
            mesh,
            U,
            (compliance, *points, moment),
            [Mat(e.K) for e in UNIT],
            [Mat(template(k)[0]) for k in range(6)],
            [Mat(template(k)[1]) for k in range(6)],
            stress,
            bits,
        )

    def term(self, cell, k):
        """Nine scalars for a deletion, using fields restricted to this cube."""
        cell, k = index(cell), index(k)
        if not 0 <= k < 6:
            raise IndexError(k)
        nodes = self.mesh.cell(cell)
        ids = dofs([nodes[i] for i in TETS[k]])
        X = Mat([self.U[self.mesh.block + i] for i in ids])
        work = X.transpose() * (self.K[k] * X)
        err = X.transpose() * (self.H[k] * X)
        # Hypercircle midpoint: shift strains by half a balancing local field.
        # It need not be a globally continuous displacement.
        correction = (self.Z[k] * select(X, range(12), [0])).entries()
        u = [self.U[self.mesh.block + i][0] for i in dofs(nodes)]
        mid = [v + c / 2 for v, c in zip(u, correction)]
        delta = Ball(0)
        for j, t in enumerate(TETS):
            ix = dofs(t)
            q = vm2((self.stress[j] * Mat(12, 1, [u[d] for d in ix])).entries())
            delta += q * q
            if j != k:
                q = vm2((self.stress[j] * Mat(12, 1, [mid[d] for d in ix])).entries())
                delta -= q * q
        return dyadic_limits(
            [work[0, j] for j in range(3)]
            + [err[i, i] for i in range(3)]
            + [delta, err[0, 1], err[0, 2]]
        )


class Ledger:
    """Each cell has zero or one outstanding edit. Reversal cancels uncertainty.

    Stored dyadic lower sums and upper sums are updated separately and exactly.
    The online state size is proportional to the number of outstanding cells.
    """

    def __init__(self, anchor: PatchAnchor):
        self.anchor = anchor
        self.active = {}
        self.total = ((Q(0), Q(0)),) * 9

    def holes(self):
        return tuple(sorted(6 * j + k for j, (k, _) in self.active.items()))

    def set_cell(self, cell: int, missing: int | None) -> Bounds:
        """Set a single cube's current state. Pass None to restore the material."""
        cell = index(cell)
        missing = None if missing is None else index(missing)
        if not 0 <= cell < self.anchor.mesh.nc:
            raise IndexError(cell)
        with workprec(self.anchor.bits):
            old = self.active.get(cell)
            term = None if missing is None else self.anchor.term(cell, missing)
            total = self.total
            if old is not None:
                total = tuple(
                    (lo - a, hi - b) for (lo, hi), (a, b) in zip(total, old[1])
                )
            if term is not None:
                total = tuple((lo + a, hi + b) for (lo, hi), (a, b) in zip(total, term))
            out = self._enclose(total)
            if term is not None:
                self.active[cell] = (missing, term)
            else:
                self.active.pop(cell, None)
            self.total = total
            return out

    def bounds(self):
        with workprec(self.anchor.bits):
            return self._enclose(self.total)

    def _enclose(self, total):
        base = self.anchor.base
        lows = [base[j] + Ball(total[j][0]) for j in range(3)]
        highs = [base[j] + Ball(total[j][1]) for j in range(3)]
        # Use only certified upper endpoints of the three squared error estimates.
        e = [Ball(total[3 + j][1]) for j in range(3)]
        if any(x < 0 for x in e):
            raise Uncertified("negative squared error estimate")
        highs[0] += e[0]
        for j in (1, 2):
            radius = (e[0] * e[j]).sqrt() / 2
            lows[j] += Ball(total[6 + j][0]) / 2 - radius
            highs[j] += Ball(total[6 + j][1]) / 2 + radius
        radius = (18 * e[0]).sqrt() / 2  # max_e 3*mu_e/V_e = 18
        lows.append(
            (fourth_root(base[3] - Ball(total[6][1])) - radius).nonnegative_part()
        )
        highs.append(fourth_root(base[3] - Ball(total[6][0])) + radius)
        return Bounds.from_limits(lows, highs)


def dispersed_chain(mesh, count, seed, limit=16):
    """Random walk from the anchor and back, without repeating a cell until restored."""
    count, limit = index(count), index(limit)
    rng = Random(seed)
    cells = list(range(mesh.nc))
    if limit > len(cells):
        raise ValueError("limit exceeds cell count")
    live = []
    for i in range(count):
        if i % (2 * limit) < limit:
            j = rng.choice(cells)
            while j in live:
                j = rng.choice(cells)
            live.append(j)
            yield j, rng.randrange(6)
        else:
            yield live.pop(rng.randrange(len(live))), None
