"""Rational enclosures for compliance, signed observations and fourth-power stress."""

from __future__ import annotations

from dataclasses import dataclass
from math import isqrt
from types import MappingProxyType

from editbounds.binary import Uncertified, rational
from editbounds.general import Row
from editbounds.model import EPS, QM, Q, p1, vm2

from .core import Lift, Tree, _check_dof
from .support import stable


def _root(value, degree, bits):
    """Directed dyadic bounds on a nonnegative rational square or fourth root."""
    if value < 0 or degree not in (2, 4) or not isinstance(bits, int) or bits < 0:
        raise ValueError("invalid root request")
    p, q = int(value.p) << (bits * degree), int(value.q)
    n = isqrt(p // q)
    if degree == 4:
        n = isqrt(n)
    return Q(n, 1 << bits), Q(n + int(n**degree * q < p), 1 << bits)


def _row(tree, row, *, field=False):
    values = {}
    for d, x in row.items():
        _check_dof(d, tree.coordinates)
        x = rational(x)
        if field and d in tree.fixed and x:
            raise ValueError("nonzero prescribed displacement")
        if x:
            values[d] = x
    return values


def _work(f, v):
    return sum((x * v.get(d, 0) for d, x in f.items()), Q(0))


def _assemble(tree, trials, observations):
    """Uncondensed local contribution. No global stiffness assembly."""
    rows = [tree.loads, *(_row(tree, row) for row in observations)]
    k = len(rows)
    if len(trials) != k:
        raise ValueError("need one field per primal and observation row")
    r = [dict(row) for row in rows]
    linear = [
        _work(rows[0], v) + _work(f, trials[0])
        for f, v in zip(rows, trials, strict=True)
    ]
    stress, factor = [], Q(0)
    for cell in tree.cells:
        tet = cell.tet
        element = p1(cell.points, tet.mu, tet.lam)
        ids = [(v, a) for v in tet.nodes for a in range(3)]
        X = QM([[w.get(d, 0) for w in trials] for d in ids])
        Y = element.K * X
        for j in range(k):
            for i, d in enumerate(ids):
                r[j][d] = r[j].get(d, 0) - Y[i, j]
                linear[j] -= X[i, 0] * Y[i, j]
        stress.append(
            tuple((element.stress * QM(12, 1, [X[i, 0] for i in range(12)])).entries())
        )
        factor = max(factor, 3 * tet.mu / cell.volume)
    return tuple(linear), r, stress, factor


@dataclass(frozen=True, slots=True)
class Bounds:
    """Order is compliance, signed observations, then regularized stress."""

    lo: tuple[Q, ...]
    hi: tuple[Q, ...]
    lifts: tuple[Lift, ...]
    linear: tuple[Q, ...]
    midpoint4: Q
    factor: Q
    gram: QM
    transfers: tuple = ()


def _finish(tree, observations, trials, bits, minimize, eps, anchor=None):
    linear, r, stress, factor = _assemble(tree, trials, observations)
    exterior4 = Q(0)
    if anchor is not None:
        factor = max(factor, anchor.factor)
        exterior4 = anchor.exterior4
        linear = tuple(a + b for a, b in zip(linear, anchor.linear, strict=True))
        for src, tgt in zip(anchor.residuals, r, strict=True):
            for d, x in src.items():
                if d[0] not in tree.coordinates:
                    raise Uncertified("unmatched exterior residual")
                tgt[d] = tgt.get(d, 0) + x
    lifts = _lift_rows(tree, r, minimize)
    return _bounds(linear, lifts, _gram(lifts), stress, factor, eps, bits, exterior4)


def _lift_rows(tree, rows, minimize):
    if minimize == "all":
        from .neumann import Neumann

        plan = Neumann(tree)
        return tuple(plan.lift(row) for row in rows)
    elif isinstance(minimize, bool):
        return tuple(tree.lift(row, minimize=minimize) for row in rows)
    else:
        raise TypeError("minimize must be False, True or 'all'")


def _gram(lifts):
    return QM([[a.pair(b) for b in lifts] for a in lifts])


def _bounds(linear, lifts, H, stress, factor, eps, bits, exterior4, transfers=()):
    midpoint4 = eps**4 + exterior4
    primal = lifts[0]
    eta2 = H[0, 0]
    lo = [max(Q(0), linear[0])]
    hi = [linear[0] + eta2]
    for j in range(1, len(lifts)):
        center = linear[j] + H[0, j] / 2
        radius = _root(eta2 * H[j, j], 2, bits)[1] / 2
        lo.append(center - radius)
        hi.append(center + radius)
    for s, a in zip(stress, primal.parts, strict=True):
        mid = [x + y / 2 for x, y in zip(s, a.stress, strict=True)]
        midpoint4 += vm2(mid) ** 2
    radius = _root(factor * eta2, 2, bits)[1] / 2
    left, right = _root(midpoint4, 4, bits)
    lo.append(max(eps, left - radius))
    hi.append(right + radius)
    if any(a > b for a, b in zip(lo, hi, strict=True)):
        raise Uncertified("inverted bounds")
    return Bounds(tuple(lo), tuple(hi), lifts, linear, midpoint4, factor, H, transfers)


def _fields(tree, trials, count):
    if trials is None:
        return [{} for _ in range(count)]
    rows = list(trials)
    if len(rows) != count:
        raise ValueError("wrong number of trial fields")
    return [_row(tree, row, field=True) for row in rows]


def _regularizer(eps):
    eps = rational(eps)
    if eps <= 0:
        raise ValueError("positive regularizer required")
    return eps


def enclose(
    tree: Tree, observations=(), trials=None, *, minimize=False, bits=128, eps=EPS
):
    """Evaluate a fully supported model. Missing trial values are zero."""
    if not tree.stable:
        raise Uncertified("model has a free rigid motion")
    observations = tuple(observations)
    fields = _fields(tree, trials, 1 + len(observations))
    return _finish(tree, observations, fields, bits, minimize, _regularizer(eps))


@dataclass(frozen=True, slots=True)
class Exterior:
    """Fixed, supported exterior. The cached fields may come from any anchor."""

    tree: Tree
    trials: tuple[Row, ...]
    linear: tuple[Q, ...]
    residuals: tuple[Row, ...]
    exterior4: Q
    factor: Q

    @classmethod
    def prepare(cls, tree: Tree, trials, observations=()):
        """Cache an exact exterior assembly including all unbalanced free rows."""
        if not tree.stable:
            raise Uncertified("exterior must kill all six rigid motions")
        observations = tuple(observations)
        fields = _fields(tree, trials, 1 + len(observations))
        linear, r, stress, factor = _assemble(tree, fields, observations)
        residuals = tuple(
            MappingProxyType(
                {d: x for d, x in row.items() if x and d not in tree.fixed}
            )
            for row in r
        )
        moment = sum(vm2(s) ** 2 for s in stress)
        return cls(
            tree,
            tuple(map(MappingProxyType, fields)),
            linear,
            residuals,
            moment,
            factor,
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
        """Join at common node labels. Shared fields come from the exterior.

        Supply the patch contribution to each observation, in the original order.
        The default is zero contribution from the patch for every observation.
        """
        if any(len(row) > 3 * len(patch.coordinates) for row in self.residuals):
            raise Uncertified("unmatched exterior residual")
        observations, fields = _join(
            patch,
            observations,
            trials,
            self.tree.coordinates,
            self.tree.fixed,
            self.trials,
            dirichlet,
        )
        return _finish(
            patch, observations, fields, bits, minimize, _regularizer(eps), self
        )


def _join(patch, observations, trials, xyz, supports, exterior_fields, dirichlet):
    if dirichlet and trials is not None:
        raise ValueError("choose explicit patch trials or the local Dirichlet solve")
    if observations is None:
        observations = ({},) * (len(exterior_fields) - 1)
    observations = tuple(observations)
    if len(observations) != len(exterior_fields) - 1:
        raise ValueError("observation count differs from the exterior")
    supplied = None if trials is None else tuple(dict(row) for row in trials)
    fields = _fields(patch, supplied, len(exterior_fields))
    fixed = set(patch.fixed)
    for n, x in patch.coordinates.items():
        if n not in xyz:
            continue
        if xyz[n] != x:
            raise ValueError("coordinates changed at a shared node")
        for j in range(3):
            d = (n, j)
            if (d in supports) != (d in patch.fixed):
                raise ValueError("support changed at a shared DOF")
            fixed.add(d)
            for i, base in enumerate(exterior_fields):
                value = base.get(d, 0)
                if (
                    supplied is not None
                    and d in supplied[i]
                    and fields[i].get(d, 0) != value
                ):
                    raise ValueError("trial changed at a shared DOF")
                fields[i][d] = value
    if not patch.stable and not stable(patch.coordinates, fixed):
        raise Uncertified("patch can move rigidly relative to the exterior")
    if dirichlet:
        _extend(patch, xyz, observations, fields)
    return observations, fields


def _extend(patch, trace, observations, fields):
    """Solve only the patch's interior Dirichlet problem, with exact arithmetic."""
    ids = [
        (n, j)
        for n in patch.coordinates
        if n not in trace
        for j in range(3)
        if (n, j) not in patch.fixed
    ]
    if not ids:
        return
    index = {d: i for i, d in enumerate(ids)}
    rows = [patch.loads, *(_row(patch, row) for row in observations)]
    K = QM(len(ids), len(ids))
    B = QM([[f.get(d, 0) for f in rows] for d in ids])
    for c in patch.cells:
        local = [(n, j) for n in c.tet.nodes for j in range(3)]
        E = p1(c.points, c.tet.mu, c.tet.lam).K
        for i, d in enumerate(local):
            if d not in index:
                continue
            a = index[d]
            for j, other in enumerate(local):
                if other in index:
                    K[a, index[other]] += E[i, j]
                else:
                    for k, w in enumerate(fields):
                        B[a, k] -= E[i, j] * w.get(other, 0)
    X = K.solve(B)
    if K * X != B:
        raise Uncertified("nonzero interior residual")
    for k, w in enumerate(fields):
        w.update({d: X[i, k] for i, d in enumerate(ids)})
