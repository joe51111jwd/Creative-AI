"""Exact local condensation including mechanisms and floating bodies.

This is a reference method for rational P1 data. It trades the speed of
Arb for exact rank tests. With incompatible loads it returns a kernel
witness by raising NoEquilibrium. Under compatible loads it reports every
unique output, returning None for an unbounded linear measurement.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from math import isqrt
from operator import index as as_index

from .binary import Uncertified, rational
from .general import Region, Row, _active, _add, _elements, _node_dofs, _row
from .model import EPS, QM, Q, select, vm2
from .verified import VM, Bounds, upper_pairs


class NoEquilibrium(Uncertified):
    """The stated load does nonzero work on a free mode.

    The mode is for the indicated block. A trace mode extends by the implicit
    affine response's linear part. An interior mode extends by zeros.
    """

    def __init__(self, stage, dofs, mode, defect):
        self.stage = stage
        self.mode = dict(zip(dofs, mode, strict=True))
        self.defect = defect
        super().__init__(f"{stage} load incompatible with a kernel mode, work={defect}")


def _solutions(A, F, stage, dofs):
    """Solve a symmetric PSD system and form a full basis of its nullspace.

    All columns of F after the first are couplings. For the principal block
    of a PSD matrix, those columns are automatically compatible. Verify it.
    """
    n, k = A.nrows(), F.ncols()
    if A.ncols() != n or F.nrows() != n or n != len(dofs) or A != A.transpose():
        raise ValueError("expected a symmetric square block and conforming loads")
    echelon, rank = A.rref()
    active = [next(j for j in range(n) if echelon[i, j]) for i in range(rank)]
    rest = sorted(set(range(n)).difference(active))
    X, Z = QM(n, k), QM(n, n - rank)
    for j, v in enumerate(rest):
        Z[v, j] = 1
    if rank:
        B = QM(
            rank,
            k + len(rest),
            [
                x
                for i in active
                for x in [*(F[i, j] for j in range(k)), *(-A[i, j] for j in rest)]
            ],
        )
        Y = select(A, active, active).solve(B)
        for r, i in enumerate(active):
            for j in range(k):
                X[i, j] = Y[r, j]
            for j in range(len(rest)):
                Z[i, j] = Y[r, k + j]
    if A * Z != QM(n, n - rank):
        raise ArithmeticError("kernel test failed")
    if A * X != F:
        pairing = Z.transpose() * F
        for j in range(n - rank):
            if pairing[j, 0]:
                raise NoEquilibrium(
                    stage, dofs, [Z[i, j] for i in range(n)], pairing[j, 0]
                )
        raise ArithmeticError("inconsistent response columns or assembly")
    return X, Z


def _gram(cells, response):
    k = response.ncols()
    pairs = upper_pairs(k)
    coeff = QM(len(cells), len(pairs))
    for i, (indices, el) in enumerate(cells):
        nodal = QM(
            12,
            k,
            [response[r, c] if r is not None else 0 for r in indices for c in range(k)],
        )
        T = el.stress * nodal
        H = T.transpose() * VM * T
        for j, (a, b) in enumerate(pairs):
            coeff[i, j] = H[a, b] if a == b else H[a, b] + H[b, a]
    return coeff.transpose() * coeff


def root_interval(moment, bits):
    """Exact endpoints on a 2^(-bits) grid using two integer square roots."""
    bits = as_index(bits)
    if bits < 0 or moment < 0:
        raise ValueError("nonnegative moment and number of bits required")
    m = rational(moment)
    a = isqrt(isqrt((int(m.p) << (4 * bits)) // int(m.q)))
    low = Q(a, 1 << bits)
    return low, low if low**4 == m else Q(a + 1, 1 << bits)


@dataclass(frozen=True)
class Result:
    compliance: Q
    points: tuple
    moment: Q
    nullity: int

    def box(self, *, bits=128, keep=None):
        """A box for the requested finite observables, in the requested order."""
        points = (
            self.points
            if keep is None
            else tuple(self.points[as_index(j)] for j in keep)
        )
        if None in points:
            raise Uncertified(
                "at least one measurement is unbounded on the solution set"
            )
        low, high = root_interval(self.moment, bits)
        base = (self.compliance, *points)
        return Bounds((*base, low), (*base, high))


@dataclass(frozen=True)
class RationalExterior:
    """Reusable exact data. The old and retained substructures can be singular."""

    nodes: frozenset
    trace: dict
    fixed: frozenset
    free: tuple
    S: QM
    b: QM
    c0: Q
    rows: tuple
    gram: QM
    eps: Q
    old_nullity: int

    @classmethod
    def prepare(
        cls,
        exterior: Region,
        interface_nodes: Sequence,
        observations: Sequence[Row] = (),
        *,
        eps=EPS,
    ):
        eps = rational(eps)
        if eps <= 0:
            raise ValueError("positive stress regularizer required")
        interface_nodes = tuple(interface_nodes)
        coords = _active(exterior)
        if (
            len(set(interface_nodes)) != len(interface_nodes)
            or not set(interface_nodes) <= coords.keys()
        ):
            raise ValueError("interface nodes must be distinct exterior nodes")
        trace = {v: coords[v] for v in interface_nodes}
        fixed = frozenset(d for d in exterior.fixed if d[0] in trace)
        free = tuple(d for d in _node_dofs(trace) if d not in fixed)
        rest = [
            d
            for d in _node_dofs(coords)
            if d[0] not in trace and d not in exterior.fixed
        ]
        m, k = len(rest), len(free)
        index = {d: i for i, d in enumerate([*rest, *free])}
        cells = list(_elements(exterior, coords, index))
        K = QM(m + k, m + k)
        for ids, el in cells:
            _add(K, el.K, ids)
        F = QM(m + k, 1, _row(exterior.loads, index, exterior.fixed))
        r, t = range(m), range(m, m + k)
        A, B, f = select(K, r, r), select(K, r, t), select(F, r, [0])
        rhs = QM(
            m, k + 1, [x for i in r for x in (f[i, 0], *(-B[i, j] for j in range(k)))]
        )
        ans, Z = _solutions(A, rhs, "exterior", rest)
        c = select(ans, r, [0])
        H = select(ans, r, range(1, k + 1))
        c0 = (f.transpose() * c)[0, 0]
        S = select(K, t, t) + B.transpose() * H
        b = select(F, t, [0]) - B.transpose() * c
        response = QM(
            m + k,
            k + 1,
            ans.entries() + [int(i + 1 == j) for i in range(k) for j in range(k + 1)],
        )
        rows = []
        for row in observations:
            op = QM(1, m + k, _row(row, index, exterior.fixed))
            if any((select(op, [0], r) * Z).entries()):
                rows.append(None)
            else:
                rows.append(tuple((op * response).entries()))
        return cls(
            frozenset(coords),
            trace,
            fixed,
            free,
            S,
            b,
            c0,
            tuple(rows),
            _gram(cells, response),
            eps,
            Z.ncols(),
        )

    def evaluate(self, patch: Region, local_observations: Sequence[Row] = ()):
        coords = _active(patch)
        for v, position in coords.items():
            if v not in self.nodes:
                continue
            if v not in self.trace or position != self.trace[v]:
                raise ValueError("moved or unprepared exterior node")
            if any((d in self.fixed) != (d in patch.fixed) for d in _node_dofs([v])):
                raise ValueError("inconsistent interface supports")
        private = [
            d
            for d in _node_dofs(coords)
            if d[0] not in self.trace and d not in patch.fixed
        ]
        dofs = (*self.free, *private)
        index = {d: i for i, d in enumerate(dofs)}
        k, n = len(self.free), len(index)
        K = QM(n, n)
        fixed = self.fixed.union(patch.fixed)
        F = QM(n, 1, _row(patch.loads, index, fixed))
        for i in range(k):
            F[i, 0] += self.b[i, 0]
            for j in range(k):
                K[i, j] = self.S[i, j]
        cells = list(_elements(patch, coords, index))
        for ids, el in cells:
            _add(K, el.K, ids)
        x, Z = _solutions(K, F, "condensed", dofs)
        compliance = self.c0 + (F.transpose() * x)[0, 0]

        def read(row):
            if row is None:
                return None
            op = QM(1, n, list(row[1:]) + [0] * (n - len(row) + 1))
            return None if any((op * Z).entries()) else row[0] + (op * x)[0, 0]

        p = [read(row) for row in self.rows]
        for row in local_observations:
            p.append(read((Q(0), *_row(row, index, fixed))))
        z = [Q(1), *x.entries()[:k]]
        w = [z[i] * z[j] for i, j in upper_pairs(k + 1)]
        weights = QM(len(w), 1, w)
        moment = self.eps**4 + (weights.transpose() * self.gram * weights)[0, 0]
        for ids, el in cells:
            nodal = QM(12, 1, [x[i, 0] if i is not None else 0 for i in ids])
            q = vm2((el.stress * nodal).entries())
            moment += q * q
        return Result(compliance, tuple(p), moment, self.old_nullity + Z.ncols())
