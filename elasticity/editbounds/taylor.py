"""A stress-sensitive reversible ledger for dispersed tetrahedron deletions.

One additional intact adjoint bounds the first variation at a moving broken
midpoint. An explicit quartic remainder controls the nonlinear part. Every
query intersects the result with the original midpoint estimate. See
taylor.md for the hypotheses, algebra and tests.
"""

from __future__ import annotations

from dataclasses import dataclass
from operator import index

from flint import arb as Ball
from flint import arb_mat as Mat

from .binary import Uncertified, rational
from .model import QM, TETS, UNIT, Mesh, Q, dofs, scatter_add, select
from .patch import Ledger, PatchAnchor, dyadic_limits
from .precision import workprec
from .verified import Bounds, fourth_root

_CUBE = tuple(range(24))
_ROWS = tuple(dofs(t) for t in TETS)


def _forms():
    """Exact VM^2 and tetrahedral stiffness on cube coordinates."""
    w = QM(6, 6)
    for i in range(3):
        w[i + 3, i + 3] = 3
        for j in range(3):
            w[i, j] = Q(1) if i == j else Q(-1, 2)
    forms, cells = [], []
    for unit, ids in zip(UNIT, _ROWS, strict=True):
        a, d = QM(24, 24), QM(24, 24)
        scatter_add(a, unit.stress.transpose() * w * unit.stress, ids)
        scatter_add(d, unit.K, ids)
        forms.append(a)
        cells.append(d)
    return forms, cells


def _corrections():
    """For five survivors P, verify a common inverse on all gradient forces."""
    forms, cells = _forms()
    result = []
    for k, d in enumerate(cells):
        p = sum((c for j, c in enumerate(cells) if j != k), QM(24, 24))
        echelon, rank = p.rref()
        cols = [next(j for j in _CUBE if echelon[i, j] != 0) for i in range(rank)]
        b = QM(24, 24)
        scatter_add(b, select(p, cols, cols).inv(), cols)
        pb = p * b
        if (
            rank != 18
            or b.transpose() != b
            or b * pb != b
            or pb * d != d
            or any(pb * a != a for a in forms)
        ):
            raise Uncertified("local gradient correction failed")
        result.append((Mat(d), Mat(b), Mat(2 * p + d)))
    return [Mat(a) for a in forms], result


def _dot(x, y):
    return (x.transpose() * y)[0, 0]


@dataclass(slots=True)
class _TaylorAnchor:
    original: PatchAnchor
    y: list
    q0: Q
    forms: list
    corrections: list

    @property
    def mesh(self):
        return self.original.mesh

    @property
    def bits(self):
        return self.original.bits

    @property
    def base(self):
        return self.original.base

    def term(self, cell, k):
        # Keep the original nine endpoint pairs bit for bit. The additional
        # three quantities are local and cancel the same way on restoration.
        cell, k = index(cell), index(k)
        baseline = self.original.term(cell, k)
        ids = tuple(i + self.mesh.block for i in dofs(self.mesh.cell(cell)))
        v = Mat(24, 1, [self.original.U[i][0] for i in ids])
        y = Mat(24, 1, [self.y[i] for i in ids])
        z = self.original.Z[k] * select(v, _ROWS[k], [0])
        mid = v + z * Q(1, 2)
        old, new = Mat(24, 1), Mat(24, 1)
        upper = self.q0
        for j, a in enumerate(self.forms):
            av = a * v
            old += av * _dot(v, av)
            if j != k:
                am = a * mid
                q = _dot(mid, am)
                new += am * q
                if not q.is_finite():
                    raise Uncertified("midpoint stress not finite")
                upper = max(upper, q.upper().fmpq())
        d, b, twice = self.corrections[k]
        h = d * y + new - old
        center = _dot(z, twice * y - old) / 2
        energy = _dot(h, b * h)
        return baseline + dyadic_limits([center, energy, Ball(upper - self.q0)])


class TaylorLedger(Ledger):
    """Local stress refinement under the same edit model as patch.Ledger.

    Use TaylorLedger.prepare(mesh) on an intact structured unit beam. Set
    each missing tetrahedron with set_cell(cube, index) or restore it with
    set_cell(cube, None). All input scalar indices are converted by Ledger.
    """

    def __init__(self, anchor: _TaylorAnchor, diagnostics):
        super().__init__(anchor)
        self.total += ((Q(0), Q(0)),) * 3
        self.diagnostics = dict(diagnostics)

    @classmethod
    def prepare(cls, mesh: Mesh, bits=160):
        from .gradient import prepare
        from .quick import quick_anchor

        bits = index(bits)
        original = quick_anchor(mesh, bits)
        with workprec(bits):
            y, diagnostics = prepare(original)
            forms, corrections = _corrections()
            q0 = rational(diagnostics["vm2_max_upper"])
            if q0 < 0 or len(y) != len(original.U):
                raise Uncertified("invalid stress adjoint data")
            anchor = _TaylorAnchor(original, y, q0, forms, corrections)
            return cls(anchor, diagnostics)

    def _enclose(self, total):
        baseline = super()._enclose(total)
        if all(lo == hi == 0 for lo, hi in total):
            return baseline
        # The componentwise reading bounds are identical to the basic ledger.
        # Only the rooted global stress receives an extra certificate.
        h, j = total[3][1], total[10][1]
        excess = total[11][1]
        if min(h, j, excess) < 0:
            raise Uncertified("invalid local gradient bounds")
        variation_radius = Ball(h * j).sqrt() / 2
        lower = Ball(total[9][0]) - variation_radius
        upper = Ball(total[9][1]) + variation_radius
        base = self.anchor.base[3]
        moment_lo = base - Ball(total[6][1])
        moment_hi = base - Ball(total[6][0])

        # qmax bounds every midpoint VM^2, R bounds the Euclidean norm of
        # all errors in the VM representation of the surviving samples.
        qmax = Ball(self.anchor.q0 + excess)
        r2 = Ball(18 * h) / 4
        remainder = r2 * (6 * qmax + 4 * (qmax * r2).sqrt() + r2)
        # A signed lower estimate can cross zero even for a positive moment.
        # Taking two Arb square roots of such a clipped ball at low precision
        # can reintroduce a negative lower endpoint after the first rounding.
        floor = moment_lo + 4 * lower
        lo = fourth_root(floor) if floor > 0 else Ball(0)
        hi = fourth_root(moment_hi + 4 * upper + remainder)
        if not lo.is_finite() or not hi.is_finite():
            raise Uncertified("non-finite moment bound")
        left = max(baseline.lo[3], lo.lower().fmpq())
        right = min(baseline.hi[3], hi.upper().fmpq())
        # A norm lies above its supporting tangent. Evaluate its slope at
        # the same broken midpoint, allowing for either sign of the variation.
        if moment_lo > 0:
            a, b = fourth_root(moment_lo), fourth_root(moment_hi)
            tangent = a + (lower / b**3 if lower > 0 else lower / a**3)
            if tangent.is_finite():
                left = max(left, tangent.lower().fmpq())
        return Bounds((*baseline.lo[:3], left), (*baseline.hi[:3], right))
