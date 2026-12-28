"""Reference timed method. No reference values or previous-child solutions."""

from math import inf, isfinite
from time import process_time_ns

import numpy as np

from .fem import assemble
from .reference import preconditioner


def full_answer(lo, hi):
    """Compare the binary64 endpoints to the exact ratio 21/20."""
    if not 0 < lo <= hi < inf:
        return False
    a, b = float(hi).as_integer_ratio()
    c, d = float(lo).as_integer_ratio()
    return 20 * a * d <= 21 * c * b


def decision(lo, hi, limit):
    """Use only certified endpoints, including for the unrestricted seed."""
    if limit == inf:
        return "wins" if full_answer(lo, hi) else "unresolved"
    if hi < limit:
        return "wins"
    if lo >= limit:
        return "loses"
    return "unresolved"


def baseline(cubes, held, force, limit, memory=None):
    """Fresh six-mode smoothed aggregation and CG with certificate stopping.

    For diagnostics only, the optional dictionary is overwritten on every
    call. No matrix, hierarchy, seed displacement or parent data is reused.
    """
    from bricks.solver import Certificate

    if not limit > 0:
        raise ValueError("limit must be positive")
    t0 = process_time_ns()
    K, b, nodes = assemble(cubes, held, force)
    t1 = process_time_ns()
    cert = Certificate(cubes, held, force)
    if not np.array_equal(nodes, cert.free):
        raise ArithmeticError("certificate ordering mismatch")
    t2 = process_time_ns()
    M = preconditioner(K, nodes, held.shape)
    t3 = process_time_ns()
    proving, checks = 0, 0
    lo, hi, verdict = 0.0, inf, "unresolved"
    x = np.zeros_like(b)
    r = b.copy()
    previous = None
    for iteration in range(1, 2501):
        z = M @ r
        rho = float(r @ z)
        if not (rho > 0 and isfinite(rho)):
            break
        if previous is None:
            p = z
        else:
            p = z + (rho / previous) * p
        previous = rho
        Kp = K @ p
        denom = float(p @ Kp)
        if not (denom > 0 and isfinite(denom)):
            break
        step = rho / denom
        x += step * p
        r -= step * Kp
        start = process_time_ns()
        lo, hi = cert.bounds(x)
        checks += 1
        verdict = decision(lo, hi, limit)
        proving += process_time_ns() - start
        if verdict != "unresolved":
            break
    if memory is not None:
        memory.clear()
        memory.update(
            steps=iteration,
            checks=checks,
            path="smoothed-aggregation",
            assembly_ns=t1 - t0,
            certificate_setup_ns=t2 - t1,
            amg_setup_ns=t3 - t2,
            proof_ns=proving,
            cg_ns=process_time_ns() - t3 - proving,
        )
    return lo, hi, verdict
