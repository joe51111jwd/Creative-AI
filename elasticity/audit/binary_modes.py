"""Independent checks of exact bit-pattern conversion under x86 FP modes."""
from __future__ import annotations

from .brick_ieee import MODES, ROUNDING, helper
from .brick_oracle import check
from editbounds.binary import Uncertified, directed, rational

from flint import fmpq as Q
from pathlib import Path
from random import Random
from tempfile import TemporaryDirectory
import json
import os
import struct


def word(v):
    return int.from_bytes(struct.pack('>d', v), 'big')


def read(u):
    return struct.unpack('>d', u.to_bytes(8, 'big'))[0]


def cases():
    rng = Random(812647)
    starts = [0, 1, 2, 3, (1 << 52)-2, 1 << 52, (2047 << 52)-2]
    starts += [(e << 52)-1 for e in range(1, 2047)]
    starts += [rng.randrange((2047 << 52)-1) for _ in range(2048)]
    for bits in starts:
        a, b = read(bits), read(bits+1)
        x, y = Q(*a.as_integer_ratio()), Q(*b.as_integer_ratio())
        yield bits, a, b, x, y, (x+2*y)/3


def verify(samples):
    sign = 1 << 63
    for bits, a, b, x, y, q in samples:
        check(rational(a) == x and rational(b) == y, 'input conversion changed')
        check(word(directed(x, False)) == bits, 'representable floor changed')
        check(word(directed(y, True)) == bits+1, 'representable ceiling changed')
        check(word(directed(q, False)) == bits, 'wrong positive floor')
        check(word(directed(q, True)) == bits+1, 'wrong positive ceiling')
        check(word(directed(-q, False)) == sign+bits+1, 'wrong negative floor')
        check(word(directed(-q, True)) == sign+bits, 'wrong negative ceiling')
    near = Q((1 << 1024) - (1 << 971) + 1)
    for value, upper in ((near, True), (-near, False), (Q(2**1024), True), (Q(-2**1024), False)):
        try:
            directed(value, upper)
        except Uncertified:
            continue
        raise AssertionError('overflow allowed')


def main():
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    if os.nice(0) < 19:
        os.nice(19-os.nice(0))
    samples = list(cases())
    temp = Path('audit/__pycache__').resolve()
    temp.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=temp) as tmp:
        env = helper(tmp)
        for m in range(len(MODES)):
            for r in range(len(ROUNDING)):
                try:
                    check(env.choose(r, m) == 0, 'unsupported mode')
                    verify(samples)
                finally:
                    check(env.restore() == 0, 'could not restore FP mode')
    print(json.dumps({'underflow_modes': MODES, 'rounding_modes': ROUNDING,
                      'neighbor_pairs_each': len(samples), 'input_or_endpoint_checks':
                      len(MODES)*len(ROUNDING)*len(samples)*8,
                      'expected_overflow_refusals': len(MODES)*len(ROUNDING)*4,
                      'status': 'passed'}, indent=2))


if __name__ == '__main__':
    main()
