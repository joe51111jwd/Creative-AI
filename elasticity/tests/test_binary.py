import math
from random import Random
import struct

from flint import fmpq as Q
import pytest

from editbounds.binary import Uncertified, directed, rational


def test_normal_subnormal_and_ties():
    rng = Random(241613)
    samples = [0, 1, 2, (1 << 52)-1, 1 << 52, (1 << 52)+1, (2047 << 52)-2]
    samples.extend((e << 52)-1 for e in range(1, 2047))
    samples.extend(rng.randrange((2047 << 52)-1) for _ in range(4096))
    for bits in samples:
        a = struct.unpack(">d", bits.to_bytes(8, "big"))[0]
        b = math.nextafter(a, math.inf)
        x, y = Q(*a.as_integer_ratio()), Q(*b.as_integer_ratio())
        assert rational(a) == x and rational(b) == y
        assert directed(x, True) == a and directed(y, False) == b
        for val in [(x+y)/2, (x+3*y)/4, (x+2*y)/3]:
            assert directed(val, False) == a
            assert directed(val, True) == b
            assert directed(-val, False) == -b
            assert directed(-val, True) == -a
    for v in [math.inf, -math.inf, math.nan]:
        with pytest.raises(ValueError):
            rational(v)
    for sign in (1, -1):
        with pytest.raises(Uncertified):
            directed(Q(sign * 2**1024), False)
