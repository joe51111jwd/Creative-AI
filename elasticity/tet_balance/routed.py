"""Six equilibrated exterior responses for arbitrary stored trial fields."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from types import MappingProxyType

from editbounds.binary import Uncertified
from editbounds.general import Row
from editbounds.model import EPS, QM, Q
from editbounds.verified import VM, upper_pairs

from .core import ZERO, Tree, _cross, _sub, _sum, _Triangle
from .response import (
    _assemble,
    _bounds,
    _fields,
    _gram,
    _join,
    _lift_rows,
    _regularizer,
)

_PAIRS = upper_pairs(7)


def _triple(trace, xyz):
    a = trace[0]
    second = [n for n in trace[1:] if xyz[n] != xyz[a]]
    if second:
        b = second[0]
        for c in second[1:]:
            if _cross(_sub(xyz[b], xyz[a]), _sub(xyz[c], xyz[a])) != ZERO:
                return a, b, c
    raise ValueError("trace needs three noncollinear nodes")


def _transfer_modes(nodes, xyz):
    face = _Triangle.make(xyz[n] for n in nodes)
    modes = []
    for i in range(6):
        e = tuple(Q(int(k == i)) for k in range(6))
        t = face.transfer(e[:3], e[3:])
        row = {(n, j): v[j] for n, v in zip(nodes, t, strict=True) for j in range(3)}
        modes.append(MappingProxyType(row))
    return face.center, tuple(modes)


def _split(xyz, row, center, modes):
    free = [(n, tuple(row.get((n, j), Q(0)) for j in range(3))) for n in xyz]
    force = _sum(v for _, v in free)
    torque = _sum(_cross(_sub(xyz[n], center), v) for n, v in free)
    theta = (*force, *torque)
    adjusted = row.copy()
    for w, mode in zip(theta, modes, strict=True):
        for d, x in mode.items():
            adjusted[d] = adjusted.get(d, 0) - w * x
    return theta, adjusted


def _stress_gram(stress, primal, modes):
    packed = []
    for i, trial in enumerate(stress):
        base = tuple(
            a + b / 2 for a, b in zip(trial, primal.parts[i].stress, strict=True)
        )
        cols = [base, *(tuple(x / 2 for x in mode.parts[i].stress) for mode in modes)]
        S = QM(cols)
        A = S * VM * S.transpose()
        packed.append([A[k, j] if k == j else 2 * A[k, j] for k, j in _PAIRS])
    P = QM(packed)
    return P.transpose() * P


def _moment(gram, theta):
    z = (Q(1), *theta)
    v = QM(len(_PAIRS), 1, [z[i] * z[j] for i, j in _PAIRS])
    return (v.transpose() * gram * v)[0, 0]


@dataclass(frozen=True, slots=True)
class RoutedExterior:
    """Compressed lift data for one exterior and a fixed shared trace.

    Coefficients refer to the primal, observations in order, and then six
    nodal transfer responses. The full exterior fields are discarded.
    """

    nodes: frozenset
    coordinates: Mapping
    fixed: frozenset
    trials: tuple[Row, ...]
    trace_residuals: tuple[Row, ...]
    linear: tuple[Q, ...]
    factor: Q
    triangle: tuple
    center: tuple
    modes: tuple[Row, ...]
    _energy: QM
    _stress: QM

    @classmethod
    def prepare(
        cls,
        tree: Tree,
        trace,
        trials=None,
        observations=(),
        *,
        triangle=None,
        minimize=False,
    ):
        """Prepare from stored displacements. Off-trace equilibrium is optional."""
        if not tree.stable:
            raise Uncertified("exterior must kill all six rigid motions")
        trace = tuple(trace)
        labels = frozenset(trace)
        if (
            len(trace) < 3
            or len(labels) != len(trace)
            or not labels <= tree.coordinates.keys()
        ):
            raise ValueError("trace needs distinct active exterior nodes")
        xyz = MappingProxyType({n: tree.coordinates[n] for n in trace})
        if triangle is None:
            triangle = _triple(trace, xyz)
        triangle = tuple(triangle)
        if len(triangle) != 3 or not set(triangle) <= labels:
            raise ValueError("transfer triangle must lie on the trace")
        center, modes = _transfer_modes(triangle, xyz)
        observations = tuple(observations)
        fields = _fields(tree, trials, 1 + len(observations))
        linear, rows, stress, factor = _assemble(tree, fields, observations)

        def restrict(row):
            return MappingProxyType({d: x for d, x in row.items() if d[0] in labels})

        free = [{d: x for d, x in r.items() if x and d not in tree.fixed} for r in rows]
        outside = [{d: x for d, x in r.items() if d[0] not in labels} for r in free]
        lifts = _lift_rows(tree, (*outside, *modes), minimize)
        return cls(
            frozenset(tree.coordinates),
            xyz,
            frozenset(d for d in tree.fixed if d[0] in labels),
            tuple(map(restrict, fields)),
            tuple(map(restrict, free)),
            linear,
            factor,
            triangle,
            center,
            modes,
            _gram(lifts),
            _stress_gram(stress, lifts[0], lifts[-6:]),
        )

    def evaluate(
        self,
        patch: Tree,
        observations=None,
        trials=None,
        *,
        minimize=False,
        dirichlet=False,
        bits=128,
        eps=EPS,
    ):
        """Apply the exact residual split. The patch may have six free rigid modes."""
        common = {n for n in patch.coordinates if n in self.nodes}
        if common != self.coordinates.keys():
            raise ValueError("the shared trace changed")
        observations, fields = _join(
            patch,
            observations,
            trials,
            self.coordinates,
            self.fixed,
            self.trials,
            dirichlet,
        )
        linear, rows, stress, factor = _assemble(patch, fields, observations)
        combined = tuple(a + b for a, b in zip(linear, self.linear, strict=True))
        theta, balanced = [], []
        for r, b in zip(rows, self.trace_residuals, strict=True):
            for d, x in b.items():
                r[d] = r.get(d, 0) + x
            free = {d: x for d, x in r.items() if x and d not in patch.fixed}
            wrench, load = _split(patch.coordinates, free, self.center, self.modes)
            theta.append(wrench)
            balanced.append(load)
        lifts = _lift_rows(patch, balanced, minimize)
        k = len(theta)
        C = QM([[int(i == j) for j in range(k)] + list(w) for i, w in enumerate(theta)])
        H = _gram(lifts) + C * self._energy * C.transpose()
        exterior4 = _moment(self._stress, theta[0])
        return _bounds(
            combined,
            lifts,
            H,
            stress,
            max(factor, self.factor),
            _regularizer(eps),
            bits,
            exterior4,
            tuple(theta),
        )
