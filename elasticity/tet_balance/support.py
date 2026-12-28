"""The six rigid motions and their dual force and torque constraints."""

from __future__ import annotations

from editbounds.binary import Uncertified
from editbounds.model import QM


def _wrench(xyz, dof):
    n, j = dof
    x, y, z = xyz[n]
    return ((1, 0, 0, 0, z, -y), (0, 1, 0, -z, 0, x), (0, 0, 1, y, -x, 0))[j]


def _matrix(xyz, fixed):
    R = QM(6, 6)
    for d in fixed:
        v = _wrench(xyz, d)
        for i, a in enumerate(v):
            for j, b in enumerate(v):
                R[i, j] += a * b
    return R


def stable(xyz, fixed):
    """Do these scalar constraints eliminate all six rigid motions?"""
    return len(fixed) >= 6 and _matrix(xyz, fixed).det() > 0


def _solve(xyz, fixed, row):
    b = QM(6, 1)
    for d, v in row.items():
        for i, a in enumerate(_wrench(xyz, d)):
            b[i, 0] -= a * v
    if not any(b.entries()):
        return QM(6, 1)
    R = _matrix(xyz, fixed)
    M = QM([r + [v] for r, v in zip(R.tolist(), b.entries(), strict=True)])
    T, rank = M.rref()
    y = QM(6, 1)
    for i in range(rank):
        j = next(k for k in range(7) if T[i, k])
        if j == 6:
            raise Uncertified("force or moment incompatible with supports")
        y[j, 0] = T[i, 6]
    if R * y != b:
        raise Uncertified("inconsistent reaction solve")
    return y


def _rigid(xyz, d, y):
    return sum(v * y[i, 0] for i, v in enumerate(_wrench(xyz, d)))


def reactions(xyz, fixed, row):
    """Minimum Euclidean-norm scalar reactions balancing a wrench, if possible."""
    y = _solve(xyz, fixed, row)
    return {d: _rigid(xyz, d, y) for d in fixed}


def fit(xyz, fixed, field):
    """Find a rigid shift fitting the supported values, or report incompatibility."""
    if not any(field[d] for d in fixed):
        return field
    y = _solve(xyz, fixed, {d: field[d] for d in fixed})
    shifted = {d: u + _rigid(xyz, d, y) for d, u in field.items()}
    return None if any(shifted[d] for d in fixed) else shifted
