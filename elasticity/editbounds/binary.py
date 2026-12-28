"""Exact conversion between rational values and IEEE-754 binary64 bit patterns."""

from __future__ import annotations

import struct
from fractions import Fraction
from numbers import Integral
from operator import index

from flint import fmpq as Q


class Uncertified(ArithmeticError):
    """A proof failed. Never use the candidate to prune in this state."""


def rational(value):
    """Read a float as its stored value. No arithmetic on tiny floats is needed."""
    if isinstance(value, Q):
        return value
    if isinstance(value, Integral):
        # Never let a NumPy byte participate in rational arithmetic.
        return Q(index(value))
    if isinstance(value, float):
        raw = int.from_bytes(struct.pack(">d", value), "big")
        sign = raw >> 63
        exponent = (raw >> 52) & 2047
        mantissa = raw & ((1 << 52) - 1)
        if exponent == 2047:
            raise ValueError("input must be finite")
        if exponent:
            mantissa += 1 << 52
        shift = max(exponent, 1) - 1075
        return Q(
            (-mantissa if sign else mantissa) << max(shift, 0), 1 << max(-shift, 0)
        )
    v = Fraction(value)
    return Q(index(v.numerator), index(v.denominator))


def directed(value, upper):
    """Return the outward binary64 neighbor or refuse overflow.

    For 2^e <= |x| < 2^(e+1) the spacing is 2^max(e-52,-1074).
    Divide integers in units of that spacing and direct the remainder.
    A carry to the next binade is included in the unsigned encoding.
    """
    q = rational(value)
    p, d = int(q.p), int(q.q)
    if not p:
        return 0.0
    n = abs(p)
    e = n.bit_length() - d.bit_length()
    if n << max(-e, 0) < d << max(e, 0):
        e -= 1
    if e > 1023:
        raise Uncertified("binary64 endpoint overflow")
    step = max(e - 52, -1074)
    m, rem = divmod(n << max(-step, 0), d << max(step, 0))
    if rem and bool(upper) != (p < 0):
        m += 1
    # The hidden leading bit of m increments this exponent field by one.
    bits = (max(e + 1022, 0) << 52) + m
    if bits >= 2047 << 52:
        raise Uncertified("binary64 endpoint overflow")
    bits |= int(p < 0) << 63
    return struct.unpack(">d", bits.to_bytes(8, "big"))[0]
