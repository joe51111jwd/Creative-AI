"""Outward-rounded bounds for unit-brick compliance."""

import ctypes as ct
import math
import sys
from weakref import finalize

import numpy as np

from .native import library


def _outward(num, den, upper):
    """Round a nonnegative integer ratio, then verify in exact arithmetic."""
    if num < 0 or den <= 0:
        raise ArithmeticError("invalid certificate ratio")
    if not num:
        return 0.0
    try:
        result = num / den
    except OverflowError:
        result = math.inf
    if math.isinf(result):
        return math.inf if upper else sys.float_info.max
    a, b = result.as_integer_ratio()
    diff = a * den - b * num
    if diff < 0 and upper:
        result = math.nextafter(result, math.inf)
    elif diff > 0 and not upper:
        result = math.nextafter(result, -math.inf)
    if math.isfinite(result):
        a, b = result.as_integer_ratio()
        diff = a * den - b * num
        if (upper and diff < 0) or (not upper and diff > 0):
            raise ArithmeticError("outward rounding failed")
    return result


def _decode(out):
    def signed(i):
        a = out[i] + (out[i + 1] << 64)
        return a - (1 << 128) if a >> 127 else a

    return signed(0), signed(2), signed(4), signed(6), out[8] - 2048, out[9]


def _endpoints(sums, upper):
    q, fmin, fmax, t, s, k = sums
    if q < 0 or fmin > fmax or t < 0:
        raise ArithmeticError("invalid certificate sums")
    # Common scale 1 / (5 * d^2), with d = 2^s.
    numerator = 1 << max(-2 * s, 0)
    denominator = 5 << max(2 * s, 0)
    a = max(0, fmin, -fmax)
    lo = _outward(1872 * a * a * numerator, q * denominator, False) if q else 0.0
    if not upper:
        return lo, math.inf
    top = 1872 * (2 * fmax - q) + 78 * (t << (2 * k))
    hi = _outward(top * numerator, denominator, True)
    if lo > hi:
        raise ArithmeticError("inverted certificate")
    return lo, hi


class Certificate:
    """Precompute active free nodes and a face forest anchored at held faces.

    The input arrays are copied into private data. Displacements are interpreted
    on the ordered free nodes, with zero imposed on all held nodes.
    """

    def __init__(self, cubes, held, force):
        cubes, held, force = map(np.asarray, (cubes, held, force))
        if (
            cubes.ndim != 3
            or cubes.dtype != np.bool_
            or min(cubes.shape) < 1
            or held.shape != tuple(n + 1 for n in cubes.shape)
            or held.dtype != np.bool_
            or force.shape != (*held.shape, 3)
            or force.dtype != np.float64
        ):
            raise ValueError(
                "expected bool cubes, bool nodal held mask, float64 nodal force"
            )
        if held.size > 2**24:
            raise ValueError("unsupported grid size")
        cubes, held, force = (
            np.require(a, requirements=["C", "A"]) for a in (cubes, held, force)
        )
        self._lib = library()
        self.shape = force.shape
        n = ct.c_int()
        err = ct.create_string_buffer(256)
        self._handle = self._lib.brick_create(
            *cubes.shape,
            cubes.ctypes.data,
            held.ctypes.data,
            force.ctypes.data,
            ct.byref(n),
            err,
        )
        if not self._handle:
            raise ValueError(err.value.decode())
        self._cleanup = finalize(self, self._lib.brick_destroy, self._handle)
        self._n = n.value
        self.free = np.empty(self._n, dtype=np.int32)
        self._lib.brick_free_nodes(self._handle, self.free.ctypes.data)
        self.free.flags.writeable = False

    def _sums(self, v, upper=True):
        v = np.asarray(v, dtype=np.float64)
        if v.shape == self.shape:
            v = v.reshape(-1, 3)[self.free]
        if v.shape not in ((3 * self._n,), (self._n, 3)):
            raise ValueError(
                "expected a packed free displacement or a full nodal field"
            )
        v = np.require(v, requirements=["C", "A"])
        out = (ct.c_uint64 * 10)()
        err = ct.create_string_buffer(256)
        if self._lib.brick_certificate(
            self._handle, v.ctypes.data, int(bool(upper)), out, err
        ):
            raise ArithmeticError(err.value.decode())
        return _decode(out)

    def bounds(self, v, upper=True):
        """Enclose compliance for any trial field. Set upper=False to skip the tree sum."""
        return _endpoints(self._sums(v, upper), upper)
