"""Dense reference interface for arbitrary conforming 3D P1 tetrahedral patches.

Nominal coordinates, moduli, loads and interpolation weights are read exactly.
Use ints, fractions.Fraction, flint.fmpq or decimal strings for decimal data.
Python floats are interpreted as the exact binary numbers passed.
"""

from __future__ import annotations

from collections.abc import Hashable, Mapping, Sequence
from dataclasses import dataclass, field

from flint import arb as Ball
from flint import arb_mat as Mat

from .binary import rational
from .model import EPS, QM, Q, p1, select, vm2
from .precision import workprec
from .verified import VM, Bounds, fourth_root, merge, solve, upper_pairs

Node = Hashable
Dof = tuple[Node, int]
Row = Mapping[Dof, object]


@dataclass(frozen=True)
class Tet:
    nodes: tuple[Node, Node, Node, Node]
    mu: object = 1
    lam: object = 1

    def __post_init__(self):
        object.__setattr__(self, "nodes", tuple(self.nodes))
        if len(self.nodes) != 4 or len(set(self.nodes)) != 4:
            raise ValueError("each tetrahedron needs four distinct nodes")


@dataclass(frozen=True)
class Region:
    """A Lagrange P1 region with homogeneous supports and a nodal force.

    Nodes not incident to any element are absent. Fixed entries are scalar DOFs.
    A load map has one summed coefficient per DOF. Splitting one physical
    force over two regions means its contributions add. All listed cells
    are assembled additively. The caller must ensure physical conformity
    and disjoint cell sets across the exterior and the patch.
    """

    coordinates: Mapping[Node, Sequence]
    cells: Sequence[Tet]
    fixed: frozenset[Dof] = frozenset()
    loads: Row = field(default_factory=dict)

    def __post_init__(self):
        # Snapshot iterables once. An iterator consumed by node discovery must
        # not silently turn the subsequent stiffness assembly into an empty sum.
        object.__setattr__(self, "cells", tuple(self.cells))
        object.__setattr__(self, "fixed", frozenset(self.fixed))
        object.__setattr__(
            self,
            "coordinates",
            {node: tuple(x) for node, x in self.coordinates.items()},
        )
        if not isinstance(self.loads, Mapping):
            raise TypeError("loads must be a mapping with a summed value per DOF")
        object.__setattr__(
            self, "loads", {k: rational(v) for k, v in self.loads.items()}
        )


def _node_dofs(nodes):
    return [(v, axis) for v in nodes for axis in range(3)]


def _active(region):
    nodes = dict.fromkeys(v for cell in region.cells for v in cell.nodes)
    coords = {v: tuple(map(rational, region.coordinates[v])) for v in nodes}
    if any(len(x) != 3 for x in coords.values()):
        raise ValueError("three coordinates per node required")
    for name, axis in region.fixed:
        if axis not in (0, 1, 2) or name not in nodes:
            raise ValueError("support on an absent DOF")
    return coords


def _elements(region, coords, index):
    for tet in region.cells:
        if len(tet.nodes) != 4:
            raise ValueError("need four nodes")
        el = p1([coords[i] for i in tet.nodes], rational(tet.mu), rational(tet.lam))
        ids = tuple(index.get(x) for x in _node_dofs(tet.nodes))
        yield ids, el


def _add(K, element, ids):
    for i, r in enumerate(ids):
        if r is None:
            continue
        for j, c in enumerate(ids):
            if c is not None:
                K[r, c] += element[i, j]


def _row(row, index, fixed):
    values = [Q(0)] * len(index)
    for key, coeff in row.items():
        coeff = rational(coeff)
        if key in fixed:
            continue
        if key not in index:
            raise ValueError(f"load or observation on absent DOF {key!r}")
        values[index[key]] += coeff
    return values


def _moment_matrix(cells, response, k):
    """Sum outer products of the packed quadratic rows of vm^2."""
    n = k + 1
    pairs = upper_pairs(n)
    m = len(pairs)
    coeff = Mat(len(cells), m)
    vm = Mat(VM)
    for e, (ids, el) in enumerate(cells):
        u = Mat([response[i] if i is not None else [0] * n for i in ids])
        A = Mat(el.stress) * u
        M = A.transpose() * vm * A
        for c, (i, j) in enumerate(pairs):
            coeff[e, c] = M[i, j] if i == j else M[i, j] + M[j, i]
    return coeff.transpose() * coeff


@dataclass(frozen=True)
class Exterior:
    """Reusable data for a fixed exterior. Only the lookup set grows with N."""

    nodes: frozenset
    trace: dict
    fixed: frozenset
    free: tuple
    S: Mat
    b: Mat
    c0: Ball
    rows: tuple
    G: Mat
    eps: Q
    bits: int

    @classmethod
    def prepare(
        cls,
        exterior: Region,
        interface_nodes: Sequence[Node],
        observations: Sequence[Row] = (),
        *,
        eps=EPS,
        bits=160,
    ):
        """Eliminate non-interface DOFs once. Dense solves suit modest examples.

        Use an empty region for an entirely variable small model. Include shared
        prescribed nodes in the interface as well as the free ones.
        """
        interface_nodes = tuple(interface_nodes)
        coords = _active(exterior)
        if len(set(interface_nodes)) != len(interface_nodes):
            raise ValueError("duplicate interface node")
        if not set(interface_nodes).issubset(coords):
            raise ValueError("an interface node is missing from the exterior")
        trace = {i: coords[i] for i in interface_nodes}
        fixed = frozenset(d for d in exterior.fixed if d[0] in trace)
        free = tuple(d for d in _node_dofs(trace) if d not in fixed)
        rest = [
            d
            for d in _node_dofs(coords)
            if d[0] not in trace and d not in exterior.fixed
        ]
        index = {key: i for i, key in enumerate([*rest, *free])}
        m, k = len(rest), len(free)
        if rational(eps) <= 0:
            raise ValueError("positive stress regularizer required")
        with workprec(bits):
            cells = list(_elements(exterior, coords, index))
            K = QM(m + k, m + k)
            for ids, el in cells:
                _add(K, el.K, ids)
            F = QM(m + k, 1, _row(exterior.loads, index, exterior.fixed))
            r, t = range(m), range(m, m + k)
            S, b = Mat(select(K, t, t)), Mat(select(F, t, [0]))
            c0 = Ball(0)
            response = []
            if m:
                A = Mat(select(K, r, r))
                B = Mat(select(K, r, t))
                f = Mat(select(F, r, [0]))
                X = solve(A, merge(f, -B))
                c = select(X, r, [0])
                H = select(X, r, range(1, k + 1))
                c0 = (f.transpose() * c)[0, 0]
                S += B.transpose() * H
                b -= B.transpose() * c
                response = X.tolist()
            response.extend([[int(i + 1 == j) for j in range(k + 1)] for i in range(k)])
            G = _moment_matrix(cells, response, k)
            rows = []
            for row in observations:
                coeff = _row(row, index, exterior.fixed)
                op = Mat(1, m + k, coeff)
                rows.append(
                    (
                        op * Mat(m + k, k + 1, [x for line in response for x in line])
                    ).entries()
                )
            return cls(
                frozenset(coords),
                trace,
                fixed,
                free,
                S,
                b,
                c0,
                tuple(rows),
                G,
                rational(eps),
                bits,
            )

    def evaluate(self, patch: Region, local_observations: Sequence[Row] = ()) -> Bounds:
        """Return C, fixed observations, local observations and smooth stress.

        A changed exterior node, missing active load or singular system never
        returns a screening verdict. A vanishing patch is allowed if supported.
        """
        coords = _active(patch)
        for key, position in coords.items():
            if key not in self.nodes:
                continue
            if key not in self.trace or position != self.trace[key]:
                raise ValueError(f"unprepared interface or moved exterior node {key!r}")
            for dof in _node_dofs([key]):
                if (dof in self.fixed) != (dof in patch.fixed):
                    raise ValueError("inconsistent interface supports")
        private = [
            d
            for d in _node_dofs(coords)
            if d[0] not in self.trace and d not in patch.fixed
        ]
        index = {key: i for i, key in enumerate([*self.free, *private])}
        k, n = len(self.free), len(index)
        with workprec(self.bits):
            K = Mat(n, n)
            fixed = self.fixed.union(patch.fixed)
            F = Mat(n, 1, _row(patch.loads, index, fixed))
            for i in range(k):
                F[i, 0] += self.b[i, 0]
                for j in range(k):
                    K[i, j] = self.S[i, j]
            elements = list(_elements(patch, coords, index))
            for ids, el in elements:
                _add(K, Mat(el.K), ids)
            x = solve(K, F) if n else Mat(0, 1)
            C = self.c0 + (F.transpose() * x)[0, 0]
            u = x.entries()
            h = [Ball(1), *u[:k]]
            z = Mat(k + 1, 1, h)
            outs = [(Mat(1, k + 1, r) * z)[0, 0] for r in self.rows]
            for row in local_observations:
                out = Mat(1, n, _row(row, index, fixed)) * x
                outs.append(out[0, 0])
            pairs = upper_pairs(k + 1)
            w = Mat(len(pairs), 1, [h[i] * h[j] for i, j in pairs])
            moment = Ball(self.eps**4) + (w.transpose() * (self.G * w))[0, 0]
            for ids, el in elements:
                vals = Mat(12, 1, [0 if i is None else u[i] for i in ids])
                q = vm2((Mat(el.stress) * vals).entries())
                moment += q * q
            return Bounds.from_balls([C, *outs, fourth_root(moment)])
