"""High-accuracy reference solves, never used by the timed judge."""

from contextlib import contextmanager

import numpy as np
import pyamg
from scipy.sparse.linalg import cg, splu

from .fem import SCALE, assemble, assemble_integer, rigid_modes


@contextmanager
def reproducible_amg():
    """PyAMG seeds the smoother's spectral estimate via NumPy's legacy RNG."""
    state = np.random.get_state()
    try:
        np.random.seed(0)
        yield
    finally:
        np.random.set_state(state)


def preconditioner(K, free, shape):
    with reproducible_amg():
        hierarchy = pyamg.smoothed_aggregation_solver(K, B=rigid_modes(free, shape))
    return hierarchy.aspreconditioner(cycle="V")


def _refine(Ki, f, solve, *, field=False):
    """Correct roundoff against the integer matrix and check actual residual.

    Store the accumulated displacement in extended precision, but perform
    each solve (including every defect correction) in binary64.
    """
    b = f.astype(np.longdouble)
    target = np.linalg.norm(b)
    r, u = b, np.zeros_like(b)
    for _ in range(5):
        u += solve(r.astype(np.float64))
        r = b - (Ki @ u) / SCALE
        rel = float(np.linalg.norm(r) / target)
        if rel <= 1e-12:
            break
    C = float(b @ u)
    if not (rel <= 1e-10 and np.isfinite(C) and C > 0):
        raise ArithmeticError(f"inaccurate solve, relative residual {rel}, compliance {C}")
    return (C, rel, u) if field else (C, rel)


def _direct(Ki, f, *, field=False):
    # MMD_AT_PLUS_A exploits the symmetric pattern. No pivot threshold is
    # required here because the constrained stiffness is positive definite.
    lu = splu(
        Ki.astype(np.float64).tocsc(),
        permc_spec="MMD_AT_PLUS_A",
        diag_pivot_thresh=0,
        options={"SymmetricMode": True},
    )
    return _refine(Ki, f, lambda r: lu.solve(r * SCALE), field=field)


def solve_reference(cubes, held, force):
    """Full solve from zero twice, with independently assembled matrices."""
    Ki, f, free = assemble_integer(cubes, held, force)
    C, rel = _direct(Ki, f)
    K, b, nodes = assemble(cubes, held, force)
    if not (np.array_equal(f, b) and np.array_equal(nodes, free)):
        raise ArithmeticError("free-node ordering mismatch")
    M = preconditioner(K, free, held.shape)
    steps = 0

    def count(_):
        nonlocal steps
        steps += 1

    def pcg(rhs):
        x, info = cg(K, rhs, M=M, rtol=2e-12, atol=0.0, maxiter=2500, callback=count)
        if info != 0:
            raise ArithmeticError(f"PyAMG-PCG failed to converge ({info})")
        return x

    C_pcg, rel_pcg = _refine(Ki, f, pcg)
    if abs(C_pcg / C - 1) > 1e-8:
        raise ArithmeticError(f"reference solves disagree, {C = } and {C_pcg = }")
    return {
        "C": C,
        "C_pcg": C_pcg,
        "relres": rel,
        "relres_pcg": rel_pcg,
        "ndof": len(f),
        "pcg_steps": steps,
    }
