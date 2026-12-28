"""Second assembly, exact response and coefficient checks for the cap setup.

The oracle computes all 13 exterior fields as rational solutions. The quartic
uses 169 ordered quadratic terms and all 13^4 ordered quartic terms, before
sorting at the end. None of the production contraction code supplies these
coefficients.
"""
from __future__ import annotations

from collections import Counter
from contextlib import contextmanager
from dataclasses import asdict
from fractions import Fraction as F
from hashlib import sha256
from itertools import combinations_with_replacement, product
from math import lcm
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
import ctypes as ct
import json
import os
import subprocess
import warnings

import numpy as np
from flint import fmpq_mat, fmpz_mat

from editbounds import quick
from editbounds.fast import SCALE
from editbounds.model import Design, Fin, Mesh
from editbounds.verified import Uncertified
from .fast_check import examples
from .general_check import contains, fraction
from .oracle import Oracle, require
from .streams import raw

VERSIONS = ('fast.py', 'fast.cpp', 'quick.py', 'fast_setup.cpp', 'model.py')
N = 13


@contextmanager
def sanitize():
    work = Path('audit/__pycache__').resolve()
    work.mkdir(exist_ok=True)
    os.environ['TMPDIR'] = str(work)
    with TemporaryDirectory(dir=work) as temp:
        path = Path(temp)/'setup.so'
        subprocess.run([os.environ.get('CXX', 'c++'), '-std=c++20', '-shared', '-fPIC', '-O2',
                        '-Wall', '-Wextra', '-Werror', '-fsanitize=undefined',
                        '-fno-sanitize-recover=all', 'editbounds/fast_setup.cpp', '-o', str(path)],
                       check=True)
        lib = ct.CDLL(str(path))
        native = quick.compile_quick()
        for name in ('cap_contract', 'cap_bounds'):
            func = getattr(lib, name)
            func.argtypes = getattr(native, name).argtypes
            func.restype = ct.c_int
        yield lib


def assembly(shape):
    mesh, oracle = Mesh(*shape), Oracle(*shape)
    ref = oracle.build()
    require(ref.denominator == 60, 'reference model grid scale')
    K, f, _ = quick._assemble(mesh)
    require(K.shape == (mesh.n, mesh.n) and f.shape == (mesh.n,), 'shape discrepancy')
    for i, row in enumerate(ref.K):
        lower, upper = K.indptr[i], K.indptr[i+1]
        actual = dict(zip(K.indices[lower:upper].tolist(), K.data[lower:upper].tolist(), strict=True))
        require(actual == {j: value for j, value in row.items() if value},
                'stiffness assembly discrepancy')
        require(int(f[i]) == ref.f.get(i, 0), 'force assembly discrepancy')
    trace = [3*i+j for i in oracle.trace for j in range(3)]
    rest = [i for i in range(mesh.n) if i not in trace]
    A = K[rest][:, rest]
    rhs = np.column_stack((f[rest], -K[rest][:, trace].toarray()))
    return mesh, ref, rest, trace, A, rhs


def triage_integers():
    # Reproduce the values at issue without relying on platform overflow.
    shape = (12, 4, 4)
    mesh, ref, rest, trace, A, rhs = assembly(shape)
    native = 6*mesh.nc
    fields = []
    result = {}
    for typ in (int, np.int64, np.int32):
        sample = Mesh(*map(typ, shape))
        require(all(type(v) is int for v in asdict(sample).values()), 'mesh width escaped')
        fin = Fin(*map(typ, (6, 7, 8)))
        design = Design(typ(125), [fin, None, None, None])
        require(type(design.height) is int and all(type(v) is int for v in asdict(fin).values()),
                'non-integer geometry escaped')
        with warnings.catch_warnings():
            warnings.simplefilter('error')
            values, p, err, steps = quick._refine(A, rhs, typ(native))
        require(type(err) is int and type(p) is int and type(values[0, 0]) is int,
                'fixed-width budget arithmetic')
        if fields:
            require(np.array_equal(fields[0], values), 'input dtype changed the solution')
        fields.append(values)
        result[typ.__name__] = dict(steps=steps, exponent=p, err=err)
    require(len({tuple(v.values()) for v in result.values()}) == 1, 'wrong budget')
    return result


def exact_columns(ref, rest, trace):
    matrix = fmpq_mat([[ref.K[i].get(j, 0) for j in rest] for i in rest])
    target = fmpq_mat([[ref.f.get(i, 0), *(-ref.K[i].get(j, 0) for j in trace)] for i in rest])
    solved = matrix.solve(target)
    require(matrix*solved == target, 'nonzero exact exterior residual')
    den = lcm(*(int(x.q) for x in solved.entries()))
    columns = {i: [int(v.p)*(den//int(v.q)) for v in row]
               for i, row in zip(rest, solved.tolist(), strict=True)}
    for j, i in enumerate(trace):
        columns[i] = [den*int(k == j+1) for k in range(N)]
    return den, columns


def check_budget(shape, state, den, col, A, rhs, rest):
    count = 6*shape[0]*shape[1]*shape[2]
    X, p, err, steps = quick._refine(A, rhs, count)
    require((state.steps, state.exponent, fraction(state.radius)) == (steps, p, F(err, 60 << p)),
            'budget changed while building the cache')
    maxres = maxerr = 0
    for i, v in enumerate(rest):
        row = [(int(A.indices[t]), int(A.data[t])) for t in range(A.indptr[i], A.indptr[i+1])]
        for j in range(N):
            residual = (int(rhs[i, j]) << p)-sum(a*int(X[l, j]) for l, a in row)
            err_num = (col[v][j] << p)-den*int(X[i, j])
            maxerr = max(maxerr, abs(err_num))
            maxres = max(maxres, abs(residual))
    radius = (90*count*count)**2 * len(rest)*maxres
    require(radius == err, 'exact residual disagrees with reported bound')
    require(60*maxerr <= den*radius, 'response outside certified radius')
    require(radius*(1 << 56) <= (60 << p), 'stopping rule violated')
    return {'response_entries': len(rest)*N, 'exponent': p, 'max_integer_residual': maxres,
            'steps': steps, 'exact_response_denominator_bits': den.bit_length()}


def check_prefix(state, ref, den, col, trace):
    # Form the interface map directly from 60 K times the exact fields.
    S, b = [], []
    for i in trace:
        action = [sum(c*col[j][k] for j, c in ref.K[i].items()) for k in range(N)]
        S.extend(F(x, 60*den) for x in action[1:])
        b.append(F(ref.f.get(i, 0)*den-action[0], 60*den))
    c0 = F(sum(y*col[j][0] for j, y in ref.f.items()), 60*den)
    points = [F(val, den) for j in ref.observations for val in col[j]]
    require(len(S)+len(b)+len(points)+1 == 183, 'prefix length')
    for i, value in enumerate([*S, *b, c0, *points]):
        require(state._data[2*i] <= SCALE*value <= state._data[2*i+1],
                f'coefficient mismatch at packed prefix {i}')
    center = state._data[366:390:2]
    require(center == state._data[367:390:2], 'non-point center')
    return center


def twice_vm(x, y):
    # Polarization of 3 sigma:sigma - trace(sigma)^2.
    d = sum(a*b for a,b in zip(x[:3],y[:3],strict=True))
    s = sum(a*b for a,b in zip(x[3:],y[3:],strict=True))
    return 3*(d+2*s)-sum(x[:3])*sum(y[:3])


def check_moment(state, ref, den, col, center):
    field = {i: [r[0]*SCALE+sum(a*b for a,b in zip(r[1:],center,strict=True)),
                 *(a*SCALE for a in r[1:])] for i, r in col.items()}
    ordered = []
    for e in ref.tets:
        require(abs(e.sden) == 1, 'non-unit stress scale')
        stress = [[sum(a*field[i][k] for i, a in op) for op in e.maps] for k in range(N)]
        ordered.append([twice_vm(x,y) for x, y in product(stress, repeat=2)])
    dense = fmpz_mat(ordered)
    quartic = dense.transpose()*dense
    coeffs = dict.fromkeys(combinations_with_replacement(range(N), 4), 0)
    for i, j, k, l in product(range(N), repeat=4):
        key = tuple(sorted((i, j, k, l)))
        coeffs[key] += int(quartic[N*i+j, N*k+l])
    denominator = 4*(den*SCALE)**4
    for j, value in enumerate(coeffs.values()):
        a, b = state._data[390+2*j:392+2*j]
        require(a*denominator <= value*SCALE <= b*denominator, f'quartic coefficient miss at {j}')
    return len(coeffs)


def check_examples(state, shape):
    counts = Counter()
    if shape == (5, 3, 2):
        for item in raw('exact.jsonl.gz'):
            d = item['design']
            design = Design(d['height'], [Fin(**v) if v else None for v in d['fins']])
            box = state.evaluate(design)
            contains(box, tuple(map(F, item['truth'])))
            counts['archive'] += 1
    if shape == (2, 2, 2):
        oracle = Oracle(*shape)
        for category, design in examples():
            try:
                box = state.evaluate(design)
            except Uncertified as exc:
                counts[str(exc)] += 1
                continue
            require(category != 'outside', 'unsupported geometry unexpectedly accepted')
            model = oracle.build(asdict(design))
            contains(box, model.outputs(*model.solve()))
            counts[category] += 1
    return counts


def check_shape(lib, shape):
    mesh, ref, rest, trace, A, rhs = assembly(shape)
    state = quick.QuickCache.prepare(mesh)
    with patch.object(quick, 'compile_quick', return_value=lib):
        peer = quick.QuickCache.prepare(mesh)
    require(state._data[:] == peer._data[:], 'UBSan and optimized caches differ')
    den, col = exact_columns(ref, rest, trace)
    budget = check_budget(shape, state, den, col, A, rhs, rest)
    center = check_prefix(state, ref, den, col, trace)
    total = check_moment(state, ref, den, col, center)
    return {'shape': shape, 'prefix_intervals': 183, 'quartic_intervals': total,
            **budget, 'evaluations': check_examples(state, shape)}


def main():
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    versions = {name: sha256((Path('editbounds')/name).read_bytes()).hexdigest()
                for name in VERSIONS}
    with sanitize() as lib:
        result = {'tested_versions_sha256': versions, 'count_input_dtype': triage_integers(),
                  'solves': [check_shape(lib, shape) for shape in
                             ((2, 2, 2), (2, 3, 4), (6, 2, 2), (5, 3, 2))]}
    print(json.dumps(result, indent=2))


if __name__ == '__main__':
    main()
