"""A three-dimensional P1 realization of the hidden-spring obstruction.

The second version also makes the post-edit smooth stress unbounded. Exact
full assembly and two independent affine basis fields check all formulas.
"""
from __future__ import annotations

from fractions import Fraction as F
from itertools import product
from math import lcm
import json
import os

from editbounds import Exterior, Green, Region, Tet, Uncertified
from .general_check import contains, full
from .oracle import require, tetrahedron

EPS = F(1, 1000)
NODES = {'O': (0, 0, 0), 'D': (0, 0, 1), 'A': (1, 0, 0), 'B': (0, 1, 0),
         'L': (0, -1, 0), 'R': (-1, 0, 0)}
X, Y = ('A', 1), ('B', 0)
LOAD = {X: 1, Y: -1}
FIXED = frozenset(set(product(NODES, range(3)))-{X, Y})


def slab(names, modulus):
    return Tet(tuple(names), 6*modulus, 6*modulus)


def make(h, split):
    coords = dict(NODES)
    k = h
    if split:
        require(0 < h < F(1, 2), 'interior vertex outside the tetrahedron')
        coords['E'] = (F(1, 4), F(1, 4), h)
        k = h*(2-h)
        inside = [slab('OABE', 1),
                  *(slab(names, h) for names in ('OAED', 'OBED', 'ABDE'))]
    else:
        inside = [slab('OABD', k)]
    left, right = slab('OADL', 1), slab('OBDR', 1)

    def region(cells, loads):
        active = {n for t in cells for n in t.nodes}
        fixed = {d for d in FIXED if d[0] in active}
        return Region({v: coords[v] for v in active}, cells, fixed, loads)

    before = region([left, *inside, right], LOAD)
    after = region([*inside, right], LOAD)
    patch = region([left], {})
    return k, before, after, patch


def basis(before, k, split):
    """Check all stresses and all free equilibrium rows as linear identities."""
    free = [X, Y]+([('E', j) for j in range(3)] if split else [])
    index = {d: j for j, d in enumerate(free)}
    for x, y in ((F(1), F(0)), (F(0), F(1))):
        u = [x, -y]+([-y/4, x/4, F(0)] if split else [])
        r = [F(0) for _ in u]
        for j, tet in enumerate(before.cells):
            points = [before.coordinates[v] for v in tet.nodes]
            scale = lcm(*(z.denominator for p in points for z in p))
            xyz = [tuple(int(z*scale) for z in p) for p in points]
            mu = F(tet.mu)
            local = tetrahedron(xyz, tet.nodes, scale, mu.numerator, mu.denominator,
                                indices=index)
            sig = tuple(sum((u[i]*v for i, v in op), F(0))/local.sden for op in local.maps)
            shear = x if not j else -y if j == len(before.cells)-1 else x-y
            require(sig == (0, 0, 0, mu*shear, 0, 0), 'incorrect stress map')
            for a, b, v in local.stiffness:
                r[a] += u[b]*F(v, local.kden)
        require(r[:2] == [x+k*(x-y), k*(x-y)-y] and all(t == 0 for t in r[2:]),
                'incorrect free equilibrium')


def formulas(k, h, split):
    x, y = 2+1/k, F(2)
    old_moment = EPS**4 + 2*108**2
    extra = (1+3*h**4)/k**4 if split else F(1)
    new_moment = EPS**4 + 432**2 + 108**2*extra
    e_old = [F(-1, 4), F(1, 4), F(0)] if split else []
    e_new = [-y/4, x/4, F(0)] if split else []
    return (F(2), F(1), F(1), *e_old, old_moment), (x+y, x, y, *e_new, new_moment)


def verify_family(split, exponent):
    h = F(1, 1 << exponent)
    k, before, after, patch = make(h, split)
    basis(before, k, split)
    rows = [{X: 1}, {Y: -1}]+([{('E', i): 1} for i in range(3)] if split else [])
    old, new = formulas(k, h, split)
    require(full((before,), rows) == old and full((after,), rows) == new,
            'exact solutions differ from the closed forms')
    if split:
        require(new[-1] >= F(729, h**4), 'post-edit smooth stress did not meet its lower bound')
    attempts = {}
    for bits in sorted({160, 8*exponent+160}):
        attempts[bits] = {}
        for name in ('exterior', 'green', 'projected', 'direct'):
            try:
                if name == 'exterior':
                    ext = Exterior.prepare(after, ('O', 'A', 'D'), rows, bits=bits)
                    contains(ext.evaluate(patch), old)
                    result = ext.evaluate(Region({}, ()))
                else:
                    g = Green.prepare(before, rows, bits=bits)
                    contains(g.evaluate(project=name == 'projected'), old)
                    near = range(1, len(before.cells)) if name == 'direct' else ()
                    result = g.evaluate((0,), refine=near, project=name == 'projected')
                contains(result, new)
                attempts[bits][name] = 'enclosed'
            except Uncertified:
                attempts[bits][name] = 'refused'
    require(all(v == 'enclosed' for v in attempts[max(attempts)].values()),
            'high precision did not resolve every method')
    return {'exponent': exponent, 'post_compliance': str(new[0]),
            'post_Ay': str(new[1]), 'attempts': attempts}


def main():
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    print(json.dumps({name: [verify_family(split, e) for e in (2, 8, 24, 48, 80, 128, 240)]
                      for name, split in (('three_tets', False), ('split_tet', True))}, indent=2))


if __name__ == '__main__':
    main()
