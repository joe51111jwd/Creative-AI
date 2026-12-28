"""A free hidden apex with fixed total material and identical old fields.

Attach AETG to the three-roof construction in uniform.py. Independent
condensation predicts all free displacements, including the six unknowns
eliminated from the roof connector. Compare to full rational P1 assembly.
"""
from __future__ import annotations

from argparse import ArgumentParser
from collections import Counter
from fractions import Fraction as F
from hashlib import sha256
from itertools import product
from math import lcm
import json
import os

from flint import fmpq_mat
from editbounds import Exterior, Green, Region
from .bridge import EPS, Y, slab
from .buffer import a, t, ladder, separation
from .general_check import contains, fraction, full
from .oracle import require, tetrahedron
from .uniform import R, ZERO, build, geometry, lattice, local_data

G = (-1, 1, 2)
EG = tuple(product('EG', range(3)))


def extend(region):
    coords = {**region.coordinates, 'G': G}
    cells = [*region.cells, slab('AETG', 1)]
    return Region(coords, cells, region.fixed, region.loads)


def connector(region, h):
    """Fix x=0, t_0=1 and eliminate e,g on the attachment and three roofs."""
    scale, xyz = lattice(region.coordinates)
    names = region.cells[-1].nodes
    ids = {d:i for i,d in enumerate((*EG,t(0)))}
    tet = tetrahedron([xyz[v] for v in names], names, scale, 6, 1, indices=ids)
    den = lcm(tet.kden, h.denominator, h.numerator)
    K = [[0]*7 for _ in range(7)]
    for i,j,w in tet.stiffness:
        K[i][j] += w*(den//tet.kden)
    for i,weight in enumerate((3,3,9)):
        K[i][i] += weight*den*h.denominator//h.numerator
    K[-1][-1] += den*h.numerator//h.denominator
    M = fmpq_mat([row[:-1] for row in K[:-1]])
    rhs = fmpq_mat([[-row[-1]] for row in K[:-1]])
    sol = M.solve(rhs)
    require(M*sol == rhs, 'connector equilibrium')
    delta = list(map(fraction,sol.entries()))
    w = sum(k*v for k,v in zip(K[-1],[*delta,1],strict=True))/den
    require(w >= h, 'negative attachment energy')
    return w, delta


def vm2(sig):
    a,b,c,d,e,f = sig
    return ((a-b)**2+(b-c)**2+(c-a)**2)/2+3*(d*d+e*e+f*f)


def check(m, exponent):
    h = F(1,1 << exponent)
    before, after, patch, free = build(m,h,True,True)
    before, after = extend(before), extend(after)
    free.extend(('G',i) for i in range(3))
    pairs = geometry(before,h,True,True)
    require(separation(before.cells) == m, 'wrong graph distance')
    signed = {v:p[0]-p[1]+p[2]/h-1 for v,p in before.coordinates.items()}
    require({v for v,w in signed.items() if w == 0} == set('AET'), 'incorrect face')
    require({v for v,w in signed.items() if w > 0} == {'G'}, 'incorrect side')
    require(h*signed['G'] == 2-3*h, 'wrong extra volume')
    six_volume = 1+3*m+3*h+1+h*signed['G']
    require(six_volume == 3*m+4, 'volume changed')

    w, delta = connector(before,h)
    z, _ = ladder(m,w)
    r = F(2)
    y = r+1/(1+h)
    x = y+1/h
    old = {d:F(1) for d in z}
    new = {d:x+val for d,val in z.items()}
    old[Y] = old[R] = F(-1)
    new[Y], new[R] = -y, -r
    # A common rotation shifts t_0 and a_0 together, leaves E invariant,
    # and contributes (-x,-x,0) to G.
    for d,part in zip(EG,delta,strict=True):
        old[d] = F(-int(d[0] == 'G' and d[1] != 2))
        new[d] = x*old[d]+z[t(0)]*part

    old_data = local_data(before,old)
    _, post, _, _ = local_data(after,new)
    target = [(0,0,0,6,0,0)]+[ZERO]*(len(before.cells)-1)
    target[-2] = (0,0,0,0,-6,0)
    require(old_data[1] == tuple(target), 'unexpected old stress')
    require(after.cells[-4].nodes == tuple('OABE'), 'wrong stress sample')
    require(post[-4][3] == 6/h and vm2(post[-4]) >= 108/h**2, 'lost xy shear')
    moment = EPS**4+sum(vm2(sig)**2 for sig in post)
    truth = (2, *(old[d] for d in free), EPS**4+2*108**2)
    changed = (x+z[a(m)]+2, *(new[d] for d in free), moment)
    rows = [{d:1} for d in free]
    require(full((before,),rows) == truth, 'old solution discrepancy')
    require(full((after,),rows) == changed, 'new solution discrepancy')
    bits = 8*exponent+200
    trace = [v for v in before.cells[0].nodes if v != 'L']
    ext = Exterior.prepare(after, trace, rows, bits=bits)
    contains(ext.evaluate(patch),truth)
    contains(ext.evaluate(Region({}, ())),changed)
    cache = Green.prepare(before,rows,bits=bits)
    contains(cache.evaluate(),truth)
    contains(cache.evaluate((0,)),changed)
    contains(cache.evaluate((0,),project=True),changed)
    visible = (tuple(before.coordinates),before.cells,tuple(sorted(before.fixed)),
               tuple(sorted((d,before.coordinates[d[0]]) for d in before.fixed)),
               tuple(sorted(before.loads.items())),six_volume,old_data,
               tuple((p,x) for p,x in before.coordinates.items() if p != 'E'))
    return visible,pairs,changed[0],w,len(free)


def family(m,powers):
    visible, pairs, values, weights = [], Counter(), [], []
    for e in powers:
        data, counts, compliance, weight, n = check(m,e)
        visible.append(data)
        pairs.update(counts)
        values.append(str(compliance))
        weights.append(str(weight))
    require(all(data == visible[0] for data in visible), 'observations changed with height')
    return {'layers':m,'graph_distance':m,'tetrahedra_before':3*m+6,'free_dofs':n,
            'six_volume_before':3*m+4,'six_volume_after':3*m+3,
            'visible_data_sha256':sha256(repr(visible[0]).encode()).hexdigest(),
            'pairs_tested':pairs,'post_compliance':values,'connector_weight':weights,
            'full_solves':2*len(powers),'enclosed_boxes':5*len(powers)}


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--pilot',action='store_true')
    pilot = parser.parse_args().pilot
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    lengths = (1,2) if pilot else (1,2,4,9,16,32)
    powers = (2,12) if pilot else (2,12,80)
    result = {'exponents':powers,'fixed_volume':[family(m,powers) for m in lengths]}
    print(json.dumps(result,indent=2))


if __name__ == '__main__':
    main()
