"""Probe nondefault floating-point modes in this process only.

The independent truth and comparisons use the default environment. A native
helper temporarily selects a rounding mode for the certificate call itself.
Flushing or treating subnormals as zero is outside ordinary IEEE arithmetic.
"""
from __future__ import annotations

from .brick_search import F, check, frozen
from .brick_oracle import Grid, power2
from .brick_cases import binary, wall

from collections import Counter
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
import ctypes as ct
import json
import math
import os
import subprocess

import numpy as np

ENV = r'''
#include <cfenv>
#include <xmmintrin.h>
static std::fenv_t saved;
static unsigned csr;
extern "C" int choose(int r, int mode) {
    const int rounding[4]={FE_TONEAREST, FE_DOWNWARD, FE_UPWARD, FE_TOWARDZERO};
    csr=_mm_getcsr();
    if (std::fegetenv(&saved)) return -1;
    if (std::fesetround(rounding[r])) return -1;
    unsigned next=_mm_getcsr() & ~((1u<<6)|(1u<<15));
    if (mode & 1) next |= 1u<<15;
    if (mode & 2) next |= 1u<<6;
    _mm_setcsr(next);
    return 0;
}
extern "C" int restore() {
    int err=std::fesetenv(&saved);
    _mm_setcsr(csr);
    return err;
}
'''
ROUNDING = ('nearest', 'down', 'up', 'toward_zero')
MODES = ('gradual_underflow', 'ftz', 'daz', 'ftz_daz')


def helper(tmp):
    src = Path(tmp)/'rounding.cpp'
    out = Path(tmp)/'rounding.so'
    src.write_text(ENV)
    subprocess.run(['c++', '-std=c++20', '-O2', '-shared', '-fPIC', '-o', str(out), str(src)],
                   check=True, env={**os.environ, 'TMPDIR': str(tmp)})
    env = ct.CDLL(str(out))
    env.choose.argtypes = (ct.c_int, ct.c_int)
    env.choose.restype = ct.c_int
    env.restore.argtypes = ()
    env.restore.restype = ct.c_int
    return env


def call(env, cert, v, rounding, underflow):
    try:
        check(env.choose(rounding, underflow) == 0, 'unsupported rounding mode')
        try:
            return cert.bounds(v)
        except ArithmeticError as e:
            return str(e)
    finally:
        check(env.restore() == 0, 'could not restore floating environment')


def probe(cls, env):
    c = np.ones((1, 1, 1), bool)
    h = wall(c, (0, 0))
    grid = Grid(c, h)
    stats = {m: {r: Counter() for r in ROUNDING} for m in MODES}
    examples = {}
    misses = []
    for p in (-1074, -1073, -1022, -700, -600, -559, -545, -540, -539, -538, -537,
              -536, -535, -530, -520, -515, -511, -500, -10, 0, 500, 1023):
        b = np.zeros(grid.n)
        b[-1] = math.ldexp(1., p)
        b[-4] = -math.nextafter(b[-1], 0.)
        problem = grid.exact(b)
        cert = cls(c, h, grid.unpack(b))
        proposals = {'zero': np.zeros(grid.n), 'nearest': problem.trial,
                     'reversed': -problem.trial, 'tiny': np.full(grid.n, binary(1)),
                     'large': np.full(grid.n, 1.e300)}
        for title, v in proposals.items():
            for mode, name in enumerate(MODES):
                for rnd, key in enumerate(ROUNDING):
                    result = call(env, cert, v, rnd, mode)
                    if isinstance(result, str):
                        outcome = 'refused'
                        msg = result
                    else:
                        lo, hi = result
                        if math.isfinite(lo) and F(lo) <= problem.truth and (
                                hi == math.inf or (math.isfinite(hi) and problem.truth <= F(hi))):
                            outcome, msg = 'contains', ''
                        else:
                            outcome, msg = 'missed', [lo.hex(), hi.hex()]
                    stats[name][key][outcome] += 1
                    if outcome != 'contains':
                        examples.setdefault(name+'_'+outcome, {'forcing_exponent': p, 'trial': title,
                                                               'rounding': key, 'result': msg})
                    if outcome == 'missed':
                        misses.append({'mode': name, 'forcing_exponent': p, 'trial': title,
                                       'rounding': key, 'endpoints': msg})
    return {'observations': stats, 'first_examples': examples, 'misses': misses}


def explain(cls, env):
    """Record the exact data underlying the adverse DAZ case."""
    c = np.ones((1, 1, 1), bool)
    h = wall(c, (0, 0))
    grid = Grid(c, h)
    b = np.zeros(grid.n)
    b[-1] = math.ldexp(1., -515)
    b[-4] = -math.nextafter(b[-1], 0.)
    case = grid.exact(b)
    cert = cls(c, h, grid.unpack(b))
    v = -case.trial
    q, lower, upper, _, s, _ = cert._sums(v)
    raw = power2(-2*s)*F(1872*max(0, lower, -upper)**2, 5*q)
    low, high = cert.bounds(v)
    expected = call(env, cert, v, 0, 2)
    result = {'grid': [1, 1, 1], 'held': 'all four x = 0 nodes', 'work': str(case.truth),
              'force_free_hex': [float(x).hex() for x in b],
              'trial_free_hex': [float(x).hex() for x in v],
              'raw_lower_rational': str(raw), 'gradual_bounds_hex': [low.hex(), high.hex()]}
    if isinstance(expected, str):
        result['daz_refusal'] = expected
        return result
    bad, _ = expected
    check(F(low) <= raw <= case.truth, 'wrong exact lower bound')
    try:
        check(env.choose(0, 2) == 0, 'cannot activate DAZ')
        ratio = bad.as_integer_ratio()
        runtime_sums = cert._sums(v)
    finally:
        check(env.restore() == 0, 'cannot restore environment')
    result.update({'daz_lower_hex': bad.hex(), 'daz_read_as': list(ratio),
                   'identical_integer_sums': runtime_sums == cert._sums(v),
                   'difference_in_min_subnormals': str((F(bad)-F(low))*2**1074),
                   'excess_over_truth_in_min_subnormals': str((F(bad)-case.truth)*2**1074)})
    return result


def constructor_and_judge(public, env):
    c = np.ones((1, 1, 1), bool)
    h = wall(c, (0, 0))
    f = np.zeros((*h.shape, 3))
    f[1, 0, 0, 0] = 1.
    stats = Counter()
    for mode in range(1, 4):
        for rnd in range(4):
            try:
                check(env.choose(rnd, mode) == 0, 'unsupported FP mode')
                try:
                    public.Certificate(c, h, f)
                except ArithmeticError:
                    stats['constructor_refusals'] += 1
                else:
                    raise AssertionError('unguarded public construction')
                state = {}
                result = public.judge(c, h, f, 1., state)
                check(result == (0., math.inf, 'unresolved') and
                      'gradual underflow' in state['diagnostics']['error'],
                      'judge did not fail closed')
                stats['judge_safe_refusals'] += 1
            finally:
                check(env.restore() == 0, 'cannot restore FP mode')
    return stats


def main():
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    if os.nice(0) < 19:
        os.nice(19-os.nice(0))
    with frozen() as (cls, _), TemporaryDirectory(dir=Path('audit/__pycache__').resolve()) as tmp:
        from bricks import solver as public
        env = helper(tmp)
        result = {'unprotected_frozen_core': probe(cls, env), 'replay': explain(cls, env),
                  'public_wrapper': probe(public.Certificate, env),
                  'guard_sha256': sha256(Path('bricks/solver/checked.py').read_bytes()).hexdigest(),
                  'guard': constructor_and_judge(public, env)}
        for name, rows in result['public_wrapper']['observations'].items():
            outcome = 'contains' if name == MODES[0] else 'refused'
            check(all(r == {outcome: 110} for r in rows.values()), 'unexpected guarded outcome')
    print(json.dumps(result, indent=2))


if __name__ == '__main__':
    main()
