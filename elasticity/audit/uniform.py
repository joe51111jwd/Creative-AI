"""Constant-material P1 obstructions with a remote geometric parameter.

The free-apex variant changes E_z alone. All old element forces and support
positions remain identical.
Check conformity by exact enumeration of every pairwise intersection vertex.
"""
from __future__ import annotations

from argparse import ArgumentParser
from collections import Counter
from fractions import Fraction as F
from hashlib import sha256
from itertools import combinations, product
from math import gcd, lcm
import json
import os

from editbounds import Exterior, Green, Region
from .bridge import EPS, Y, slab
from .buffer import a, t, ladder, point, prism, separation
from .general_check import contains, full
from .oracle import cross, require, subtract, tetrahedron

R = ('R', 1)
ZERO = (0, 0, 0, 0, 0, 0)


def dot(u, v):
    return sum(a*b for a,b in zip(u, v, strict=True))


def plane(points, opposite):
    a, b, c = (p for j,p in enumerate(points) if j != opposite)
    n = cross(subtract(b, a), subtract(c, a))
    bound = dot(n, a)
    delta = dot(n, points[opposite])-bound
    require(delta != 0, 'degenerate face')
    divisor = gcd(*n, bound)*(1 if delta > 0 else -1)
    return (tuple(k//divisor for k in n), bound//divisor), abs(delta)


def certify_intersection(left, right, common):
    """Bounded three-dimensional polyhedra have vertices at plane triples."""
    planes = tuple(dict.fromkeys(left+right))
    hits = set()
    for (p, f), (q, g), (r, h) in combinations(planes, 3):
        qr = cross(q, r)
        det = dot(p, qr)
        if not det:
            continue
        numer = tuple(f*b+g*c+h*d for b,c,d in zip(qr, cross(r, p), cross(p, q), strict=True))
        if det < 0:
            numer = tuple(-z for z in numer)
            det = -det
        if any(dot(n, numer) < bound*det for n,bound in planes):
            continue
        require(all(k % det == 0 for k in numer), 'intersection contains nonmesh vertex')
        vertex = tuple(k//det for k in numer)
        require(vertex in common, 'intersection exceeds common simplex')
        hits.add(vertex)
    require(hits == common, 'intersection misses a common vertex')


def lattice(coords):
    scale = lcm(*(F(v).denominator for p in coords.values() for v in p))
    return scale, {key:tuple(int(v*scale) for v in p) for key,p in coords.items()}


def geometry(model, h, one_coordinate, free_apex):
    scale, xyz = lattice(model.coordinates)
    require(len(set(xyz.values())) == len(xyz), 'coincident node labels')
    planes, ranges = [], []
    volumes = []
    for tet in model.cells:
        vertices = [xyz[n] for n in tet.nodes]
        faces = [plane(vertices, i) for i in range(4)]
        require(len({v for p,v in faces}) == 1, 'inconsistent signed determinants')
        volumes.append(F(faces[0][1], scale**3))
        planes.append([p for p,v in faces])
        ranges.append([(min(col), max(col)) for col in zip(*vertices)])
    expected = [1-h, h, h, h, 1 if one_coordinate else 1-h]
    if free_apex:
        expected = expected[1:]
    if 'G' in xyz:
        expected.append(2-3*h)
    require(volumes == [1]*(len(volumes)-len(expected))+expected, 'wrong volume pattern')
    neighbors = {i:set() for i in range(len(model.cells))}
    stats = Counter()
    for i, j in combinations(range(len(model.cells)), 2):
        common = set(model.cells[i].nodes).intersection(model.cells[j].nodes)
        require(len(common) <= 3, 'duplicate tetrahedron')
        if len(common) == 3:
            neighbors[i].add(j)
            neighbors[j].add(i)
        if any(b < c or d < a for (a,b),(c,d) in zip(ranges[i], ranges[j], strict=True)):
            require(not common, 'disjoint boxes share a vertex')
            stats['disjoint_ranges'] += 1
        else:
            certify_intersection(planes[i], planes[j], {xyz[v] for v in common})
            stats[('empty', 'node', 'edge', 'face')[len(common)]] += 1
    for included in (set(neighbors), set(neighbors)-{0}):
        seen, queue = set(), [min(included)]
        while queue:
            i = queue.pop()
            if i in seen:
                continue
            seen.add(i)
            queue.extend((neighbors[i] & included)-seen)
        require(seen == included, 'not connected across triangles')
    return stats


def build(m, h, one_coordinate, free_apex):
    require(m >= 1 and 0 < h < F(1, 2), 'parameter domain')
    coords = {'D': (0,0,1), 'E': (0,0,h), 'B': (0,1,0),
              'R': (-1,0,0), 'L': (0,1,-m)}
    if one_coordinate:
        coords['K'] = (-1,0,-1)
    else:
        coords['J'] = (F(-1,2), 0, 1-h/2)
    for j in range(m+1):
        for name, xy in zip('OAT', [(0,0), (1,0), (0,-1)], strict=True):
            coords[point(name, j)] = (*xy, -j)
    left = slab([point('O', m), point('A', m), point('O',m-1), 'L'], 1)
    rods = [v for j in range(1, m+1) for v in prism(j)]
    upper = [slab(seq, 1) for seq in ('EADT', 'OAET', 'OABE', 'OBER',
                                     'OBRK' if one_coordinate else 'EBJR')]
    if free_apex:
        require(one_coordinate, 'wrong single-coordinate branch')
        del coords['D']
        upper = upper[1:]
    cells = [*rods, *upper]
    free = [a(j) for j in range(m+1)]+[t(j) for j in range(m+1)]+[Y]
    if one_coordinate:
        free.append(R)
    if free_apex:
        free.extend(('E', k) for k in range(3))
    fixed = set(product(coords, range(3)))-set(free)
    loads = {a(m): 1, R if one_coordinate else Y: -1}
    before = Region(coords, [left, *cells], fixed, loads)
    after = Region({v:p for v,p in coords.items() if v != 'L'}, cells,
                   {d for d in fixed if d[0] != 'L'}, loads)
    patch = Region(coords, [left], {d for d in fixed if d[0] in left.nodes})
    return before, after, patch, free


def local_data(model, values):
    """Recover all six stresses and all 12 nodal forces per element."""
    scale, points = lattice(model.coordinates)
    axes = tuple(product(points, range(3)))
    ids = {d:i for i,d in enumerate(axes)}
    u = [values.get(d, F(0)) for d in axes]
    all_stress, all_force = [], []
    force = [F(0)]*len(ids)
    for cell in model.cells:
        require(cell.mu == cell.lam == 6, 'material changed')
        tet = tetrahedron([points[v] for v in cell.nodes], cell.nodes, scale, 6, 1, indices=ids)
        sig = tuple(sum((u[i]*w for i,w in row), F(0))/tet.sden for row in tet.maps)
        all_stress.append(sig)
        local = Counter()
        for i,j,w in tet.stiffness:
            local[i] += F(w, tet.kden)*u[j]
        all_force.append(tuple(local[ids[d]] for d in product(cell.nodes,range(3))))
        for i, f in local.items():
            force[i] += f
    require(all(force[i] == model.loads.get(d, 0) for d, i in ids.items() if d not in model.fixed),
            'nonzero free residual')
    return tuple(u), tuple(all_stress), tuple(all_force), tuple(force)


def check(m, e, one_coordinate, free_apex):
    h = F(1, 1 << e)
    before, after, patch, free = build(m, h, one_coordinate, free_apex)
    pairs = geometry(before, h, one_coordinate, free_apex)
    require(separation(before.cells) == m, 'wrong vertex graph distance')
    z, moment = ladder(m, h if free_apex else F(1))
    if not free_apex:
        moment += 108**2*z[t(0)]**4  # the split connector now contributes twice
    r = F(2)
    d = F(1)/(1+h) if one_coordinate else F(0)
    y = r+d
    x = y+1/h
    old = {key:F(1) for key in z}
    new = {key:x+v for key,v in z.items()}
    old[Y], new[Y] = F(-1), -y
    if one_coordinate:
        old[R], new[R] = F(-1), -r
    if free_apex:
        for j in range(3):
            old['E', j] = new['E', j] = F(0)
    displacement, stress, element_force, applied = local_data(before, old)
    _, post, _, _ = local_data(after, new)
    old_target = [(0,0,0,6,0,0)]+[ZERO]*(len(before.cells)-1)
    if one_coordinate:
        old_target[-1] = (0,0,0,0,-6,0)
        last_two = [(0,0,0,-6*d,0,0), (0,0,0,-6*d,-12,0)]
        tail = 108**2*(d**4+(d*d+4)**2)
    else:
        old_target[-2:] = [(0,0,0,-6,0,0)]*2
        last_two = [(0,0,0,-12,0,0)]*2
        tail = 2*432**2
    require(tuple(old_target) == stress, 'old stress changed')
    expected = [(0,0,0,-6*z[t(0)],0,0)]*2+[(0,0,0,6/h,0,0)]+last_two
    if free_apex:
        expected = expected[1:]
    require(list(post[-len(expected):]) == expected, 'wrong post-edit stress')
    before_truth = (2, *(old[key] for key in free), EPS**4+(2 if one_coordinate else 3)*108**2)
    after_moment = EPS**4+moment+108**2/h**4+tail
    after_truth = (4+1/h+d+z[a(m)], *(new[key] for key in free), after_moment)
    rows = [{key:1} for key in free]
    require(full((before,), rows) == before_truth, 'wrong old solution')
    require(full((after,), rows) == after_truth, 'wrong new solution')
    require(after_moment >= 108**2/h**4, 'stress did not diverge')
    bits = 8*e+200
    trace = [n for n in before.cells[0].nodes if n != 'L']
    ext = Exterior.prepare(after, trace, rows, bits=bits)
    contains(ext.evaluate(patch), before_truth)
    contains(ext.evaluate(Region({}, ())), after_truth)
    cache = Green.prepare(before, rows, bits=bits)
    contains(cache.evaluate(), before_truth)
    contains(cache.evaluate((0,)), after_truth)
    contains(cache.evaluate((0,), project=True), after_truth)
    public = (tuple(before.coordinates), before.cells, tuple(sorted(before.fixed)),
              tuple(sorted(before.loads.items())),
              tuple((p,x) for p,x in before.coordinates.items() if p not in ('E','J')),
              displacement, stress)
    if one_coordinate:
        public += element_force, applied
    if free_apex:
        public += tuple(sorted((d,before.coordinates[d[0]]) for d in before.fixed)),
    return public, applied, pairs, after_truth[0], len(free)


def family(m, powers, one_coordinate, free_apex):
    visible, reactions, pairs, compliance = [], [], Counter(), []
    for power in powers:
        known, forces, stats, value, n = check(m, power, one_coordinate, free_apex)
        visible.append(known)
        reactions.append(forces)
        pairs.update(stats)
        compliance.append(str(value))
    require(all(v == visible[0] for v in visible), 'visible data depend on the hidden coordinate')
    same = all(v == reactions[0] for v in reactions)
    require(same == one_coordinate, 'reaction visibility differs from stated family')
    return {'layers':m, 'graph_distance':m, 'tetrahedra_before':3*m+6-int(free_apex),
            'free_dofs':n, 'visible_data_sha256':sha256(repr(visible[0]).encode()).hexdigest(),
            'old_reactions_identical':same, 'pairs_tested':pairs, 'post_compliance':compliance,
            'full_solves':2*len(powers), 'enclosed_boxes':5*len(powers)}


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--pilot',action='store_true')
    pilot = parser.parse_args().pilot
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    lengths = (1,2) if pilot else (1,2,4,9,16,32)
    powers = (2,12) if pilot else (2,12,80)
    result = {'exponents':powers}
    for one, free, label in ((False,False,'two_coordinates'),(True,False,'single_coordinate'),
                             (True,True,'free_apex')):
        result[label] = [family(m,powers,one,free) for m in lengths]
    print(json.dumps(result,indent=2))


if __name__ == '__main__':
    main()
