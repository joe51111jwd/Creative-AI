"""Exercise all local pairs and long, fully punctured walks.

An independent gauge eliminates six rigid coordinates on each isolated cube.
The correction, each signed work term and the midpoint moment are recomputed
as rationals. The stress radius is checked with integer fourth-root brackets.
"""
from __future__ import annotations

from argparse import ArgumentParser
from dataclasses import replace
from fractions import Fraction as F
from itertools import combinations, product
from math import isqrt
from random import Random
import json
import os

from flint import fmpq as Q, fmpq_mat as M
from editbounds.model import Mesh
from editbounds.patch import Ledger, PatchAnchor
from .general_check import contains, fraction, rejected
from .oracle import Oracle, add_to, kuhn, require, tetrahedron


def root_bracket(v, p=144):
    a = isqrt(isqrt((v.numerator << (4*p))//v.denominator))
    lo, hi = F(a, 1 << p), F(a+1, 1 << p)
    require(lo**4 <= v < hi**4, 'bad integer root bracket')
    return lo, hi


def local_map(t, u):
    a, b, c, d, e, f = [sum((u[j, 0]*w for j, w in row), Q(0))/t.sden for row in t.maps]
    m = 3*(a*a+b*b+c*c+2*(d*d+e*e+f*f))-(a+b+c)**2
    return m*m/4


def fields(system):
    probes = [system, *(replace(system, f={d: system.denominator}) for d in system.observations)]
    solved = [s.solve() for s in probes]
    return [[Q(x[i], h) for x, h in solved] for i in range(len(system.K))]


def templates():
    corners = list(product(range(2), repeat=3))
    cells = [tetrahedron(p, [corners.index(q) for q in p]) for p in kuhn()]
    matrices = []
    for t in cells:
        K = [{} for _ in range(24)]
        add_to(K, t, 1)
        matrices.append(M([[Q(r.get(j, 0), 6) for j in range(24)] for r in K]))
    total = sum(matrices, M(24, 24))
    # Different gauge from the solver. Pin xyz at 000, yz at 100, z at 010.
    free = [i for i in range(24) if i not in (0, 1, 2, 13, 14, 8)]
    R = M([[int(i == j) for j in range(24)] for i in free])
    for k, D in enumerate(matrices):
        P = total-D
        require(P.rank() == 18, 'unexpected rank')
        Z = R.transpose()*(R*P*R.transpose()).solve(R*D)
        require(P*Z == D, 'incompatible balancing field')
        yield cells, k, D, P, Z


def exact_term(data, X):
    cells, k, D, P, Z = data
    correction = Z*X
    work = X.transpose()*D*X
    err = correction.transpose()*P*correction
    delta = sum(local_map(e, X) for e in cells) - sum(
        local_map(e, X+correction/2) for i, e in enumerate(cells) if i != k)
    return tuple(map(fraction, (work[0, 0], work[0, 1], work[0, 2], err[0, 0], err[1, 1],
                                err[2, 2], delta, err[0, 1], err[0, 2])))


def check_midpoint(old, terms, holes, y):
    if not holes:
        require(old == y, 'nonzero anchor drift')
        return
    w, a, b, e, g, h, delta, p, q = (sum(col) for col in zip(*(terms[k] for k in holes)))
    require(0 <= y[0] - old[0] - w <= e, 'compliance radius failed')
    for j, shift, cross, adj in ((1, a, p, g), (2, b, q, h)):
        require((2*(y[j]-old[j]-shift)-cross)**2 <= e*adj, 'point midpoint failed')
    s, t = root_bracket(y[3]), root_bracket(old[3]-delta)
    require(max(abs(s[0]-t[1]), abs(s[1]-t[0]))**2 <= F(9, 2)*e,
            'stress midpoint failed')


def run(prepare=PatchAnchor.prepare):
    oracle = Oracle(2, 2, 2)
    system = oracle.build()
    old = system.outputs(*system.solve())
    U = fields(system)
    anchor = prepare(Mesh(2, 2, 2))
    ledger = Ledger(anchor)
    start = ledger.bounds()
    terms = {}
    solutions = {}
    corners = list(product(range(2), repeat=3))
    local = list(templates())
    for j, (x, y, z) in enumerate(corners):
        nodes = [oracle.node[x+a, y+b, z+c] for a, b, c in corners]
        X = M([U[3*v+i] if v >= 0 else [0, 0, 0] for v in nodes for i in range(3)])
        for k in range(6):
            term = exact_term(local[k], X)
            for value, (lo, hi) in zip(term, anchor.term(j, k), strict=True):
                require(fraction(lo) <= value <= fraction(hi), 'incorrect signed local contribution')
            terms[6*j+k] = term

    checks = 0

    def validate():
        nonlocal checks
        holes = ledger.holes()
        b = ledger.bounds()
        if holes not in solutions:
            s = oracle.build(holes=holes)
            truth = s.outputs(*s.solve())
            contains(b, truth)
            check_midpoint(old, terms, holes, truth)
            solutions[holes] = b
        require(solutions[holes] == b, 'nonreproducible box for a repeated design')
        checks += 1

    for i in range(8):
        for k in range(6):
            ledger.set_cell(i, k)
            validate()
        require(ledger.set_cell(i, None) == start, 'single reversal drift')
    for i, j in combinations(range(8), 2):
        for k in range(6):
            ledger.set_cell(i, k)
            for l in range(6):
                ledger.set_cell(j, l)
                validate()
            ledger.set_cell(j, None)
        require(ledger.set_cell(i, None) == start, 'pair reversal drift')
    initial = len(solutions)
    rng = Random(7261307)
    for j in range(8):
        ledger.set_cell(j, rng.randrange(6))
    validate()
    before = ledger.bounds()
    rejected(IndexError, ledger.set_cell, 0, 6)
    rejected(IndexError, ledger.set_cell, -1, 0)
    require(ledger.bounds() == before, 'failed edit mutated the ledger')
    count = 4096
    for step in range(count):
        j = rng.randrange(8)
        k = (ledger.active[j][0]+rng.randrange(1, 6)) % 6
        b = ledger.set_cell(j, k)
        require(len(ledger.holes()) == 8 and b == ledger.bounds(), 'active-set drift')
        if step % 16 == 15:
            validate()
            direct = Ledger(anchor)
            for cell in reversed(range(8)):
                direct.set_cell(cell, ledger.active[cell][0])
            require(direct.bounds() == b and direct.total == ledger.total, 'history altered the sums')
    for j in rng.sample(range(8), 8):
        ledger.set_cell(j, None)
        validate()
    require(ledger.bounds() == start and ledger.total == ((Q(0), Q(0)),)*9, 'failed final reset')
    return {'local_scalar_comparisons': len(terms)*9, 'all_single_and_pair_cases': initial,
            'all_cubes_punctured_replacements': count, 'rebuild_interval': 16,
            'direct_validations': checks, 'distinct_direct_designs': len(solutions),
            'exact_final_reset': True}


if __name__ == '__main__':
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--quick', action='store_true')
    args = parser.parse_args()
    if args.quick:
        from editbounds.quick import quick_anchor
        result = {'setup': 'quick_anchor', **run(quick_anchor)}
    else:
        result = run()
    print(json.dumps(result, indent=2))
