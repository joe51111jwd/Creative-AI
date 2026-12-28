"""Refine a local residual certificate and merge the signed output rows.

The proof of the update is LocalEdit.Correction.remains_valid. Exact
affine ranges on the coordinate box are proved in LocalEdit.Signed.
Only the local model, prepared port and proposed trial enter the checker.
"""

from __future__ import annotations

from dataclasses import replace
from operator import index

from .binary import Uncertified
from .model import QM
from .port import Certificate, Edit, Port, Trial, _abs, _defect, _numeric


def correct(port: Port, edit: Edit, trial: Trial, *, steps=1, bits=128) -> Certificate:
    """Check and shrink an exact local box. With steps=0 only merge the rows.

    Each update is rational. A failed original contraction or radius test
    raises Uncertified, even if the proposal happens to be nearly exact.
    Bits controls the last fourth-root bracket, not working precision.
    """
    steps = index(steps)
    if steps < 0:
        raise ValueError("nonnegative iteration count required")
    e = Edit(edit.R, edit.D, edit.g, edit.q, edit.stress)
    if steps:
        A, f = port.system(e)
        n = A.nrows()
        P = _numeric(trial.P, n, "P")
        v = _numeric(trial.v, n, "v", column=True)
        rho = _numeric(trial.rho, n, "rho", column=True)
        T, _, b = _defect(A, f, P, v)
        if any(x < 0 for x in rho.entries()):
            raise Uncertified("negative trial radius")
        if any(x < 0 for x in (rho - T * rho - b).entries()):
            raise Uncertified("componentwise residual test failed")
        for _ in range(steps):
            v = v + P * (f - A * v)
            rho = T * rho
        trial = Trial(P, v, rho)
    checked = port.check(e, trial, bits=bits)
    # Use exactly the copied and checked witness. Merging coefficients
    # before taking absolute values preserves cancellations in R and q.
    rows = port._rows
    k, t = rows.nrows(), e.R.nrows()
    exterior = QM(k, t, [rows[i, j + 1] for i in range(k) for j in range(t)])
    merged = exterior * e.R + e.q
    dr = (_abs(merged) * checked.trial.rho).entries()
    lo, hi = list(checked.lo), list(checked.hi)
    for i, d in enumerate(dr, 1):
        center = (lo[i] + hi[i]) / 2
        if d < 0 or d > hi[i] - center:
            raise ArithmeticError("invalid merged reading radius")
        lo[i], hi[i] = center - d, center + d
    return replace(checked, lo=tuple(lo), hi=tuple(hi))

