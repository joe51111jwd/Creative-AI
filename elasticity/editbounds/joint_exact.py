"""Strict work improvement under one closed, signed linear constraint.

The model is the family of supported PSD exterior completions in envelope.md.
Use prepare with the original patch inputs. Marginal intervals alone lose
endpoint attainability and the correlation of unbounded work with the probe.
See audit/JOINT.md for the projected inequalities and strict tangencies.
"""

from __future__ import annotations

from dataclasses import dataclass, field, replace
from operator import index

from .binary import Uncertified, rational
from .envelope import _append, _column, _dot, _psd
from .model import QM, Q

_ZERO = Q(0)


def _open(left, square):
    """Does left < sqrt(square)? Distinguish strict separation and equality."""
    if left < 0:
        return "retain"
    diff = left * left - square
    if diff == 0:
        return "tangent"
    return "retain" if diff < 0 else "joint"


@dataclass(frozen=True, slots=True)
class SignedRule:
    """Prepared for a particular signed probe. Construct via prepare(...).signed().

    gamma and eta are the work and signed response offsets. For finite work
    a is its span, h the endpoint shift, and b the squared probe seminorm.
    For parabolic sections a is absent and h denotes the slope k.
    The endpoint flag records attainability of the finite work maximum
    for a prepared model. It is false for unbounded work. It does not
    address attainment of the marginal signed extrema.
    """

    shape: str
    gamma: Q
    eta: Q
    a: Q | None
    h: Q = _ZERO
    b: Q = _ZERO
    D: Q = _ZERO
    endpoint: bool = False

    _ab: Q = field(init=False, repr=False, default=_ZERO)
    _center2: Q = field(init=False, repr=False, default=_ZERO)
    _upper: Q = field(init=False, repr=False, default=_ZERO)
    _cut: Q = field(init=False, repr=False, default=_ZERO)

    def __post_init__(self):
        # Normalize even manually supplied integers before checking a shape.
        for name in ("gamma", "eta", "h", "b", "D", "a"):
            if name != "a" or self.a is not None:
                object.__setattr__(self, name, rational(getattr(self, name)))
        a, h, b = self.a, self.h, self.b
        if self.gamma < 0 or b < 0 or self.D < 0 or (a is not None and a < 0):
            raise ValueError("negative work or Gram coefficient")
        if type(self.endpoint) is not bool:
            raise TypeError("attainability flag must be boolean")
        if self.shape in ("constant", "free"):
            if h or b or self.D or (self.shape == "free" and a == 0):
                raise ValueError("invalid constant or unconstrained section")
        elif a is None:
            if self.D or not (
                (self.shape == "parabola" and b > 0)
                or (self.shape == "line" and b == 0 and h != 0)
            ):
                raise ValueError("invalid unbounded section")
        elif (
            not a
            or self.D != a * b - h * h
            or not (
                (self.shape == "ellipse" and self.D > 0)
                or (self.shape == "line" and self.D == 0 and h != 0)
            )
        ):
            raise ValueError("invalid finite section")
        if self.shape == "ellipse":
            object.__setattr__(self, "_ab", a * b)
            object.__setattr__(self, "_center2", h + 2 * self.eta)
            object.__setattr__(self, "_upper", self.gamma + a)
            object.__setattr__(self, "_cut", a * h * abs(h) / b)

    def possible(self, best, limit):
        """True iff one supported completion has work < best and reading <= limit."""
        return self.reason(best, limit) == "retain"

    def reason(self, best, limit):
        """Return retain, work, point, joint or tangent. Inputs must be finite.

        Retain means existence in the completion model only. A tangent rejection
        includes failure of a strict inequality or an unattainable endpoint.
        """
        best, limit = rational(best), rational(limit)
        if best <= self.gamma:
            return "work"
        if self.shape == "free":
            return "retain"
        if self.shape == "constant":
            return "retain" if limit >= self.eta else "point"
        a, h, b = self.a, self.h, self.b
        if self.shape == "line":
            if h > 0:
                if limit == self.eta:
                    return "tangent"
                return "retain" if limit > self.eta else "point"
            if limit >= self.eta:
                return "retain"
            T = best - self.gamma
            Z = limit - self.eta
            if a is not None:
                if Z < h:
                    return "point"
                if T > a:
                    return "retain" if Z > h or self.endpoint else "tangent"
                Z *= a
            gap = Z - h * T
            if gap == 0:
                return "tangent"
            return "retain" if gap > 0 else "joint"
        # A nondegenerate ellipse/parabola goes strictly below its old-ray
        # reading for sufficiently small positive t.
        if limit >= self.eta:
            return "retain"
        if self.shape == "parabola":
            Z = limit - self.eta
            if h > 0:
                m = 4 * h * Z + b
                if m <= 0:
                    return "point" if m < 0 else "tangent"
            T = best - self.gamma
            if h > 0 and 4 * h * h * T >= b:
                return "retain"
            return _open(h * T - Z, b * T)
        if self.shape != "ellipse" or a is None:
            raise ValueError("unknown section")
        m = self._center2 - 2 * limit
        if m > 0:
            squared = m * m
            if squared >= self._ab:
                return "point" if squared > self._ab else "tangent"
        if best >= self._upper:
            return "retain"
        T = best - self.gamma
        # The unconstrained minimizer t* lies beyond T precisely when
        # (a - 2T) sqrt(ab) > a h. Use the increasing map x -> x abs(x).
        n = a - 2 * T
        if n * abs(n) <= self._cut:
            return "retain"
        return _open(h * T - a * (limit - self.eta), self.D * T * (a - T))


@dataclass(frozen=True, slots=True)
class Prepared:
    """Reuse all matrix calculations for either sign and many thresholds."""

    gamma: Q
    points: tuple[SignedRule, ...]

    def signed(self, point=0, sign=1):
        """Choose a probe and apply sign to the reading, never to the limit."""
        j, sgn = index(point), index(sign)
        if not 0 <= j < len(self.points):
            raise IndexError("invalid observation number")
        if sgn not in (-1, 1):
            raise ValueError("sign must be -1 or 1")
        rule = self.points[j]
        return rule if sgn == 1 else replace(rule, h=-rule.h, eta=-rule.eta)

    def possible(self, best, *, point=0, limit, sign=1):
        return self.signed(point, sign).possible(best, limit)


def _reduce(H, rhs):
    """One exact row reduction for all solves, null obstructions and kernels."""
    n, k = H.nrows(), len(rhs)
    rows = QM(
        n,
        n + k,
        [
            v
            for i in range(n)
            for v in [*(H[i, j] for j in range(n)), *(b[i, 0] for b in rhs)]
        ],
    )
    echelon, rank = rows.rref()
    pivot = []
    for i in range(rank):
        j = next((j for j in range(n) if echelon[i, j]), None)
        if j is None:
            break
        pivot.append(j)
    free = sorted(set(range(n)) - set(pivot))
    null = QM(n, len(free))
    for j, s in enumerate(free):
        null[s, j] = 1
        for i, t in enumerate(pivot):
            null[t, j] = -echelon[i, s]
    X = []
    for j in range(k):
        y = QM(n, 1)
        for i, t in enumerate(pivot):
            y[t, 0] = echelon[i, n + j]
        X.append(y)
    # The same combinations of all RHS that annihilate these tails
    # are the compatible combinations. X solves those combinations.
    tails = [
        tuple(echelon[i, n + j] for i in range(len(pivot), rank)) for j in range(k)
    ]
    return X, tails, null


def _side(gamma, eta, r, q, u, y, r_bad, q_bad):
    # Unbounded work. Check whether q-k*r annihilates the entire kernel.
    i = next(i for i, value in enumerate(r_bad) if value)
    k = q_bad[i] / r_bad[i]
    if any(a * k != b for a, b in zip(r_bad, q_bad, strict=True)):
        return SignedRule("free", gamma, eta, None)
    b = _dot(q - r * k, y - u * k)
    if b < 0:
        raise Uncertified("negative projected norm")
    shape = "parabola" if b else ("line" if k else "constant")
    return SignedRule(shape, gamma, eta, None, k, b)


def prepare(P, Qnew, v, f, work, delta=None, probes=(), *, outside=False):
    """Precompute exact one-probe tests. Same input contract as envelope().

    Require common free coordinates, supported actual old and new systems,
    exact old local displacement/load restrictions and global old work.
    Include the load change and every probe in the local coordinates. Set
    outside exactly when an old applied load is nonzero elsewhere. Use flat
    vectors for the local data and a sequence of flat rows for probes.
    """
    if type(outside) is not bool or not isinstance(P, QM):
        raise TypeError("outside must be bool and P an fmpq_mat")
    n = P.nrows()
    _psd(P, n)
    _psd(Qnew, n)
    v, f = _column(v, n), _column(f, n)
    change = QM(n, 1) if delta is None else _column(delta, n)
    gs = [_column(g, n) for g in probes]
    old = rational(work)
    if old < 0 or (not old and (outside or any(v.entries()) or any(f.entries()))):
        raise ValueError("inconsistent old work")
    if not outside and old != _dot(v, f):
        raise ValueError("missing old force or inconsistent work")
    pv = P * v
    w = f - pv
    d = old - _dot(v, pv)
    if d < 0 or (not d and (outside or any(w.entries()))):
        raise ValueError("inconsistent exterior action")
    if outside:
        # The compressed old minimum is diag(P,d) as well as the new
        # diag(Qnew,d). Both use S x = (x_I, w^T x/d).
        B, H = QM(n + 1, n + 1), QM(n + 1, n + 1)
        for i in range(n):
            for j in range(n):
                B[i, j], H[i, j] = P[i, j], Qnew[i, j]
        B[n, n] = H[n, n] = d
        V, F0, F = _append(v, 1), _append(pv, d), _append(pv + change, d)
        gs = [_append(g, 0) for g in gs]
    else:
        E = w * w.transpose() * (1 / d) if d else QM(n, n)
        B, H = P + E, Qnew + E
        V, F0, F = v, f, f + change
    hv = H * V
    beta = _dot(V, hv)
    if old and not beta:
        raise Uncertified("old solution is a nonzero free mode after editing")
    fv = _dot(V, F)
    s = fv / beta if beta else Q(0)
    gamma = s * fv
    r = F - hv * s
    vg = [_dot(V, g) for g in gs]
    qs = [g - hv * (t / beta) if beta else g for g, t in zip(gs, vg, strict=True)]
    if not any(r.entries()):
        return Prepared(
            gamma,
            tuple(
                SignedRule("constant", gamma, t * s, Q(0), endpoint=True) for t in vg
            ),
        )

    (u, *ys), (ru, *qy), null = _reduce(H, [r, *qs])
    if any(ru):
        return Prepared(
            gamma,
            tuple(
                _side(gamma, s * t, r, q, u, y, ru, tail)
                for t, q, y, tail in zip(vg, qs, ys, qy, strict=True)
            ),
        )
    a = _dot(r, u)
    if a <= 0:
        raise Uncertified("nonpositive relaxed work span")
    # Upper work can occur iff some u+n (Hn=0) adds an independent
    # direction in the old minimum stiffness seminorm modulo V.
    Bp = B - F0 * F0.transpose() * (1 / old) if old else B
    endpoint = any((Bp * u).entries()) or any((Bp * null).entries())
    rules = []
    for t, q, y, tail in zip(vg, qs, ys, qy, strict=True):
        eta = t * s
        if any(tail):
            rules.append(SignedRule("free", gamma, eta, a, endpoint=endpoint))
            continue
        h, b = _dot(q, u), _dot(q, y)
        D = a * b - h * h
        if D < 0:
            raise Uncertified("negative Gram determinant")
        shape = "ellipse" if D else ("line" if h else "constant")
        rules.append(SignedRule(shape, gamma, eta, a, h, b, D, endpoint))
    return Prepared(gamma, tuple(rules))
