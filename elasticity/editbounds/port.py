"""Check the exact finite-dimensional inequalities in LocalEdit.Port.guaranteed.

Only the candidate inverse and vector use numerical linear algebra. The
checker treats their binary64 entries as exact rational numbers and never
solves the full model. It accepts general linear transfers to the trace.
"""

from __future__ import annotations

from dataclasses import dataclass
from operator import index as as_index

import numpy as np

from .binary import Uncertified, rational
from .general import Region, _active, _add, _elements, _node_dofs, _row
from .model import QM, Q
from .singular import RationalExterior, root_interval
from .verified import VM, Bounds, upper_pairs


def _matrix(a, rows, cols, name):
    """Reject shape errors, including on empty systems. Snapshot the data."""
    if not isinstance(a, QM):
        raise TypeError(f"{name} must be a FLINT fmpq_mat")
    if (a.nrows(), a.ncols()) != (rows, cols):
        raise ValueError(f"expected {name} of shape {(rows, cols)}")
    return QM(a)


def _numeric(a, n, name, *, column=False):
    m = 1 if column else n
    if isinstance(a, QM):
        return _matrix(a, n, m, name)
    # dtype=object avoids first rounding rational input to binary64.
    raw = np.asarray(a, dtype=object)
    if raw.shape != (n, m) and not (column and raw.shape == (n,)):
        raise ValueError(f"wrong shape for {name}")
    return QM(n, m, [rational(x) for x in raw.flat])


def _abs(A):
    return QM(A.nrows(), A.ncols(), [abs(x) for x in A.entries()])


def _col(xs):
    data = list(xs)
    return QM(len(data), 1, data)


def _product(x, r, y, s):
    return abs(x) * s + r * (abs(y) + s)


def _quadratic(H, absolute, center, radius):
    """Value and the explicit Radius.quadratic bound at center."""
    h, d = H * center, absolute * radius
    value = (center.transpose() * h)[0, 0]
    error = sum(
        (
            _product(center[i, 0], radius[i, 0], h[i, 0], d[i, 0])
            for i in range(center.nrows())
        ),
        Q(0),
    )
    return value, error


@dataclass(frozen=True, slots=True)
class Edit:
    """Exact local data with the same orientation as LocalEdit.Port.Edit.

    R is trace by local, D local by local, g a column, q readings by local,
    and each stress sample is 6 by local in xx, yy, zz, xy, yz, zx order.
    """

    R: QM
    D: QM
    g: QM
    q: QM
    stress: tuple[QM, ...] = ()

    def __post_init__(self):
        if not all(isinstance(x, QM) for x in (self.R, self.D, self.g, self.q)):
            raise TypeError("exact edit data must be FLINT fmpq_mat matrices")
        n = self.D.nrows()
        for name, rows, cols in (
            ("R", self.R.nrows(), n),
            ("D", n, n),
            ("g", n, 1),
            ("q", self.q.nrows(), n),
        ):
            object.__setattr__(
                self, name, _matrix(getattr(self, name), rows, cols, name)
            )
        object.__setattr__(
            self, "stress", tuple(_matrix(L, 6, n, "stress") for L in self.stress)
        )

    @classmethod
    def from_region(cls, region: Region, dofs, transfer: QM, observations=()):
        """Assemble a P1 edit in an explicitly ordered set of local coordinates.

        Additional coordinates may occur only in the transfer. The caller
        specifies which local displacements are tied to the fixed exterior.
        """
        dofs = tuple(dofs)
        n = len(dofs)
        coords = _active(region)
        index = {d: i for i, d in enumerate(dofs)}
        if len(index) != n or any(axis not in (0, 1, 2) for _, axis in dofs):
            raise ValueError("need distinct scalar local coordinates")
        if region.fixed.intersection(index):
            raise ValueError("fixed local DOF included as a variable")
        if set(_node_dofs(coords)).difference(region.fixed, index):
            raise ValueError("missing local coordinate")
        D = QM(n, n)
        g = _col(_row(region.loads, index, region.fixed))
        obs = tuple(observations)
        q = QM(len(obs), n, [x for r in obs for x in _row(r, index, region.fixed)])
        stresses = []
        for ids, element in _elements(region, coords, index):
            _add(D, element.K, ids)
            L = QM(6, n)
            for i, j in enumerate(ids):
                if j is not None:
                    for a in range(6):
                        L[a, j] = element.stress[a, i]
            stresses.append(L)
        return cls(transfer, D, g, q, tuple(stresses))


@dataclass(frozen=True, slots=True)
class Trial:
    """An untrusted inverse proposal P, approximate local solution v and radii rho."""

    P: object
    v: object
    rho: object


@dataclass(frozen=True, slots=True)
class Certificate:
    """Exact endpoints and an inspectable certificate in the local dimension."""

    lo: tuple[Q, ...]
    hi: tuple[Q, ...]
    trial: Trial
    row_sums: tuple[Q, ...]
    residual: tuple[Q, ...]
    slack: tuple[Q, ...]
    moment: Q
    moment_radius: Q

    def box(self):
        return Bounds(self.lo, self.hi)


def _defect(A, f, P, v):
    """Check strict contraction even if the trial happens to solve A v = f."""
    N = -(P * A)
    for i in range(A.nrows()):
        N[i, i] += 1
    M = _abs(N)
    sums = tuple((M * _col([1] * A.nrows())).entries())
    if any(s >= 1 for s in sums):
        raise Uncertified("inverse defect row sum is at least one")
    return M, sums, _abs(P * (f - A * v))


def _ceil_grid(value, scale):
    return Q((int(value.p) * scale + int(value.q) - 1) // int(value.q), scale)


def _radii(sums, b, bits):
    """One monotone step from a uniform supersolution, rounded outwards."""
    scale = 1 << bits
    bound = max((b[i, 0] / (1 - s) for i, s in enumerate(sums)), default=Q(0))
    top = _ceil_grid(bound, scale)
    return _col(_ceil_grid(b[i, 0] + s * top, scale) for i, s in enumerate(sums))


def _guess(A, f):
    """Return untrusted binary64 inverse and solve, then snapshot their bits."""
    n = A.nrows()
    if not n:
        return QM(0, 0), QM(0, 1)
    try:
        a = np.array(A.tolist(), dtype=np.float64)
        rhs = np.column_stack([np.array(f.entries(), dtype=np.float64), np.eye(n)])
        Y = np.linalg.solve(a, rhs)
        if not np.isfinite(Y).all():
            raise Uncertified("nonfinite local proposal")
        return _numeric(Y[:, 1:], n, "P"), _numeric(Y[:, 0], n, "v", column=True)
    except (np.linalg.LinAlgError, FloatingPointError, OverflowError) as err:
        raise Uncertified("numerical local proposal failed") from err


class Port:
    """Snapshot only the trace cache from a legitimate RationalExterior.prepare.

    The nonsingular eliminated block of a positive-semidefinite rational P1
    stiffness is positive definite. Checking a proposed solve of the edited
    matrix proves algebraic uniqueness, even for a general non-PSD edit.
    """

    __slots__ = (
        "_S",
        "_b",
        "_c",
        "_eps4",
        "_gram",
        "_gram_abs",
        "_pairs",
        "_rows",
        "_rows_abs",
        "trace_dofs",
    )

    def __init__(self, prepared: RationalExterior):
        if not isinstance(prepared, RationalExterior):
            raise TypeError("expected a prepared exact rational exterior")
        if prepared.old_nullity or any(r is None for r in prepared.rows):
            raise Uncertified("eliminated exterior block is singular")
        self.trace_dofs = tuple(prepared.free)
        t = len(self.trace_dofs)
        self._pairs = upper_pairs(t + 1)
        k = len(self._pairs)
        self._S = _matrix(prepared.S, t, t, "S")
        self._b = _matrix(prepared.b, t, 1, "b")
        self._c = rational(prepared.c0)
        if any(len(r) != t + 1 for r in prepared.rows):
            raise ValueError("wrong affine observation width")
        self._rows = QM(
            len(prepared.rows), t + 1, [rational(x) for r in prepared.rows for x in r]
        )
        self._rows_abs = _abs(self._rows)
        self._gram = _matrix(prepared.gram, k, k, "packed Gram")
        self._gram_abs = _abs(self._gram)
        eps = rational(prepared.eps)
        if (
            eps <= 0
            or self._S != self._S.transpose()
            or self._gram != self._gram.transpose()
        ):
            raise Uncertified("invalid prepared data")
        self._eps4 = eps**4

    def system(self, edit: Edit):
        """Condensed matrix and column load, using only trace and local data."""
        if (
            edit.R.nrows() != len(self.trace_dofs)
            or edit.q.nrows() != self._rows.nrows()
        ):
            raise ValueError("transfer or observation count disagrees with the port")
        left = edit.R.transpose()
        return left * self._S * edit.R + edit.D, left * self._b + edit.g

    def propose(self, edit: Edit, *, P=None, v=None, radius_bits=160):
        """Generate a certificate candidate. Only check() validates its radii."""
        bits = as_index(radius_bits)
        if bits < 0:
            raise ValueError("nonnegative radius precision required")
        A, f = self.system(edit)
        n = A.nrows()
        if P is None:
            P, candidate = _guess(A, f)
        else:
            P = _numeric(P, n, "P")
            candidate = P * f
        v = candidate if v is None else _numeric(v, n, "v", column=True)
        _, sums, b = _defect(A, f, P, v)
        return Trial(P, v, _radii(sums, b, bits))

    def check(self, edit: Edit, trial: Trial, *, bits=128):
        """Verify Radius.Valid and evaluate Port.interval, without a solve."""
        # FLINT matrices are mutable even inside a frozen dataclass. The
        # same local data must drive both the residual and output evaluation.
        edit = Edit(edit.R, edit.D, edit.g, edit.q, edit.stress)
        A, f = self.system(edit)
        n = A.nrows()
        P = _numeric(trial.P, n, "P")
        v = _numeric(trial.v, n, "v", column=True)
        rho = _numeric(trial.rho, n, "rho", column=True)
        if any(x < 0 for x in rho.entries()):
            raise Uncertified("negative trial radius")
        M, sums, b = _defect(A, f, P, v)
        gap = rho - (M * rho + b)
        if any(x < 0 for x in gap.entries()):
            raise Uncertified("componentwise residual test failed")
        z = _col([1, *(edit.R * v).entries()])
        rz = _col([0, *(_abs(edit.R) * rho).entries()])
        readings = self._rows * z + edit.q * v
        dr = self._rows_abs * rz + _abs(edit.q) * rho
        work = self._c + (f.transpose() * v)[0, 0]
        dw = (_abs(f).transpose() * rho)[0, 0]
        w = _col(z[i, 0] * z[j, 0] for i, j in self._pairs)
        rw = _col(
            _product(z[i, 0], rz[i, 0], z[j, 0], rz[j, 0]) for i, j in self._pairs
        )
        moment, err = _quadratic(self._gram, self._gram_abs, w, rw)
        moment += self._eps4
        for L in edit.stress:
            q, u = _quadratic(VM, _abs(VM), L * v, _abs(L) * rho)
            moment += q * q
            err += _product(q, u, q, u)
        if moment < 0 or err < 0:
            raise Uncertified("invalid fourth moment or propagation bound")
        low = root_interval(max(Q(0), moment - err), bits)[0]
        high = root_interval(moment + err, bits)[1]
        lo = (work - dw, *(readings - dr).entries(), low)
        hi = (work + dw, *(readings + dr).entries(), high)
        if any(a > b for a, b in zip(lo, hi, strict=True)):
            raise Uncertified("inverted output interval")
        return Certificate(
            lo,
            hi,
            Trial(P, v, rho),
            sums,
            tuple(b.entries()),
            tuple(gap.entries()),
            moment,
            err,
        )

    def evaluate(self, edit: Edit, *, bits=128, radius_bits=160):
        """Generate a proposal and independently check it before returning."""
        return self.check(edit, self.propose(edit, radius_bits=radius_bits), bits=bits)
