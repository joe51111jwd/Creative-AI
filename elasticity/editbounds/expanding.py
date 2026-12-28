"""Single-cut bounds from pairs of local traction and displacement problems.

The model, forcing and point probes are those of Mesh without the cap.
One cube of the body loses one tetrahedron, all coordinates are retained.
The fixed 112-bit proposals are verified with integer residuals. The small
Dirichlet solves only supply trial fields. See expanding.md for details.
"""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
from itertools import product
from math import isqrt
from operator import index

import numpy as np
from scipy.linalg import cho_solve_banded
from scipy.sparse import coo_matrix

from .binary import Uncertified
from .gradient import _BITS, _factor, _gradient, _templates, _trial
from .model import COORDS, SIDES, TETS, UNIT, Mesh, Q, dofs
from .precision import workprec
from .quick import _assemble, _integer
from .singular import root_interval
from .taylor import TaylorLedger
from .verified import Bounds

_BITS_LOCAL = 112
_B = 1 << _BITS_LOCAL


def _require(ok, msg):
    if not ok:
        raise Uncertified(msg)


def _ceil_sqrt(value):
    _require(value >= 0, "negative squared norm")
    if not value:
        return Q(0)
    return Q(isqrt((int(value.p) << (2 * _BITS_LOCAL)) // int(value.q)) + 1, _B)


def _l1(x):
    return sum(abs(x))


def _inf(x):
    return max(abs(x), default=0)


def _dot(x, y):
    return x @ y


def _rescale(x, error):
    unit = 1 << (_BITS - _BITS_LOCAL)
    arr = np.array([t // unit for t in x], dtype=object)
    return arr, 1 + (error + unit - 1) // unit


def _anchors(mesh):
    """High precision centers of the intact displacement and stress adjoint."""
    A, f, _ = _assemble(mesh)
    ch = _factor(A)
    c2 = (90 * (6 * mesh.nc) ** 2) ** 2
    x, rp, _ = _trial(A, ch, f.astype(object) << _BITS, 0)
    ev = (c2 * rp + 59) // 60
    g, budget, _ = _gradient(mesh, x, ev)
    y, ry, _ = _trial(A, ch, [60 * t for t in g], 2 * _BITS)
    den = 60 << (2 * _BITS)
    ey = (c2 * (ry + 60 * budget) + den - 1) // den
    zeros = [0] * mesh.block
    v, ev = _rescale(zeros + x, ev)
    y, ey = _rescale(zeros + y, ey)
    return v, ev, y, ey


@lru_cache(maxsize=1)
def _stencils():
    K = np.array(
        [[_integer(t * 60) for t in e.K.entries()] for e in UNIT], dtype=np.int64
    ).reshape(6, 12, 12)
    # A cell vertex belongs to at most eight cubes of six tetrahedra.
    _require(int(abs(K).max()) < 200, "integer coefficient limit")
    w = max(t[2] for t in _templates())
    return K, w


@dataclass
class _Block:
    side: int
    cells: np.ndarray
    lost: np.ndarray
    full: object
    neg: np.ndarray
    pos: np.ndarray
    coordinates: np.ndarray


@lru_cache(maxsize=8)
def _block(side):
    K, _ = _stencils()
    nodes = list(product(range(side + 1), repeat=3))
    ids = {p: i for i, p in enumerate(nodes)}
    tiles = []
    for x, y, z in product(range(side), repeat=3):
        corners = [ids[x + a, y + b, z + c] for a, b, c in COORDS]
        for t in TETS:
            tiles.append(dofs(corners[node] for node in t))
    sel = np.array(tiles, dtype=int)
    rows = np.repeat(sel, 12, axis=1).ravel()
    cols = np.tile(sel, (1, 12)).ravel()
    size = 3 * len(nodes)
    data = np.tile(K.ravel(), side**3)
    A = coo_matrix((data, (rows, cols)), shape=(size, size)).tocsr()
    A.eliminate_zeros()
    # The alternating coefficient signs in a stiffness matrix cannot
    # overflow assembly: 8*6*12*200 < 2**17 per assembled absolute row.
    _require(int(abs(A).sum(axis=1).max()) < 2**17, "stiffness row bound")
    edges = np.tile(np.argsort(SIDES, axis=1), (side**3, 1))
    rows = np.arange(len(tiles))[:, None]
    vec = sel.reshape(-1, 4, 3)
    return _Block(
        side,
        sel,
        K.astype(object),
        A,
        vec[rows, edges],
        vec[rows, edges + 1],
        np.asarray(nodes, dtype=int),
    )


def _right_sizing(mesh, cut, width):
    dims = mesh.nx, mesh.ny, mesh.nz
    if not 0 <= cut < 6 * mesh.nc:
        raise IndexError(cut)
    if not 2 <= width <= min(dims):
        raise ValueError("patch side must be at least 2 and fit in the beam")
    j, k = divmod(cut, 6)
    x, r = divmod(j, mesh.ny * mesh.nz)
    y, z = divmod(r, mesh.nz)
    start = tuple(
        min(max(0, i - width // 2), n - width)
        for i, n in zip((x, y, z), dims, strict=True)
    )
    a, b, c = start
    local = 6 * ((x - a) * width * width + (y - b) * width + z - c) + k
    upper = tuple(t + width == n for t, n in zip(start, dims, strict=True))
    lower = tuple(t == 0 for t in start)
    return start, local, lower, upper


def _indices(mesh, start, block):
    # The zero clamp is present as the first full x-plane in both arrays.
    x, y, z = (block.coordinates + np.asarray(start)).T
    nodes = ((mesh.ny + 1) * x + y) * (mesh.nz + 1) + z
    return (3 * nodes[:, None] + np.arange(3)).ravel()


@dataclass
class _Principal:
    slots: np.ndarray
    matrix: object
    chol: np.ndarray

    @classmethod
    def create(cls, K, mask):
        slots = np.flatnonzero(mask)
        A = K[slots][:, slots]
        return cls(slots, A, _factor(A))

    def proposal(self, rhs, extra, precise):
        u = np.zeros(len(rhs), dtype=object)
        if precise:
            x, _, _ = _trial(self.matrix, self.chol, rhs[self.slots], extra)
        else:
            # The exact verification works for any finite proposal with
            # the prescribed zeros. The omitted low bits need no model.
            y = cho_solve_banded((self.chol, True), rhs[self.slots].astype(float))
            scaled = np.ldexp(y, -extra)
            _require(np.all(np.isfinite(scaled)), "non-finite Dirichlet trial")
            x = list(map(int, scaled))
        u[self.slots] = [a - a % 2 for a in x]
        return u


@dataclass
class _System:
    K: object
    N: _Principal
    D: _Principal
    lost: np.ndarray
    drop: np.ndarray
    constant: int

    def apply(self, x):
        """Exact 60 P x in signed int64 digits, then Python integers."""
        # Signed extension in the last digit accounts for negative entries.
        part = x
        shift = 0
        out = np.zeros(len(x), dtype=object)
        while _inf(part) > 2**42:
            digit = (part & (2**42 - 1)).astype(np.int64)
            out += (self.K @ digit).astype(object) << shift
            part = part >> 42
            shift += 42
        out += (self.K @ part.astype(np.int64)).astype(object) << shift
        return out

    def rhs(self, x):
        b = np.zeros(len(x), dtype=object)
        b[self.lost] = self.drop @ x[self.lost]
        return b

    def pair(self, rhs, budget, extra):
        """Return a verified free-patch energy error and a conforming trial."""
        n = self.N.proposal(rhs, extra, True)
        d = self.D.proposal(rhs, extra, False)
        pn = self.apply(n)
        pd = self.apply(d)
        residual = rhs[self.N.slots] - (pn[self.N.slots] << extra)
        error = Q(self.constant * (_l1(residual) + budget), 60 * (_B << extra))
        length = _ceil_sqrt(Q(_dot(n - d, pn - pd), 60 * _B**2))
        return n, d, pn, pd, error, length


@lru_cache(maxsize=64)
def _system(side, local, lower, upper):
    block = _block(side)
    lost = block.cells[local]
    ke = block.lost[local % 6]
    omit = coo_matrix(
        (ke.astype(np.int64).ravel(), (np.repeat(lost, 12), np.tile(lost, 12))),
        shape=block.full.shape,
    )
    K = block.full - omit.tocsr()
    K.eliminate_zeros()
    _require(
        K.dtype == np.int64 and int(abs(K).sum(axis=1).max()) < 2**17,
        "perforated row bound",
    )
    # Free patch: pin the origin and three coordinates that remove
    # the skew part on the 000,001,011 triangle. Clamp when present.
    nodes = block.coordinates
    nmask = np.ones(K.shape[0], dtype=bool)
    if lower[0]:
        nmask[np.repeat(nodes[:, 0] == 0, 3)] = False
    else:
        nmask[[0, 1, 2, 3, 4, 3 * (side + 2)]] = False
    dmask = np.ones(len(nodes), dtype=bool)
    for axis in range(3):
        if axis == 0 or not lower[axis]:
            dmask &= nodes[:, axis] != 0
        if not upper[axis]:
            dmask &= nodes[:, axis] != side
    # Reinsert the hole using the intact/retained cube inequality,
    # then apply the clamped or gauge-fixed face-path estimate.
    c = 16 * 90 * (6 * side**3) ** 2
    return _System(
        K,
        _Principal.create(K, nmask),
        _Principal.create(K, np.repeat(dmask, 3)),
        lost,
        ke,
        c,
    )


@dataclass
class _Moment:
    gradient: np.ndarray
    grad_error: int
    value: int
    value_error: int
    high: int


def _moment(block, x, error, hole=None):
    """Scaled local fourth moment and quarter gradient, arbitrary integers."""
    grad = x[block.pos] - x[block.neg]
    force = np.empty_like(grad)
    a, b, c = grad[:, 0, 0], grad[:, 1, 1], grad[:, 2, 2]
    force[:, 0, 0] = 2 * (2 * a - b - c)
    force[:, 1, 1] = 2 * (2 * b - a - c)
    force[:, 2, 2] = 2 * (2 * c - a - b)
    for i, j in ((0, 1), (1, 2), (2, 0)):
        force[:, i, j] = force[:, j, i] = 3 * (grad[:, i, j] + grad[:, j, i])
    q = (force * grad).sum(axis=(1, 2))
    if hole is not None:
        q[hole] = 0
    qmax = max(q)
    _require(min(q) >= 0, "invalid stress square")
    g = np.zeros(len(x), dtype=object)
    loads = force * q[:, None, None]
    np.add.at(g, block.pos, loads)
    np.subtract.at(g, block.neg, loads)
    # H = T^T W T, each sum of absolute coefficients at most w.
    _, w = _stencils()
    norm = _inf(x)
    dq = w * error * (2 * norm + error)
    dg = len(q) * w * (dq * norm + (qmax + dq) * error)
    dm = len(q) * dq * (2 * qmax + dq)
    return _Moment(g, dg, _dot(q, q), dm, qmax + dq)


@dataclass(frozen=True)
class Refinement:
    """Work and global smooth stress for one cut. Points keep the prior box."""

    cut: int
    side: int
    work: tuple
    stress: tuple
    radius: Q
    dual: Q
    center: Q
    center_error: Q
    moment: tuple
    qmax: Q

    def intersect(self, prior):
        """Prior must certify exactly the same model, cut and readings."""
        return Bounds(
            (
                max(self.work[0], prior.lo[0]),
                *prior.lo[1:3],
                max(self.stress[0], prior.lo[3]),
            ),
            (
                min(self.work[1], prior.hi[0]),
                *prior.hi[1:3],
                min(self.stress[1], prior.hi[3]),
            ),
        )


class Expanding:
    """An intact beam, its single-cut screen and high precision anchor fields.

    Use prepare(mesh), coarse(cut), refine(cut,side) or bounds(cut,side).
    Treat the anchor and all fields as read-only. Supply the screen in its
    intact state and use the object from only one thread at a time.
    """

    @classmethod
    def prepare(cls, mesh):
        if type(mesh) is not Mesh:
            raise TypeError("expected the standard intact Mesh")
        obj = cls()
        obj.mesh = mesh
        obj.screen = TaylorLedger.prepare(mesh)
        obj.intact = obj.screen.bounds()
        with workprec(obj.screen.anchor.bits):
            m = obj.screen.anchor.base[3]
            obj.base = m.lower().fmpq(), m.upper().fmpq()
            obj.q0 = obj.screen.anchor.q0
        obj.v, obj.ev, obj.y, obj.ey = _anchors(mesh)
        return obj

    def _require_intact(self):
        _require(
            not self.screen.active,
            "restore the intact screen before comparing single cuts",
        )

    def coarse(self, cut):
        self._require_intact()
        cut = index(cut)
        if not 0 <= cut < 6 * self.mesh.nc:
            raise IndexError(cut)
        cell, k = divmod(cut, 6)
        try:
            return self.screen.set_cell(cell, k)
        finally:
            self.screen.set_cell(cell, None)

    def bounds(self, cut, side):
        cut, side = index(cut), index(side)
        coarse = self.coarse(cut)
        return self.refine(cut, side).intersect(coarse)

    def refine(self, cut, side):
        cut, side = index(cut), index(side)
        start, local, lo, hi = _right_sizing(self.mesh, cut, side)
        block = _block(side)
        ids = _indices(self.mesh, start, block)
        p = _system(side, local, lo, hi)
        v, y = self.v[ids], self.y[ids]
        ev, ey = self.ev, self.ey
        weight = sum(abs(p.drop.ravel()))
        f, ky = p.rhs(v), p.rhs(y)
        df, dky = weight * ev, weight * ey
        n, d, pn, pd, eta, gap = p.pair(f, df, 0)
        t = (n + d) // 2
        pt = (pn + pd) // 2
        radius = gap / 2 + eta
        old = _moment(block, v, ev)
        new = _moment(block, v + t, ev, local)
        h = (ky << (2 * _BITS_LOCAL)) + 60 * (new.gradient - old.gradient)
        dh = (dky << (2 * _BITS_LOCAL)) + 60 * (old.grad_error + new.grad_error)
        _, b, _, _, theta, adj_gap = p.pair(h, dh, 2 * _BITS_LOCAL)
        dual = adj_gap + theta

        # The exact center uses the *actual* v and y. Compute a dyadic
        # approximation and bound all changes, including the old gradient.
        center = Q(_dot(y, f) + _dot(ky, t) + _dot(b, f - pt), 60 * _B**2) - Q(
            _dot(old.gradient, t), _B**4
        )
        dc = Q(
            (_inf(y) + ey) * df + ey * _l1(f) + dky * _inf(t) + df * _inf(b), 60 * _B**2
        )
        dc += Q(old.grad_error * _inf(t), _B**4)
        budget = dual * radius + dc
        delta = new.value - old.value
        err = old.value_error + new.value_error
        floor = self.base[0] + Q(delta - err, _B**4)
        upper = self.base[1] + Q(delta + err, _B**4)
        qmax = max(self.q0, Q(new.high, _B**2))
        variance = 18 * radius**2
        rem = variance * (6 * qmax + 4 * _ceil_sqrt(qmax * variance) + variance)
        below = max(Q(0), floor + 4 * (center - budget))
        above = upper + 4 * (center + budget) + rem
        stress = root_interval(below, 128)[0], root_interval(above, 128)[1]

        # Work identity C=C0+v^T D v+f_patch^T e. Use the conforming
        # floor and a verified free-patch energy ceiling.
        vv = _dot(v, f)
        dvv = (_inf(v) + ev) * df + ev * _l1(f)
        lower = Q(2 * _dot(d, f) - _dot(d, pd) - 2 * df * _inf(d), 60 * _B**2)
        roof = Q(2 * _dot(n, f) - _dot(n, pn) + 2 * df * _inf(n), 60 * _B**2) + eta**2
        work = (
            self.intact.lo[0] + Q(vv - dvv, 60 * _B**2) + lower,
            self.intact.hi[0] + Q(vv + dvv, 60 * _B**2) + roof,
        )
        _require(work[0] <= work[1] and below <= above, "inconsistent local bounds")
        return Refinement(
            cut, side, work, stress, radius, dual, center, dc, (floor, upper), qmax
        )
