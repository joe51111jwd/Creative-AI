"""Sparse perturbations with unrestricted site selection and quadratic stress storage.

Selected columns of K_A^{-1} are prepared once. By default every free coordinate
is selectable. New nodes need no preparation. The online solve and the storage
of changed data use only nodes touched by the *net* edit since the anchor.

See LocalEdit/{Charge,Moments,Packed}.lean for the algebra and report.md for
the interpretation of the certificate. This intentionally dense implementation
is meant for moderate problems or a modest list of possible edit coordinates.
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from operator import index as as_index

from flint import arb as Ball
from flint import arb_mat as Mat

from .general import (
    Dof,
    Region,
    Row,
    _active,
    _add,
    _elements,
    _node_dofs,
    _row,
    rational,
)
from .model import EPS, QM, Q, select, vm2
from .precision import workprec
from .verified import VM, Bounds, Uncertified, fourth_root, solve


def _column(values):
    return Mat(len(values), 1, values)


def _dot(x, y):
    return (x.transpose() * y)[0, 0]


def _nonnegative(v):
    if not v.is_finite() or v < 0:
        raise Uncertified("invalid squared moment")
    return v.nonnegative_part()


@dataclass(slots=True)
class _Sample:
    nodes: tuple
    ids: tuple
    stiffness: QM
    H: Mat
    Hu: Mat
    a: Ball
    bucket: int


@dataclass(slots=True)
class _Sums:
    """A, B and D are vectors of constant, linear and quadratic stress terms."""

    count: int
    a1: Ball
    a2: Ball
    b1: Ball
    ab: Ball
    b2: Ball
    d1: Ball
    ad: Ball

    def exclude(self, v: _Sample, delta: Mat):
        """Subtract a reference sample and return its perturbed vm^2."""
        a = v.a
        b = 2 * _dot(v.Hu, delta)
        d = _dot(delta, v.H * delta)
        self.count -= 1
        self.a1 -= a
        self.a2 -= a * a
        self.b1 -= b
        self.ab -= a * b
        self.b2 -= b * b
        self.d1 -= d
        self.ad -= a * d
        return a + b + d

    def enclose(self, project=False):
        """Bound the cubic and quartic remainder of the far fourth moment."""
        if self.count == 0:
            return Ball(0), Ball(0)
        if self.count < 0:
            raise Uncertified("bad sample count")
        # Exact identity: sum (a+b+d)^2 = c + ||b+d||_2^2, d_i >= 0.
        c = self.a2 + 2 * (self.ab + self.ad)
        b = _nonnegative(self.b2).sqrt()
        D = _nonnegative(self.d1)
        # Cauchy provides an extra lower bound, useful for large changes.
        mean = _nonnegative(self.a1 + self.b1 + D)
        lo = (c + (b - D).nonnegative_part() ** 2).max(mean * mean / self.count)
        hi = c + (b + D) ** 2
        if project and self.a1 > 0 and self.a2 > 0:
            lo, hi = self._projected(lo, hi)
        return _nonnegative(lo), _nonnegative(hi)

    def _projected(self, lo, hi):
        """Project onto span{a, 1}, then re-center the far field by a scalar.

        All choices of alpha are valid. Taking a midpoint selects a convenient
        exact dyadic trial, it is not used as a bound on an unknown number.
        """
        n, a1, a2 = self.count, self.a1, self.a2
        variance = a2 - a1 * a1 / n

        def norm2(mass, overlap):
            if variance > 0:
                centered = overlap - a1 * mass / n
                return mass * mass / n + centered * centered / variance
            # If a and 1 might be parallel, project onto a only.
            return overlap * overlap / a2

        projected = norm2(a1 + self.b1 + self.d1, a2 + self.ab + self.ad)
        transverse = _nonnegative(self.b2 - norm2(self.b1, self.ab)).sqrt()
        # The third scale minimizes the sum of squared stress differences.
        trial = (1 + self.b1 / (2 * a1)).mid()
        if not trial.is_finite():
            raise Uncertified("invalid stress recentering")
        for alpha in (Ball(0), Ball(1), trial):
            beta = 1 - alpha
            mass = self.d1 + beta * self.b1 + beta * beta * a1
            overlap = self.ad + beta * self.ab + beta * beta * a2
            radius = _nonnegative(mass * mass - norm2(mass, overlap)).sqrt()
            center = abs(alpha) * transverse
            lo = lo.max(projected + (center - radius).nonnegative_part() ** 2)
            hi = hi.min(projected + (center + radius) ** 2)
        return lo, hi


@dataclass(slots=True)
class _Bucket:
    count: int
    a1: Ball
    a2: Ball
    b1: Mat
    ab: Mat
    b2: Mat
    d1: Mat
    ad: Mat

    @classmethod
    def prepare(cls, samples, G):
        """Assemble local forms before contracting with the dense responses."""
        n = G.nrows()
        a1, a2 = Ball(0), Ball(0)
        b1, ab = Mat(n, 1), Mat(n, 1)
        b2, d1, ad = Mat(n, n), Mat(n, n), Mat(n, n)
        for v in samples:
            a1 += v.a
            a2 += v.a * v.a
            local_b = v.Hu * 2
            outer = local_b * local_b.transpose()
            _add(b2, outer, v.ids)
            _add(d1, v.H, v.ids)
            _add(ad, v.H * v.a, v.ids)
            for i, j in enumerate(v.ids):
                if j is not None:
                    b1[j, 0] += local_b[i, 0]
                    ab[j, 0] += v.a * local_b[i, 0]
        gt = G.transpose()
        return cls(
            len(samples),
            a1,
            a2,
            gt * b1,
            gt * ab,
            gt * (b2 * G),
            gt * (d1 * G),
            gt * (ad * G),
        )

    def restrict(self, columns, w):
        """Only the selected rows and principal submatrices are read online."""

        def linear(M):
            return _dot(select(M, columns, [0]), w)

        def quad(M):
            return _dot(w, select(M, columns, columns) * w)

        return _Sums(
            self.count,
            self.a1,
            self.a2,
            linear(self.b1),
            linear(self.ab),
            quad(self.b2),
            quad(self.d1),
            quad(self.ad),
        )


@dataclass(slots=True)
class Green:
    """Reusable arbitrary-site response operator. Treat all its data as read-only."""

    coordinates: dict
    fixed: frozenset
    index: dict
    columns: dict
    incidence: Counter
    protected: frozenset
    loads: dict
    u: list
    G: Mat
    compliance: Ball
    output0: list
    rows: Mat
    samples: tuple
    buckets: tuple
    eps: Q
    bits: int

    @classmethod
    def prepare(
        cls,
        base: Region,
        observations: Sequence[Row] = (),
        *,
        sites: Iterable[Dof] | None = None,
        bins: int = 1,
        eps=EPS,
        bits=160,
    ):
        """Select any possible changed free coordinates, or all by default.

        Index a sample by its position in base.cells. The optional bins use
        consecutive positions, so order the cells by locality for tighter bounds.
        Fixed observations must remain physically defined for all accepted edits.
        """
        coords = _active(base)
        observations = tuple(observations)
        bins = as_index(bins)
        if not 1 <= bins <= len(base.cells):
            raise ValueError("need one or more elements per bucket")
        eps = rational(eps)
        if eps <= 0:
            raise ValueError("regularizer must be positive")
        free = [d for d in _node_dofs(coords) if d not in base.fixed]
        index = {d: i for i, d in enumerate(free)}
        sites = free if sites is None else list(sites)
        if len(set(sites)) != len(sites) or any(d not in index for d in sites):
            raise ValueError("select distinct free DOFs")
        columns = {d: j for j, d in enumerate(sites)}
        n, k = len(free), len(columns)
        if n == 0:
            raise ValueError("use Exterior for a fully restrained or empty base")
        K = QM(n, n)
        cells = list(_elements(base, coords, index))
        for ids, el in cells:
            _add(K, el.K, ids)
        loads = {d: rational(v) for d, v in base.loads.items()}
        f = _row(loads, index, base.fixed)
        rhs = QM(n, k + 1)
        for j, val in enumerate(f):
            rhs[j, 0] = val
        for d, j in columns.items():
            rhs[index[d], 1 + j] = 1
        incidence = Counter(v for cell in base.cells for v in cell.nodes)
        protected = frozenset(node for row in observations for node, _ in row)
        with workprec(bits):
            X = solve(Mat(K), Mat(rhs))
            u = [X[i, 0] for i in range(n)]
            G = select(X, range(n), range(1, k + 1))
            c0 = _dot(_column(u), _column(f))
            probes = Mat(
                len(observations),
                n,
                [x for row in observations for x in _row(row, index, base.fixed)],
            )
            output0 = (probes * _column(u)).entries()
            samples, groups = [], [[] for _ in range(bins)]
            for j, (ids, el) in enumerate(cells):
                # The matrix W of the quadratic von Mises form is exact.
                H = Mat(el.stress.transpose() * VM * el.stress)
                trial = _column([0 if i is None else u[i] for i in ids])
                Hu = H * trial
                a = _dot(trial, Hu)
                b = j * bins // len(cells)
                v = _Sample(base.cells[j].nodes, ids, el.K, H, Hu, a, b)
                samples.append(v)
                groups[b].append(v)
            buckets = tuple(_Bucket.prepare(group, G) for group in groups)
            return cls(
                coords,
                base.fixed,
                index,
                columns,
                incidence,
                protected,
                loads,
                u,
                G,
                c0,
                output0,
                probes * G,
                tuple(samples),
                buckets,
                eps,
                bits,
            )

    def evaluate(
        self,
        remove: Iterable[int] = (),
        patch: Region | None = None,
        *,
        refine: Iterable[int] = (),
        extra: Sequence[Row] = (),
        project: bool = False,
    ) -> Bounds:
        """Return compliance, observations, extra rows, and smooth stress.

        All edits are RELATIVE TO THE PREPARED BASE. Remove original tetrahedra
        by index, and add patch.cells. patch.loads are signed load INCREMENTS,
        including on surviving old nodes or to cancel loads on dropped nodes.
        Existing nodes retain their support status. To move an existing node,
        replace all its incident tetrahedra. To change a private support, use
        a fresh node name. Optional refine lists retained original cells whose
        stress is to be evaluated individually before bounding the others.
        Set project=True to tighten the remaining stress bounds from the same
        stored response data by projection and rescaling in each bucket.
        """
        removed = tuple(map(as_index, remove))
        near = tuple(map(as_index, refine))
        if any(not 0 <= j < len(self.samples) for j in (*removed, *near)):
            raise IndexError("bad element index")
        if len(set(removed + near)) != len(removed) + len(near):
            raise ValueError("removed and refined samples must be distinct")
        if patch is None:
            patch = Region({}, ())
        extra = tuple(extra)
        coords = _active(patch)
        taken = Counter(v for j in removed for v in self.samples[j].nodes)
        orphan = {
            v
            for v, count in taken.items()
            if count == self.incidence[v] and v not in coords
        }
        if not self.protected.isdisjoint(orphan):
            raise ValueError("observation on a deleted node")
        for v, x in coords.items():
            if v not in self.coordinates:
                continue
            if x != self.coordinates[v] and taken[v] < self.incidence[v]:
                raise ValueError("moving a node requires replacing its entire star")
            if any((d in self.fixed) != (d in patch.fixed) for d in _node_dofs([v])):
                raise ValueError("existing support changed")
        touched = dict.fromkeys(_node_dofs(dict.fromkeys([*taken, *coords])))
        for d in patch.loads:
            v, axis = d
            if axis not in (0, 1, 2) or (v not in self.coordinates and v not in coords):
                raise ValueError("bad load increment DOF")
            touched[d] = None
        old = [d for d in touched if d in self.index]
        new = [
            d for d in touched if d[0] not in self.coordinates and d not in patch.fixed
        ]
        if any(d not in self.columns for d in old):
            raise Uncertified("changed site not prepared")
        local = {d: i for i, d in enumerate([*old, *new])}
        increments = [rational(patch.loads.get(d, 0)) for d in local]
        for d in _node_dofs(orphan):
            if self.loads.get(d, 0) + rational(patch.loads.get(d, 0)) != 0:
                raise ValueError("load on an absent DOF")
        r, n = len(old), len(local)
        idx = [self.index[d] for d in old]
        columns = [self.columns[d] for d in old]
        # Δ on the changed coordinates. Identity rows are used solely in the
        # fictitious slots where a physical DOF is wholly absent.
        delta = QM(n, n)
        for j in removed:
            v = self.samples[j]
            ids = tuple(local.get(d) for d in _node_dofs(v.nodes))
            _add(delta, -v.stiffness, ids)
        added = list(_elements(patch, coords, local))
        for ids, el in added:
            _add(delta, el.K, ids)
        for i, d in enumerate(old):
            if d[0] in orphan:
                delta[i, i] += 1
        for i in range(r, n):
            delta[i, i] -= 1

        with workprec(self.bits):
            g = Mat(n, n)
            for i, ii in enumerate(idx):
                for j, jj in enumerate(columns):
                    g[i, j] = self.G[ii, jj]
            for i in range(r, n):
                g[i, i] = 1
            u = _column([self.u[ii] for ii in idx] + [0] * (n - r))
            df, D = _column(increments), Mat(delta)
            system = D * g
            for i in range(n):
                system[i, i] += 1
            w = solve(system, df - D * u) if n else Mat(0, 1)
            du = g * w
            x = u + du
            c = self.compliance + _dot(u, w) + _dot(df, x)
            w0 = select(w, range(r), [0])
            obs = (select(self.rows, range(len(self.output0)), columns) * w0).entries()
            out = [c, *(v + t for v, t in zip(self.output0, obs, strict=True))]
            # Additional selected rows of G are touched only by requested
            # observations and exact stress refinements.
            shift = {ii: du[i, 0] for i, ii in enumerate(idx)}
            need = dict.fromkeys(
                i
                for j in near
                for i in self.samples[j].ids
                if i is not None and i not in shift
            )
            for row in extra:
                for d in row:
                    if d[0] in orphan or (
                        d not in self.index
                        and d not in self.fixed
                        and d not in local
                        and d not in patch.fixed
                    ):
                        raise ValueError("bad observation DOF")
                    if d in self.index and d not in local:
                        need[self.index[d]] = None
            if need:
                changes = (select(self.G, tuple(need), columns) * w0).entries()
                shift.update(zip(need, changes, strict=True))
            for row in extra:
                value = Ball(0)
                for d, coeff in row.items():
                    coeff = rational(coeff)
                    if d in self.fixed or d in patch.fixed:
                        continue
                    if d in local:
                        disp = x[local[d], 0]
                    else:
                        ii = self.index[d]
                        disp = self.u[ii] + shift[ii]
                    value += coeff * disp
                out.append(value)

            stats = [b.restrict(columns, w0) for b in self.buckets]
            exact = Ball(self.eps**4)
            for group, keep in ((removed, False), (near, True)):
                for j in group:
                    v = self.samples[j]
                    z = _column([shift[ii] if ii is not None else 0 for ii in v.ids])
                    q = stats[v.bucket].exclude(v, z)
                    if keep:
                        exact += q * q
            for ids, el in added:
                values = _column([0 if i is None else x[i, 0] for i in ids])
                q = vm2((Mat(el.stress) * values).entries())
                exact += q * q
            lo = hi = exact
            for s in stats:
                lower, h = s.enclose(project)
                lo += lower
                hi += h
            return Bounds.from_limits([*out, fourth_root(lo)], [*out, fourth_root(hi)])
