"""Sharp marginal bounds given one old displacement and arbitrary PSD exterior.

Both true global systems must be supported on the same free coordinates.
The old field, loads, work, patches and outside flag must be exact. A finite
answer does not certify support. The algorithm uses no exterior matrix data.
See envelope.md for the relaxation, sharpness proof and scope of the stress
bound. This implementation uses rational arithmetic, including all rank tests.
"""

from __future__ import annotations

from dataclasses import dataclass

from .binary import Uncertified, rational
from .model import EPS, QM, Q, select
from .singular import NoEquilibrium, _solutions, root_interval


@dataclass(frozen=True)
class Range:
    """[left - sqrt(radius2), right + sqrt(radius2)]. None means infinite."""

    left: Q | None
    right: Q | None
    radius2: Q = Q(0)

    def interval(self, bits=128):
        """Enclose both ends by rounding just the radical upwards."""
        radius = root_interval(self.radius2**2, bits)[1]
        return (
            None if self.left is None else self.left - radius,
            None if self.right is None else self.right + radius,
        )

    def contains(self, value):
        """Exact membership test for a rational reading, no radical rounding."""
        y = rational(value)
        return (
            self.left is None or y >= self.left or (self.left - y) ** 2 <= self.radius2
        ) and (
            self.right is None
            or y <= self.right
            or (self.right - y) ** 2 <= self.radius2
        )


@dataclass(frozen=True)
class Envelope:
    compliance: Range
    points: tuple[Range, ...]
    local_midpoint: tuple[Q, ...] | None
    exterior_factor: Q | None

    def stress(
        self, exterior_old_moment, local_midpoint_moment, constant, *, eps=EPS, bits=128
    ):
        """Bounds for the fourth root of eps^4 + sum VM^4 (affine tetrahedra).

        The two moments are *unregularized*, for the unchanged exterior at
        the old solution and the edited patch at local_midpoint. Supply an
        upper bound on max 3*mu/volume over ALL active elements after editing.
        This assumes linear homogeneous stress maps and those exact data.
        """
        eps = rational(eps)
        if eps < 0:
            raise ValueError("negative regularizer")
        if self.compliance.right is None:
            return eps, None
        ext, loc, c = map(
            rational, (exterior_old_moment, local_midpoint_moment, constant)
        )
        if min(ext, loc, c) < 0:
            raise ValueError("moments and constant must be nonnegative")
        center4 = eps**4 + self.exterior_factor**4 * ext + loc
        lo, hi = root_interval(center4, bits)
        a = self.compliance.right - self.compliance.left
        width = root_interval((c * a / 4) ** 2, bits)[1]
        # An independent work bound can improve on the upper triangle bound.
        cap = root_interval(eps**4 + (c * self.compliance.right) ** 2, bits)[1]
        low, high = max(eps, lo - width), min(cap, hi + width)
        if low > high:
            raise Uncertified("inconsistent stress data or material constant")
        return low, high


def _psd(A, n):
    if not isinstance(A, QM) or A.nrows() != n or A.ncols() != n or A != A.transpose():
        raise ValueError("expected symmetric fmpq_mat of the local size")
    # Eigenvalues are real. det(t I + A) has nonnegative coefficients
    # iff no eigenvalue is negative (else t = -lambda is a positive root).
    if any(a < 0 for a in (-A).charpoly()):
        raise ValueError("indefinite local stiffness")


def _column(x, n):
    values = list(map(rational, x))
    if len(values) != n:
        raise ValueError("local vector length")
    return QM(n, 1, values)


def _dot(x, y):
    return (x.transpose() * y)[0, 0]


def _solution(A, b):
    """Return one solution, or an explicit incompatible kernel vector."""
    n = A.nrows()
    try:
        return _solutions(A, b, "minimum part", range(n))[0], None
    except NoEquilibrium as exc:
        return None, QM(n, 1, [exc.mode[i] for i in range(n)])


def _append(x, value):
    return QM(x.nrows() + 1, 1, [*x.entries(), value])


def envelope(P, Qnew, v, f, work, delta=None, probes=(), *, outside=False):
    """Use local data and old global work only. Return sharp closed ranges.

    P and Qnew are the old and new local PSD matrices, on a common index
    set I. Include the support of the load CHANGE and all probes in I. The
    vectors v, f are restrictions of the old global solution and load to I.
    work is the OLD GLOBAL compliance f^T v. The Boolean outside must be
    true exactly when some old applied load lies outside I. Rows of probes
    and delta are flat local vectors. Both old and new total stiffnesses must
    be positive definite. See editbounds.singular for unsupported systems.

    Sharpness is over all abstract PSD exterior matrices consistent with
    the old observations. The extrema need not themselves be attained.
    """
    if type(outside) is not bool or not isinstance(P, QM):
        raise TypeError("outside must be bool and P an fmpq_mat")
    n = P.nrows()
    _psd(P, n)
    _psd(Qnew, n)
    v, f = _column(v, n), _column(f, n)
    df = QM(n, 1) if delta is None else _column(delta, n)
    measurements = [_column(row, n) for row in probes]
    old = rational(work)
    if old < 0 or (old == 0 and (outside or any(v.entries()) or any(f.entries()))):
        raise ValueError("inconsistent old work")
    if not outside and old != _dot(v, f):
        raise ValueError("missing load outside or inconsistent old work")
    pv = P * v
    w = f - pv
    d = old - _dot(v, pv)
    if d < 0 or (d == 0 and (outside or any(w.entries()))):
        raise ValueError("incompatible old exterior energy and action")
    if outside:
        # The final coordinate of S x is the exterior work w^T x / d.
        H = QM(n + 1, n + 1)
        for i in range(n):
            for j in range(n):
                H[i, j] = Qnew[i, j]
        H[n, n] = d
        V = _append(v, 1)
        F = _append(pv + df, d)
        measurements = [_append(g, 0) for g in measurements]
    else:
        H = Qnew + w * w.transpose() * (1 / d) if d else Qnew
        V, F = v, f + df
    hv = H * V
    beta = _dot(V, hv)
    if beta == 0 and old:
        raise Uncertified("new system has the old solution as a nonzero free mode")
    vf = _dot(V, F)
    s = vf / beta if beta else Q(0)
    r = F - hv * s
    gamma = s * vf
    u, z = _solution(H, r)
    points = []
    a = _dot(u, r) if u is not None else None
    for g in measurements:
        vg = _dot(V, g)
        base = s * vg
        q = g - hv * (vg / beta) if beta else g
        if a == 0 or not any(q.entries()):
            points.append(Range(base, base))
        elif a is not None:
            y, _ = _solution(H, q)
            if y is None:
                points.append(Range(None, None))
            else:
                mid = base + _dot(u, q) / 2
                points.append(Range(mid, mid, a * _dot(y, q) / 4))
        else:
            k = _dot(z, q) / _dot(z, r)
            p = q - r * k
            y, _ = _solution(H, p)
            if y is None or not k:
                points.append(Range(None, None))
            else:
                bound = base - _dot(y, p) / (4 * k)
                points.append(Range(bound, None) if k > 0 else Range(None, bound))
    if a is None:
        return Envelope(Range(gamma, None), tuple(points), None, None)
    local = select(u, range(n), (0,))
    mid = v * s + local * Q(1, 2)
    factor = u[n, 0] if outside else (_dot(w, u) / d if d else Q(0))
    return Envelope(
        Range(gamma, gamma + a), tuple(points), tuple(mid.entries()), s + factor / 2
    )
