"""Validated static condensation and global fourth moments using FLINT/Arb.

All input geometry, loads and materials enter as rationals. No binary64
approximation is used to construct a certificate. The user may request binary64
endpoints for display. See report.md for assumptions and trust boundaries.
"""

from __future__ import annotations

from dataclasses import dataclass

from flint import arb as Ball
from flint import arb_mat as Mat

from .binary import Uncertified, rational
from .binary import directed as _directed
from .model import (
    CAP_FORCE,
    EPS,
    QM,
    TETS,
    UNIT,
    Design,
    Mesh,
    dofs,
    scatter_add,
    select,
    vm2,
)
from .precision import workprec


def solve(K, loads):
    """A successful Arb solve certifies nonsingularity and encloses the solution."""
    try:
        u = K.solve(loads, algorithm="precond")
    except ZeroDivisionError as error:
        raise Uncertified("singular system or insufficient precision") from error
    if not all(x.is_finite() for x in u.entries()):
        raise Uncertified("non-finite solve")
    return u


def fourth_root(m):
    if not m.is_finite() or m < 0:
        raise Uncertified("invalid moment")
    # Only for a quantity known mathematically to be nonnegative.
    return m.nonnegative_part().sqrt().sqrt()


@dataclass(frozen=True, slots=True)
class Bounds:
    """Closed boxes with exact rational endpoints, dyadic for Arb results."""

    lo: tuple
    hi: tuple

    def __post_init__(self):
        # Also accept caller-constructed boxes. Freeze iterables and convert
        # every scalar before comparison, subtraction or objective screening.
        object.__setattr__(self, "lo", tuple(map(rational, self.lo)))
        object.__setattr__(self, "hi", tuple(map(rational, self.hi)))
        if len(self.lo) < 2 or len(self.hi) != len(self.lo):
            raise Uncertified("missing output")
        if any(not left <= h for left, h in zip(self.lo, self.hi)):
            raise Uncertified("empty interval")

    @classmethod
    def from_limits(cls, lows, highs):
        if not all(v.is_finite() for v in (*lows, *highs)):
            raise Uncertified("non-finite output")
        return cls(
            tuple(v.lower().fmpq() for v in lows),
            tuple(v.upper().fmpq() for v in highs),
        )

    @classmethod
    def from_balls(cls, values):
        return cls.from_limits(values, values)

    def binary64(self):
        """Compliance first, stress last. Rounding is outward."""
        return (
            tuple(_directed(v, False) for v in self.lo),
            tuple(_directed(v, True) for v in self.hi),
        )

    def discard(self, best, *, stress_limit=None):
        """Minimize compliance, allowing ties to be discarded.

        'best' must enclose a feasible design. A candidate discarded for
        infeasibility need not satisfy the objective test.
        """
        if stress_limit is not None:
            try:
                stress_limit = rational(stress_limit)
            except (TypeError, OverflowError) as error:
                raise ValueError(
                    "stress limit must be a finite exact number"
                ) from error
            if not best.hi[-1] <= stress_limit:
                raise ValueError("incumbent not certified feasible")
            if self.lo[-1] > stress_limit:
                return True
        return self.lo[0] >= best.hi[0]


def merge(a, b):
    return Mat([x + y for x, y in zip(a.tolist(), b.tolist(), strict=True)])


@dataclass(slots=True)
class Slab:
    """Stiffness at the two end sections of a uniform sequence of cells."""

    left: Mat
    cross: Mat
    right: Mat
    length: int
    head: Slab | None = None
    tail: Slab | None = None
    P: Mat | None = None
    Qr: Mat | None = None

    def interior(self, left_u, right_u):
        if self.length == 1:
            return []
        mid = self.P * left_u + self.Qr * right_u
        return (
            self.head.interior(left_u, mid) + [mid] + self.tail.interior(mid, right_u)
        )


def unit_slab(mesh):
    """Clamp is imposed only after constructing the generic two-sided slab."""
    m = mesh.block
    stiff = QM(2 * m, 2 * m)
    for j in range(mesh.ny * mesh.nz):
        ids = mesh.cell(j)
        for t, el in zip(TETS, UNIT):
            ix = dofs([ids[i] + m // 3 for i in t])
            scatter_add(stiff, el.K, ix)
    left, r = range(m), range(m, 2 * m)
    return Slab(
        Mat(select(stiff, left, left)),
        Mat(select(stiff, left, r)),
        Mat(select(stiff, r, r)),
        1,
    )


def join(left, right):
    m = left.left.ncols()
    X = solve(left.right + right.left, -merge(left.cross.transpose(), right.cross))
    P = select(X, range(m), range(m))
    Qr = select(X, range(m), range(m, 2 * m))
    return Slab(
        left.left + left.cross * P,
        left.cross * Qr,
        right.right + right.cross.transpose() * Qr,
        left.length + right.length,
        left,
        right,
        P,
        Qr,
    )


def beam(mesh):
    """Balanced elimination avoids repeatedly wrapping the same interval data."""
    slabs = {1: unit_slab(mesh)}

    def build(n):
        if n not in slabs:
            slabs[n] = join(build(n // 2), build(n - n // 2))
        return slabs[n]

    return build(mesh.nx)


def _base_rhs(mesh, cols):
    F = Mat(mesh.block, cols)
    for i, v in mesh.loads().items():
        F[i % mesh.block, 0] = Ball(v)
    return F


def tip_response(mesh, slab):
    """C, b, S and affine displacement responses at every exterior DOF.

    Coordinate zero of the augmented vector is the constant 1. All interior
    slices have zero loads in this example.
    """
    m = mesh.block
    tr = [i % m for i in dofs(mesh.trace)]
    rest = [i for i in range(m) if i not in tr]
    F = _base_rhs(mesh, 1)
    A = select(slab.right, rest, rest)
    B = select(slab.right, rest, tr)
    D = select(slab.right, tr, tr)
    f = select(F, rest, [0])
    g = select(F, tr, [0])
    X = solve(A, merge(f, -B))
    c = select(X, range(len(rest)), [0])
    H = select(X, range(len(rest)), range(1, 1 + len(tr)))
    S = D + B.transpose() * H
    b = g - B.transpose() * c
    c0 = (f.transpose() * c)[0, 0]
    n = len(tr) + 1
    rows = dict(zip(rest, X.tolist()))
    for j, index in enumerate(tr):
        rows[index] = [int(k == j + 1) for k in range(n)]
    tip = Mat([rows[i] for i in range(m)])
    clamp = Mat(m, n)
    responses = [clamp] + slab.interior(clamp, tip) + [tip]
    return S, b, c0, responses


# For a stress column s, s^T VM s is the squared von Mises stress.
VM = (
    QM(
        [
            [2, -1, -1, 0, 0, 0],
            [-1, 2, -1, 0, 0, 0],
            [-1, -1, 2, 0, 0, 0],
            [0, 0, 0, 6, 0, 0],
            [0, 0, 0, 0, 6, 0],
            [0, 0, 0, 0, 0, 6],
        ]
    )
    / 2
)


def upper_pairs(n):
    return tuple((i, j) for i in range(n) for j in range(i, n))


def gram_matrix(mesh, response):
    """Contract all fixed elements offline. Includes the prescribed x=0 zeros."""
    maps = [Mat(el.stress) for el in UNIT]
    vm = Mat(VM)
    width = response[0].ncols()
    pairs = upper_pairs(width)
    rows = [r for sl in response for r in sl.tolist()]
    Qmat = Mat(mesh.nc * 6, len(pairs))
    for cell in range(mesh.nc):
        nodes = mesh.cell(cell)
        for k, t in enumerate(TETS):
            U = Mat([rows[i + mesh.block] for j in t for i in dofs([nodes[j]])])
            M = maps[k] * U
            Z = M.transpose() * (vm * M)
            for col, (i, j) in enumerate(pairs):
                Qmat[6 * cell + k, col] = Z[i, j] if i == j else Z[i, j] + Z[j, i]
    return Qmat.transpose() * Qmat


@dataclass(slots=True)
class Cache:
    """All stored arrays are independent of the number of exterior elements."""

    S: Mat
    b: Mat
    c0: Ball
    points: Mat
    G: Mat
    bits: int

    @classmethod
    def prepare(cls, mesh: Mesh, bits=160):
        with workprec(bits):
            S, b, c0, response = tip_response(mesh, beam(mesh))
            points = Mat(
                [
                    response[d // mesh.block + 1].tolist()[d % mesh.block]
                    for d in mesh.observations
                ]
            )
            G = gram_matrix(mesh, response)
            return cls(S, b, c0, points, G, bits)

    def _local(self, design: Design):
        """Local solve at the precision selected by the caller."""
        k = self.S.nrows()
        n = k + design.private
        K = Mat(n, n)
        f = Mat(n, 1)
        for i in range(k):
            f[i, 0] = self.b[i, 0]
            for j in range(k):
                K[i, j] = self.S[i, j]
        for i, v in enumerate(CAP_FORCE):
            f[k + i, 0] = Ball(v)
        local = design.elements()
        for ids, el in local:
            scatter_add(K, Mat(el.K), ids)
        x = solve(K, f)
        return x, f, local

    def evaluate(self, design: Design) -> Bounds:
        """Assemble only the currently active cap, solve, and evaluate all outputs."""
        with workprec(self.bits):
            k = self.S.nrows()
            x, f, local = self._local(design)
            compliance = self.c0 + (f.transpose() * x)[0, 0]
            u = x.entries()
            z = [Ball(1), *u[:k]]
            points = (self.points * Mat(len(z), 1, z)).entries()
            v = Mat(
                len(z) * (len(z) + 1) // 2,
                1,
                [z[i] * z[j] for i, j in upper_pairs(len(z))],
            )
            moment = Ball(EPS**4) + (v.transpose() * (self.G * v))[0, 0]
            for ids, el in local:
                stress = Mat(el.stress) * Mat(12, 1, [u[i] for i in ids])
                q = vm2(stress.entries())
                moment += q * q
            return Bounds.from_balls([compliance, *points, fourth_root(moment)])
