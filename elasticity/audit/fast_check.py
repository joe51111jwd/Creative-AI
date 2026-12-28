"""Test the optional 48-bit fixed-point cap code with exact rationals and UBSan."""
from __future__ import annotations

from collections import Counter
from contextlib import contextmanager
from dataclasses import asdict
from fractions import Fraction as F
from hashlib import sha256
from itertools import product
from pathlib import Path
from random import Random
from tempfile import TemporaryDirectory
import ctypes as ct
import json
import math
import os
import subprocess

from .general_check import contains, fraction
from .oracle import Oracle, require
from .streams import load, raw
from editbounds.fast import FastCache, SCALE
from editbounds.model import Design, Fin, Mesh
from editbounds.verified import Uncertified

I = ct.c_int64
MIN, MAX = -(1 << 63), (1 << 63)-1
SEED = 20261228
SOURCES = ('editbounds/fast.py', 'editbounds/fast.cpp', 'audit/fast_operations.cpp')


@contextmanager
def sanitizer():
    folder = Path('audit/__pycache__').resolve()
    folder.mkdir(exist_ok=True)
    os.environ['TMPDIR'] = str(folder)
    with TemporaryDirectory(dir=folder) as tmp:
        out = Path(tmp)/'operations.so'
        subprocess.run([os.environ.get('CXX', 'c++'), '-std=c++20', '-O2', '-fPIC', '-shared',
                        '-fsanitize=undefined', '-fno-sanitize-recover=all', '-Wall', '-Wextra',
                        '-Werror', '-o', str(out), 'audit/fast_operations.cpp'], check=True)
        lib = ct.CDLL(str(out))
        calc = lib.audit_interval
        calc.argtypes = [ct.c_int, ct.POINTER(I), ct.POINTER(I)]
        calc.restype = ct.c_int
        run = lib.cap_bounds
        run.argtypes = [ct.POINTER(I), ct.c_int, ct.POINTER(ct.c_int), ct.c_int,
                        ct.POINTER(I), ct.c_int]
        run.restype = ct.c_int
        yield calc, run


def reference(op, a, b, c, d):
    if op == 0:
        lo, hi = a+c, b+d
    elif op == 1:
        lo, hi = a-d, b-c
    elif op == 2:
        vals = [F(x*y, SCALE) for x, y in product((a, b), (c, d))]
        lo, hi = math.floor(min(vals)), math.ceil(max(vals))
    elif op == 3:
        if c <= 0:
            return 2
        vals = [F(x*SCALE, y) for x, y in product((a, b), (c, d))]
        lo, hi = math.floor(min(vals)), math.ceil(max(vals))
    elif op == 4:
        lo = hi = int(F(a+b, 2))
    elif op == 5:
        lo, hi = max(a, c), min(b, d)
        if lo > hi:
            return 3
    elif op == 6:
        if c <= 0:
            return 2
        value = F(a*SCALE, c)
        lo, hi = math.floor(value), math.ceil(value)
    else:
        lo, hi = 3*a, 3*b
    if lo < MIN or hi > MAX:
        return 1
    return lo, hi


def scalar_checks(calc):
    rng = Random(SEED)
    edges = (MIN, MIN+1, -SCALE-1, -SCALE, -SCALE+1, -1, 0, 1, SCALE-1, SCALE,
             SCALE+1, MAX-1, MAX)
    pairs = [(x, y) for x, y in product(edges, repeat=2) if x <= y]
    summary = Counter()

    def check(a, b, c, d):
        data, result = (I*4)(a, b, c, d), (I*2)()
        for op in range(8):
            status = calc(op, data, result)
            expected = reference(op, a, b, c, d)
            actual = status or tuple(result)
            require(expected == actual, f'fixed arithmetic mismatch {op, a, b, c, d, expected, actual}')
            summary[('enclosed', 'range', 'pivot', 'empty')[status]] += 1

    for p, q in product(pairs, repeat=2):
        check(*p, *q)
    for _ in range(8192):
        u = [rng.randint(MIN, MAX) for _ in range(4)]
        check(*sorted(u[:2]), *sorted(u[2:]))
    return summary


def cache_pair(shape, run):
    standard = FastCache.prepare(Mesh(**shape))
    sanitized = FastCache(standard.inner, standard._data, run)
    return standard, sanitized


def compare(pair, design, truth, summary):
    answers = []
    for solver in pair:
        try:
            result = solver.fixed(design)
            kind = 'fixed'
        except Uncertified as exc:
            kind = str(exc)
            result = solver.evaluate(design)
        contains(result, truth)
        answers.append((kind, result))
    require(answers[0] == answers[1], 'optimized and sanitized results disagree')
    kind, result = answers[0]
    summary[kind] += 1
    return result


def archived(run):
    cache = cache_pair(load('exact')['mesh'], run)
    summary = Counter()
    lo_width, hi_width = float('inf'), 0.
    for item in raw('exact.jsonl.gz'):
        entry = item['design']
        design = Design(entry['height'], tuple(Fin(**v) if v else None for v in entry['fins']))
        box = compare(cache, design, tuple(map(F, item['truth'])), summary)
        width = float(fraction(box.hi[0]-box.lo[0]))
        lo_width, hi_width = min(lo_width, width), max(hi_width, width)
    require(sum(summary.values()) == load('exact')['count'], 'archive length mismatch')
    return {'counts': summary, 'minimum_work_width': lo_width, 'maximum_work_width': hi_width}


def examples():
    rng = Random(SEED)
    patterns = ((1, 1, 1), (1, 256, 1), (256, 1, 1024), (256, 256, 1024),
                (1, 1, 1024), (256, 256, 1), (128, 128, 256), (3, 255, 1023))
    for mask, height, triple in product(range(16), (1, 2, 3, 128, 254, 255, 256), patterns):
        yield 'extreme_inside', Design(height, tuple(Fin(*triple) if (1 << j) & mask else None
                                                     for j in range(4)))
    for _ in range(384):
        fins = tuple(Fin(rng.randint(1, 256), rng.randint(1, 256), rng.randint(1, 1024))
                     if rng.randrange(4) else None for _ in range(4))
        yield 'mixed_inside', Design(rng.randint(1, 256), fins)
    for v in (257, 511, 1024, 1025, 1 << 35):
        yield 'outside', Design(v, (None,)*4)
        for j in range(4):
            for triple in ((v, 1, 1), (256, v, 256), (16, 16, v+1024)):
                fins = tuple(Fin(*triple) if i == j else None for i in range(4))
                yield 'outside', Design(128, fins)


def extremes(run):
    mesh = dict(nx=2, ny=2, nz=2)
    cache, oracle = cache_pair(mesh, run), Oracle(**mesh)
    summary = {key: Counter() for key in ('extreme_inside', 'mixed_inside', 'outside')}
    for category, design in examples():
        model = oracle.build(asdict(design))
        truth = model.outputs(*model.solve())
        compare(cache, design, truth, summary[category])
    require('fixed' not in summary['outside'], 'unsupported fit into integer interface')
    return summary


def main():
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    result = {'tested_versions_sha256': {p: sha256(Path(p).read_bytes()).hexdigest()
                                         for p in SOURCES}}
    with sanitizer() as (calc, run):
        result['scalar_operations'] = scalar_checks(calc)
        result['archived'] = archived(run)
        result['boundary'] = extremes(run)
    require(all(sha256(Path(p).read_bytes()).hexdigest() == h
                for p, h in result['tested_versions_sha256'].items()), 'source changed in test')
    print(json.dumps(result, indent=2, sort_keys=True))


if __name__ == '__main__':
    main()
