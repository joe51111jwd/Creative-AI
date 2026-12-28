"""Optional checked fixed-point accelerator for the benchmark's editable cap.

The ordinary Python + Arb path remains the generic implementation. This path
reduces its cache once and certifies every online scalar operation on integers.
C++20 and __int128 are required only for this optional acceleration.
"""

from __future__ import annotations

import ctypes as ct
import os
import subprocess
from dataclasses import dataclass
from functools import lru_cache
from itertools import combinations_with_replacement
from pathlib import Path
from tempfile import TemporaryDirectory

from flint import arb as Ball
from flint import arb_mat as Mat

from .model import ANCHOR, EPS, Design, Mesh, Q
from .precision import workprec
from .verified import Bounds, Cache, Uncertified, fourth_root, upper_pairs

SCALE = 1 << 48
INPUTS = 4030
_I64 = ct.c_int64
_I32 = ct.c_int32


@lru_cache(maxsize=1)
def compile_kernel():
    """One-time compile and load, with no dependency on previously built objects."""
    src = Path(__file__).with_suffix(".cpp")
    with TemporaryDirectory(prefix="local-edit-") as d:
        library = Path(d) / "cap.so"
        subprocess.run(
            [
                os.environ.get("CXX", "c++"),
                "-std=c++20",
                "-O3",
                "-shared",
                "-fPIC",
                "-Wall",
                "-Wextra",
                "-Werror",
                str(src),
                "-o",
                str(library),
            ],
            check=True,
        )
        lib = ct.CDLL(str(library))
        run = lib.cap_bounds
        run.argtypes = [
            ct.POINTER(_I64),
            _I32,
            ct.POINTER(_I32),
            _I32,
            ct.POINTER(_I64),
            _I32,
        ]
        run.restype = _I32
        return run


def _encode(v):
    if not v.is_finite():
        raise Uncertified("cache contains a nonfinite value")
    a = int((v.lower().fmpq() * SCALE).floor())
    b = int((v.upper().fmpq() * SCALE).ceil())
    if not -(1 << 63) <= a <= b < (1 << 63):
        raise Uncertified("cache range exceeded")
    return a, b


def _quartic(cache, center):
    """Shift the trace origin, then combine all 4! permutations of each monomial."""
    pairs = upper_pairs(13)
    column = {ij: k for k, ij in enumerate(pairs)}
    W = Mat(91, 91)
    # mon([1, center+t]) = W * mon([1,t]).
    for k, (i, j) in enumerate(pairs):
        W[k, k] = 1
        if i:
            W[k, column[0, j]] += center[i - 1]
        if j:
            W[k, column[0, i]] += center[j - 1]
        if i and j:
            W[k, 0] += center[i - 1] * center[j - 1]
    H = W.transpose() * (cache.G * W)
    monomials = dict.fromkeys(combinations_with_replacement(range(13), 4), Ball(0))
    for i, a in enumerate(pairs):
        for j, b in enumerate(pairs):
            key = tuple(sorted(a + b))
            monomials[key] = monomials[key] + H[i, j]
    return list(monomials.values())


def parameters(design):
    if not isinstance(design, Design):
        raise TypeError("expected a validated cap Design")
    v = [design.height]
    for fin in design.fins:
        v.extend((0, 0, 0) if fin is None else (fin.depth, fin.offset, fin.shear))
    if len(v) != 13 or any(type(x) is not int or not 0 <= x <= 1024 for x in v):
        raise Uncertified("unsupported cap parameters")
    return (_I32 * 13)(*v)


def _fixed(kernel, data, bits, design):
    out = (_I64 * 8)()
    status = kernel(data, INPUTS, parameters(design), 13, out, 8)
    if status:
        reason = {
            1: "fixed-point range",
            2: "unresolved pivot",
            3: "empty intersection",
            4: "unsupported geometry",
        }.get(status, "kernel failure")
        raise Uncertified(reason)
    with workprec(bits):
        lo = [Q(x, SCALE) for x in out[::2]]
        hi = [Q(x, SCALE) for x in out[1::2]]
        # The real unregularized moment is nonnegative. Zero is valid as
        # an improved lower endpoint if interval cancellation made it negative.
        if hi[-1] < 0:
            raise Uncertified("negative stress upper endpoint")
        lo[-1] = fourth_root(Ball(EPS**4 + max(Q(0), lo[-1]))).lower().fmpq()
        hi[-1] = fourth_root(Ball(EPS**4 + hi[-1])).upper().fmpq()
        return Bounds(tuple(lo), tuple(hi))


@dataclass(slots=True)
class FastCache:
    inner: Cache
    _data: object
    _run: object

    @classmethod
    def from_cache(cls, cache):
        kernel = compile_kernel()
        with workprec(cache.bits):
            u, _, _ = cache._local(ANCHOR)
            # Any exact center is valid. Use a nearby multiple of 2^-24.
            center = [
                Ball(Q((u[i, 0].mid().fmpq() * (1 << 24)).floor(), 1 << 24))
                for i in range(12)
            ]
            coeffs = _quartic(cache, center)
            numbers = (
                *cache.S.entries(),
                *cache.b.entries(),
                cache.c0,
                *cache.points.entries(),
                *center,
                *coeffs,
            )
            data = [x for v in numbers for x in _encode(v)]
            if len(data) != INPUTS:
                raise Uncertified("wrong cache dimension")
            return cls(cache, (_I64 * INPUTS)(*data), kernel)

    @classmethod
    def prepare(cls, mesh: Mesh, bits=160):
        return cls.from_cache(Cache.prepare(mesh, bits))

    def fixed(self, design: Design) -> Bounds:
        return _fixed(self._run, self._data, self.inner.bits, design)

    def evaluate(self, design: Design) -> Bounds:
        """Fall back to the high-precision local calculation on range or pivot failure."""
        try:
            return self.fixed(design)
        except Uncertified as err:
            if str(err) in (
                "fixed-point range",
                "unresolved pivot",
                "unsupported geometry",
                "unsupported cap parameters",
            ):
                return self.inner.evaluate(design)
            raise
