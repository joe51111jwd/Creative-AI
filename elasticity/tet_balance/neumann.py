"""Exact completion for duplicated vertices and redundant support reactions."""

from __future__ import annotations

from editbounds.binary import Uncertified, rational
from editbounds.general import Region, Row, Tet
from editbounds.model import QM

from .core import Tree, _check_dof
from .support import _wrench, reactions


def _unfold(t):
    """Give each component of each vertex star its own node ID."""
    coords = {}
    copies = {v: [] for v in t.coordinates}
    names = [{} for _ in t.cells]
    for e in t.order:
        p = t.parents[e]
        for n in t.cells[e].tet.nodes:
            if p is not None and n in names[p]:
                names[e][n] = names[p][n]
            else:
                i = len(coords)
                copies[n].append(i)
                coords[i] = t.coordinates[n]
                names[e][n] = i
    cells = [
        Tet(tuple(names[e][n] for n in c.tet.nodes), c.tet.mu, c.tet.lam)
        for e, c in enumerate(t.cells)
    ]
    anchor = {(copies[n][0], j) for n in (t.clamp or ()) for j in range(3)}
    unfolded = Tree(Region(coords, cells, anchor), root=t.root)
    if not unfolded.running_intersection:
        raise Uncertified("invalid unfolded tree")
    return unfolded, copies


def _free_reactions(t):
    """A sparse basis of supported loads with zero resultant and moment."""
    if not t.fixed:
        return
    keys = [(n, j) for n in t.coordinates for j in range(3) if (n, j) in t.fixed]
    A = QM([_wrench(t.coordinates, d) for d in keys]).transpose()
    R, rank = A.rref()
    pivots = [next(j for j in range(len(keys)) if R[i, j]) for i in range(rank)]
    for j, d in enumerate(keys):
        if j not in pivots:
            v = {keys[p]: -R[i, j] for i, p in enumerate(pivots) if R[i, j]}
            v[d] = 1
            yield v


def _modes(t, copies):
    for ids in copies.values():
        for b in ids[1:]:
            for j in range(3):
                yield {(ids[0], j): -1, (b, j): 1}
    if t.clamp is None:
        for v in _free_reactions(t):
            yield {(copies[n][0], j): x for (n, j), x in v.items()}
    else:
        for n in t.coordinates:
            if n not in t.clamp:
                for j in range(3):
                    if (n, j) in t.fixed:
                        yield {(copies[n][0], j): 1}


def _field(lift):
    u = lift.conforming_field()
    if u is None:
        raise Uncertified("transfer minimum failed the displacement test")
    return u


def _work(row, u):
    return sum(v * u[d] for d, v in row.items())


class Neumann:
    """Solve a patch exactly using a tree and a reduced compatibility matrix.

    Setup solves one tree problem per reduced mode. Each subsequent load uses
    at most two tree solves plus one multiplication by the stored inverse.
    """

    def __init__(self, tree: Tree, *, max_modes=None):
        if tree.fixed and tree.clamp is None and not tree._support:
            raise ValueError("use clamp=True to impose physical supports")
        self.tree = tree
        self.unfolded, copies = _unfold(tree)
        self.duplicates = len(self.unfolded.coordinates) - len(tree.coordinates)
        self._first = {n: ids[0] for n, ids in copies.items()}
        self._modes = tuple(_modes(tree, copies))
        self.dimension = len(self._modes)
        if max_modes is not None and self.dimension > max_modes:
            raise Uncertified("reduced system exceeds requested mode budget")
        if not self.dimension:
            self._inverse = None
            return
        H = QM(self.dimension, self.dimension)
        for j, mode in enumerate(self._modes):
            u = _field(self.unfolded.lift(mode, minimize=True))
            for i, v in enumerate(self._modes):
                H[i, j] = _work(v, u)
        if H != H.transpose():
            raise Uncertified("asymmetric compatibility matrix")
        self._inverse = H.inv()

    def lift(self, row: Row | None = None):
        """Return a compatible exact local solution, with a verified force lift."""
        t = self.tree
        if row is None:
            row = t.loads
        row = {d: rational(x) for d, x in row.items()}
        for d in row:
            _check_dof(d, t.coordinates)
        source = {d: x for d, x in row.items() if d not in t.fixed}
        if t._support:
            source.update(reactions(t.coordinates, t.fixed, source))
        f = {(self._first[n], j): v for (n, j), v in source.items()}
        a = self.unfolded.lift(f, minimize=True)
        if self.dimension:
            u = _field(a)
            b = QM(self.dimension, 1, [-_work(mode, u) for mode in self._modes])
            coeff = self._inverse * b
            for mode, w in zip(self._modes, coeff.entries(), strict=True):
                for d, z in mode.items():
                    f[d] = f.get(d, 0) + w * z
            a = self.unfolded.lift(f, minimize=True)
        result = t._collect(a.parts, row)
        result.verify(row, field=_field(result))
        return result

    def solve(self, row: Row | None = None):
        """One exact field. A floating patch has an arbitrary rigid gauge."""
        return _field(self.lift(row))
