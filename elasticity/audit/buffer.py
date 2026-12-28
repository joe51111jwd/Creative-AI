"""An arbitrarily distant hidden connection in a conforming 3D P1 mesh.

The independent spring ladder below is derived by hand from the three
tetrahedra in one unit triangular prism. Use the full P1 reference assembler
to verify every predicted scalar displacement and the global fourth moment.
"""
from __future__ import annotations

from collections import deque
from fractions import Fraction as F
from itertools import product
import json
import os

from flint import fmpq_mat

from .bridge import EPS, X, Y, make, slab
from .general_check import contains, fraction, full
from .oracle import require
from editbounds import Exterior, Green, Region


def point(name, j):
    return f'{name}{j}' if j else name


def a(j):
    return point('A', j), 1


def t(j):
    return point('T', j), 0


def prism(j):
    bot = [point(name, j) for name in 'OAT']
    top = [point(name, j-1) for name in 'OAT']
    return [slab([*bot[i:], *top[:i+1]], 1) for i in range(3)]


def assemble(m, h):
    k, _, right, _ = make(h, True)
    coords = dict(right.coordinates)
    for j in range(m+1):
        for name, xy in zip('OAT', [(0, 0), (1, 0), (0, -1)], strict=True):
            coords[point(name, j)] = (*xy, -j)
    coords['L'] = (0, 1, -m)
    left = slab([point('O', m), point('A', m), point('O', m-1), 'L'], 1)
    buffer = [slab('OADT', 1), *(v for j in range(1, m+1) for v in prism(j))]
    cells = [*buffer, *right.cells]
    free = [a(j) for j in range(m+1)]+[t(j) for j in range(m+1)]+[Y]
    free += [('E', i) for i in range(3)]
    fixed = set(product(coords, range(3)))-set(free)
    loads = {a(m): 1, Y: -1}
    before = Region(coords, [left, *cells], fixed, loads)
    after = Region({v: p for v, p in coords.items() if v != 'L'}, cells,
                   {d for d in fixed if d[0] != 'L'}, loads)
    patch = Region(coords, [left], {d for d in fixed if d[0] in left.nodes})
    return k, before, after, patch, free


def separation(cells):
    """Shortest path from the deletion to a parameter-dependent tetrahedron.

    Two tetrahedra are neighbours even when they share just one vertex.
    """
    stars = {}
    for i, cell in enumerate(cells):
        for node in cell.nodes:
            stars.setdefault(node, []).append(i)
    seen, todo = {0}, deque([(0, 0)])
    while todo:
        i, distance = todo.popleft()
        if 'E' in cells[i].nodes:
            return distance
        for node in cells[i].nodes:
            for j in stars[node]:
                if j not in seen:
                    seen.add(j)
                    todo.append((j, distance+1))
    raise ValueError('disconnected test geometry')


def ladder(m, connector=F(1)):
    """Clamp a_0. Apply a scalar unit force at a_m. Return all displacements."""
    unknown = [a(j) for j in range(1, m+1)]+[t(j) for j in range(m+1)]
    ids = {d: i for i, d in enumerate(unknown)}
    K = [[0]*len(ids) for _ in ids]

    def spring(x, y, weight=1):
        for d, e in ((x, y), (y, x)):
            if d in ids:
                K[ids[d]][ids[d]] += weight
                if e in ids:
                    K[ids[d]][ids[e]] -= weight

    spring(a(0), t(0), connector)
    for j in range(1, m+1):
        spring(a(j), t(j))
        spring(a(j-1), a(j), 4)
        spring(a(j-1), t(j))
        spring(a(j-1), t(j-1))
        spring(t(j-1), t(j))
    denominator = connector.denominator
    K = [[int(v*denominator) for v in row] for row in K]
    rhs = [[denominator*int(d == a(m))] for d in unknown]
    x = fmpq_mat(K).solve(fmpq_mat(rhs))
    compliance = {d: fraction(x[i, 0]) for d, i in ids.items()}
    compliance[X] = F(0)
    require(compliance[a(m)] > 0, 'nonpositive buffer compliance')
    # For the middle tetrahedron the y-normal strain is minus the yz shear.
    # Thus vm^2 / 108 is shear_xy^2 + (7/3)*shear_yz^2.
    z = compliance
    vm4 = (z[t(0)]-z[a(0)])**4
    for j in range(1, m+1):
        vm4 += (z[a(j)]-z[t(j)])**4
        vm4 += ((z[a(j-1)]-z[t(j)])**2 + F(7, 3)*(z[a(j-1)]-z[a(j)])**2)**2
        vm4 += ((z[a(j-1)]-z[t(j-1)])**2 + (z[t(j-1)]-z[t(j)])**2)**2
    return compliance, 108**2*vm4


def verify(m, e):
    h = F(1, 1 << e)
    k, before, after, patch, free = assemble(m, h)
    require(separation(before.cells) == m, 'wrong cell-graph distance')
    z, vm4 = ladder(m)
    x, y = 2+1/k, F(2)
    old = {d: F(1) for d in z}
    old.update({Y: -1, ('E', 0): F(-1, 4), ('E', 1): F(1, 4), ('E', 2): 0})
    new = {d: x+u for d, u in z.items()}
    new.update({Y: -y, ('E', 0): -y/4, ('E', 1): x/4, ('E', 2): 0})
    before_truth = (2, *(old[d] for d in free), EPS**4+2*108**2)
    after_moment = EPS**4+432**2+vm4+108**2*(1+3*h**4)/k**4
    after_truth = (4+1/k+z[a(m)], *(new[d] for d in free), after_moment)
    rows = [{d: 1} for d in free]
    require(full((before,), rows) == before_truth, 'wrong original P1 solution')
    require(full((after,), rows) == after_truth, 'wrong remaining P1 solution')
    require(after_moment >= (3**4*9)/h**4, 'insufficient stress')
    bits = 8*e+200
    trace = [n for n in before.cells[0].nodes if n != 'L']
    ext = Exterior.prepare(after, trace, rows, bits=bits)
    contains(ext.evaluate(patch), before_truth)
    contains(ext.evaluate(Region({}, ())), after_truth)
    cache = Green.prepare(before, rows, bits=bits)
    contains(cache.evaluate(), before_truth)
    contains(cache.evaluate((0,)), after_truth)
    contains(cache.evaluate((0,), project=True), after_truth)
    return {'layers': m, 'exponent': e, 'tetrahedra_before': len(before.cells),
            'free_dofs': len(free), 'shortest_cell_graph_distance': m,
            'buffer_compliance': str(z[a(m)]), 'post_compliance': str(after_truth[0]),
            'post_A_left': str(new[a(m)]), 'bits': bits, 'enclosed_boxes': 5}


def main():
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    print(json.dumps([verify(m, e) for m in (1, 2, 4, 9, 16, 32)
                      for e in (2, 12, 80)], indent=2))


if __name__ == '__main__':
    main()
