"""Stream decisions. Numerical trial fields are untrusted certificate inputs."""

import ctypes as ct
import math
from dataclasses import dataclass
from functools import lru_cache
from time import process_time_ns

import numpy as np

from .checked import Certificate, require_gradual_underflow
from .native import build_library


@lru_cache(maxsize=1)
def _proposals():
    lib = build_library(
        "libproposal",
        ["proposal.cpp", "mesh.hpp", "twogrid.hpp", "support.hpp"],
        ["-ffp-contract=fast", "-fopenmp-simd"],
    )
    p, i, d = ct.c_void_p, ct.c_int, ct.c_double
    lib.trial_create.argtypes = (p, p, p, i, d, d, p)
    lib.trial_create.restype = p
    lib.trial_prepare.argtypes = (p, i, i, d, p)
    lib.trial_prepare.restype = i
    lib.trial_run.argtypes = (p, i, d, i, p, p)
    lib.trial_run.restype = i
    lib.trial_field.argtypes = (p, p)
    lib.trial_field.restype = None
    lib.trial_destroy.argtypes = (p,)
    lib.trial_destroy.restype = None
    return lib


@dataclass(frozen=True)
class _Parent:
    shape: tuple
    nodes: np.ndarray
    field: np.ndarray

    def inputs(self):
        ids = np.require(self.nodes, dtype=np.int32, requirements=["C", "A"])
        x = np.require(self.field, dtype=np.float64, requirements=["C", "A"])
        if ids.ndim != 1 or x.shape != (3 * len(ids),) or len(ids) > 2**20:
            raise ValueError("invalid cached trial")
        return ids, x


@dataclass(frozen=True)
class Options:
    """Proposal parameters for reproducible ablations."""

    reuse: bool = True
    screen_steps: int = 2
    split: bool = True
    stride: int = 0
    omega: float = 0.38
    off: float = 36.0
    max_steps: int = 240
    second: float = 4.0


def _decision(lo, hi, threshold):
    require_gradual_underflow()
    if threshold is None:
        if math.isfinite(hi):
            a, b = hi.as_integer_ratio()
            c, d = lo.as_integer_ratio()
            if 20 * a * d <= 21 * c * b:
                return "wins"
    else:
        p, q = threshold
        if math.isfinite(hi):
            a, b = hi.as_integer_ratio()
            if a * q < b * p:
                return "wins"
        a, b = lo.as_integer_ratio()
        if a * q >= b * p:
            return "loses"
    return "unresolved"


def solve(cubes, held, force, limit, memory, options=Options()):
    """Configurable version of judge. Only certified comparisons decide a case."""
    if memory is None:
        memory = {}
    stats = {
        "path": "unresolved",
        "steps": 0,
        "proof_ns": 0,
        "cg_ns": 0,
        "amg_setup_ns": 0,
        "assembly_ns": 0,
        "certificate_setup_ns": 0,
        "checks": 0,
        "stride": 0,
    }
    memory["diagnostics"] = stats
    lo, hi = 0.0, math.inf
    trial = None
    try:
        require_gradual_underflow()
        if not (0 <= options.screen_steps < 2**20 and 1 <= options.max_steps < 2**20):
            raise ValueError("unsupported iteration budget")
        # Keep the supplied threshold exact even if its binary64 approximation
        # used by the numerical stopping heuristic differs.
        if isinstance(limit, np.integer):
            limit = int(limit)
        if not hasattr(limit, "as_integer_ratio"):
            raise ValueError("expected a real numeric threshold")
        if limit == math.inf:
            threshold = None
        else:
            threshold = tuple(map(int, limit.as_integer_ratio()))
            if threshold[1] <= 0:
                raise ValueError("invalid threshold denominator")
        limit = float(limit)
        tic = process_time_ns()
        cert = Certificate(cubes, held, force)
        stats["certificate_setup_ns"] = process_time_ns() - tic
        lib = _proposals()
        n = cert._n
        old = memory.get("parent") if options.reuse else None
        use_old = isinstance(old, _Parent) and old.shape == cert.shape
        old_n, old_ids, old_x = 0, None, None
        if use_old:
            ids, v = old.inputs()
            old_n, old_ids, old_x = len(ids), ids.ctypes.data, v.ctypes.data
        err = ct.create_string_buffer(256)
        steps = ct.c_int()
        tic = process_time_ns()
        trial = lib.trial_create(
            cert._handle, old_ids, old_x, old_n, options.omega, options.off, err
        )
        if not trial:
            raise ArithmeticError(err.value.decode())
        stats["assembly_ns"] = process_time_ns() - tic

        def advance(count, initially):
            tic = process_time_ns()
            result = lib.trial_run(trial, count, limit, initially, ct.byref(steps), err)
            stats["cg_ns"] += process_time_ns() - tic
            stats["steps"] = steps.value
            if result < 0:
                raise ArithmeticError(err.value.decode())
            return result

        def prove(path):
            nonlocal lo, hi
            tic = process_time_ns()
            x = np.empty(3 * n, dtype=np.float64)
            lib.trial_field(trial, x.ctypes.data)
            l, h = cert.bounds(x)
            stats["checks"] += 1
            stats["proof_ns"] += process_time_ns() - tic
            lo, hi = max(lo, l), min(hi, h)
            if lo > hi:
                raise ArithmeticError("disjoint compliance certificates")
            verdict = _decision(lo, hi, threshold)
            if verdict == "wins":
                memory["parent"] = _Parent(cert.shape, cert.free, x)
            if verdict != "unresolved":
                stats["path"] = path
            return verdict

        if advance(options.screen_steps if use_old else 0, True):
            verdict = prove("screen" if steps.value else "initial")
            if verdict != "unresolved":
                return lo, hi, verdict

        h = options.stride or (
            2 if n < 1400 else 3 if n < 5500 else 4 if n < 25000 else 5
        )
        stats["stride"] = h
        tic = process_time_ns()
        if lib.trial_prepare(trial, h, options.split, options.second, err):
            raise ArithmeticError(err.value.decode())
        stats["amg_setup_ns"] = process_time_ns() - tic
        while steps.value < options.max_steps:
            result = advance(options.max_steps - steps.value, False)
            verdict = prove("two-grid")
            if verdict != "unresolved" or result != 1:
                return lo, hi, verdict
            if stats["checks"] >= 5:
                break
    except (ArithmeticError, ValueError) as exc:
        stats["error"] = str(exc)
        if lo > hi:
            lo, hi = 0.0, math.inf
    finally:
        if trial:
            lib.trial_destroy(trial)
    return lo, hi, "unresolved"


def judge(cubes, held, force, limit, memory):
    """Return (lo, hi, 'wins' | 'loses' | 'unresolved') for the given child."""
    return solve(cubes, held, force, limit, memory)
