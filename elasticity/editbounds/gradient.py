"""Certified intact-beam adjoint of one quarter of the fourth stress moment.

Two dyadic trial fields share one band factorization. Integer residuals and
a componentwise perturbation estimate certify the result independently of the
floating solves. See audit/GRADIENT.md for the error budget.
"""

from __future__ import annotations

from functools import lru_cache

import numpy as np
from flint import arb as Ball
from scipy.linalg import cho_solve_banded, cholesky_banded

from .binary import Uncertified, directed
from .model import QM, TETS, UNIT, Mesh, Q, dofs
from .patch import PatchAnchor
from .precision import workprec
from .quick import _assemble, _integer

_BITS = 256
_SCALE = 1 << _BITS


def _factor(A):
    """Propose corrections using the true bandwidth of the free stiffness."""
    # A is the checked integer assembly of 60 K. Its row sums fit int64
    # by the element count and coefficient bounds in quick._assemble.
    if A.dtype != np.int64 or int(abs(A).sum(axis=1).max()) >= 1 << 17:
        raise Uncertified("integer stiffness envelope")
    coo = A.tocoo()
    lower = coo.row >= coo.col
    gap = coo.row[lower] - coo.col[lower]
    band = np.zeros((int(gap.max()) + 1, A.shape[0]), order="F")
    band[gap, coo.col[lower]] = coo.data[lower]
    return cholesky_banded(band, lower=True, overwrite_ab=True)


def _trial(A, factor, rhs, extra):
    """Solve A x 2**extra ≈ rhs for integers x, returning the exact one-norm.

    x represents the displacement scaled by D = 2**_BITS. The cubic adjoint
    load has denominator D**3, so extra = 2*_BITS for that right hand side.
    """
    n = A.shape[0]
    residual = np.array(rhs, dtype=object)
    if residual.shape != (n,) or any(type(v) is not int for v in residual):
        raise Uncertified("integer right hand side required")
    x = np.zeros(n, dtype=object)
    for step in range(1, 17):
        try:
            correction = cho_solve_banded((factor, True), residual.astype(float))
        except (ValueError, OverflowError) as exc:
            raise Uncertified("floating correction out of range") from exc
        if not np.all(np.isfinite(correction)):
            raise Uncertified("nonfinite correction")
        exponent = int(np.frexp(np.max(np.abs(correction)))[1])
        shift = max(0, exponent - extra - 42)
        chunk = np.rint(np.ldexp(correction, -extra - shift))
        if np.max(np.abs(chunk)) > 2**42:
            raise Uncertified("integer correction envelope")
        delta = np.ascontiguousarray(chunk, dtype=np.int64)
        # All partial products and row sums in A @ delta have magnitude
        # < 2**59. Convert to Python integers before each left shift.
        x += delta.astype(object) << shift
        residual -= (A @ delta).astype(object) << (extra + shift)
        if shift == 0:
            total = sum(map(abs, residual))
            if total <= n << (17 + extra):
                return x.tolist(), total, step
    raise Uncertified("integer residual still too large")


@lru_cache(maxsize=1)
def _templates():
    """Local indices, sparse integer rows of H = TᵀWT, and sum |H_ij|."""
    W = QM(6, 6)
    for i in range(3):
        for j in range(3):
            W[i, j] = 1 if i == j else Q(-1, 2)
        W[3 + i, 3 + i] = 3
    result = []
    for tet, e in zip(TETS, UNIT, strict=True):
        H = e.stress.transpose() * W * e.stress
        rows = tuple(
            tuple((j, _integer(a)) for j, a in enumerate(row) if a)
            for row in H.tolist()
        )
        weight = sum(abs(a) for row in rows for _, a in row)
        result.append((dofs(tet), rows, weight))
    return tuple(result)


def _gradient(mesh, x, error):
    """Integer gradient at x and budgets for any perturbation |dx_i| <= error.

    The gradient and its one-norm budget are scaled by D**3, the maximum
    squared von Mises stress by D**2. Dropping reactions can only reduce
    the one-norm of the global error.
    """
    formulas = _templates()
    b = mesh.block
    values = [0] * b + x
    g = [0] * len(values)
    budget = qmax = 0
    for cell in range(mesh.nc):
        ids = [b + i for i in dofs(mesh.cell(cell))]
        for slots, rows, weight in formulas:
            ix = [ids[i] for i in slots]
            u = [values[i] for i in ix]
            w = [sum(a * u[j] for j, a in row) for row in rows]
            q = sum(a * t for a, t in zip(w, u, strict=True))
            if q < 0:
                raise Uncertified("negative squared stress")
            for i, h in zip(ix, w, strict=True):
                g[i] += q * h

            # Δw = H dx, Δq = 2 wᵀdx + dxᵀ H dx.
            size = sum(map(abs, w))
            dw = error * weight
            dq = error * (2 * size + dw)
            qmax = max(qmax, q + dq)
            budget += dq * size + (q + dq) * dw
    return g[b:], budget, qmax


def prepare(anchor: PatchAnchor):
    """Enclose y = K⁻¹ Σ_e q_e T_eᵀ W T_e v_e for the intact beam.

    Returns a list of Arb balls in anchor.U order (including the zero clamp)
    and JSON-compatible diagnostics. Every radius and vm2_max_upper is a
    binary64 upper bound. The existing primal is recomputed at higher precision.
    """
    if not isinstance(anchor, PatchAnchor) or type(anchor.mesh) is not Mesh:
        raise TypeError("expected a PatchAnchor on the standard intact Mesh")
    m = anchor.mesh
    if len(anchor.U) != m.block + m.n:
        raise ValueError("inconsistent anchor field length")
    A, f, _ = _assemble(m)
    factor = _factor(A)
    C2 = (90 * (6 * m.nc) ** 2) ** 2
    x, rp, psteps = _trial(A, factor, f.astype(object) << _BITS, 0)
    # ||D v - x||∞ <= C² ||D 60 f - A x||₁ / 60.
    error = (C2 * rp + 59) // 60
    g, budget, qmax = _gradient(m, x, error)
    z, ra, asteps = _trial(A, factor, [60 * t for t in g], 2 * _BITS)
    cube = _SCALE**3
    radius = Q(C2 * (ra + 60 * budget), 60 * cube)
    with workprec(max(anchor.bits, _BITS + 32)):
        y = [Ball(0) for _ in range(m.block)]
        y.extend(Ball(Q(t, _SCALE), radius) for t in z)
        if not all(t.is_finite() for t in y):
            raise Uncertified("nonfinite adjoint")
        # Include any widening by Arb itself in the public radius bound.
        upper = max(t.rad().fmpq() for t in y)
    return y, {
        "field_bits": _BITS,
        "primal_steps": psteps,
        "adjoint_steps": asteps,
        "primal_radius": directed(Q(error, _SCALE), True),
        "gradient_l1_radius": directed(Q(budget, cube), True),
        "max_radius": directed(upper, True),
        "vm2_max_upper": directed(Q(qmax, _SCALE**2), True),
    }
