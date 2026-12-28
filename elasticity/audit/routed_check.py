"""Independent checks of trace routing, force Grams and stress compression."""
from __future__ import annotations

from argparse import ArgumentParser
from collections import Counter
from fractions import Fraction as F
from itertools import combinations, product
from random import Random
import json
import os

from flint import fmpq_mat
from tet_balance import Region, RoutedExterior, Tree
from .general_check import cube, fraction, position
from .oracle import cross, require, subtract
from .tree_check import EPS, Model, connected, contains, q, work

TRACE = tuple(product((1,),range(2),range(2)))
MODES = (False,True,'all')


def check_psd(matrix):
    n = len(matrix)
    for i, j in product(range(n),repeat=2):
        require(matrix[i][j] == matrix[j][i], 'Gram asymmetry')
    for k in range(1,n+1):
        for indices in combinations(range(n), k):
            m = fmpq_mat([[q(matrix[i][j]) for j in indices] for i in indices])
            require(m.det() >= 0, 'negative principal minor')


def combine(a, b, sign=1):
    return {d:a.get(d,0)+sign*b.get(d,0) for d in a.keys() | b.keys()}


def free(row, fixed):
    return {d:v for d,v in row.items() if v and d not in fixed}


def generated(model, fixed, seed):
    rng = Random(seed)
    rows, fields = [], []
    for i in range(3):
        rows.append({d:F(rng.randrange(-7,8),2*i+5) for d in model.axes if rng.randrange(4)})
        field = {d:F(rng.randrange(-10,11),2*i+3) for d in model.axes if d not in fixed}
        if i == 0:
            field = {d:F(float(v)) for d,v in field.items()}
        fields.append(field)
    return rows,fields


def wrench(xyz, row, center):
    total = [F(0)]*6
    for n, point in xyz.items():
        force = tuple(row.get((n,a),0) for a in range(3))
        moment = cross(subtract(point,center),force)
        total = [x+y for x,y in zip(total,(*force,*moment),strict=True)]
    return total


def transfer(xyz, triangle, center, theta):
    # Independent Euclidean minimum by direct constrained least squares.
    axes = list(product(triangle,range(3)))
    Wt = fmpq_mat([[q(v) for v in wrench(xyz,{d:1},center)] for d in axes])
    b = fmpq_mat([[q(v)] for v in theta])
    y = (Wt.transpose()*Wt).solve(b)
    return dict(zip(axes,map(fraction,(Wt*y).entries()),strict=True))


def stress4(sig):
    a,b,c,d,e,f = sig
    return ((3*(a*a+b*b+c*c+2*(d*d+e*e+f*f))-(a+b+c)**2)/2)**2


def check_box(cache, result, left, right, full, methods, stats):
    x, tx, sx, fx = left
    y, ty, sy, fy = right
    model, _, combined, trial, vectors, truth = full
    contains(result,truth)
    rhs = [combine(f,model.force(w),-1) for f,w in zip(combined,trial,strict=True)]
    error = [combine(u,w,-1) for u,w in zip(vectors,trial,strict=True)]
    gram = [[work(row,v) for v in error] for row in rhs]
    H = [[fraction(result.gram[i,j]) for j in range(3)] for i in range(3)]
    excess = [[H[i][j]-gram[i][j] for j in range(3)] for i in range(3)]
    check_psd(gram)
    check_psd(excess)
    expected_linear = [truth[j]-gram[0][j] for j in range(3)]
    require(list(map(fraction,result.linear)) == expected_linear,'wrong output centers')
    center = tuple(sum((x.coords[n][j] for n in cache.triangle),F(0))/3 for j in range(3))
    require(tuple(map(fraction,cache.center)) == center,'wrong centroid')
    out_fields, local_fields, cost_fields = [],[],[]
    for j in range(3):
        xl = free(combine(sx[j],x.force(fx[j]),-1),tx.fixed)
        yr = free(combine(sy[j],y.force(fy[j]),-1),ty.fixed)
        off = {d:v for d,v in xl.items() if d[0] not in TRACE}
        at = {d:v for d,v in xl.items() if d[0] in TRACE}
        require(any(off.values()),'test needs a nonzero remote residual')
        source = combine(yr,at)
        theta = wrench(y.coords,source,center)
        require(theta == list(map(fraction,result.transfers[j])),'transfer mismatch')
        moved = transfer(y.coords,cache.triangle,center,theta)
        local = combine(source,moved,-1)
        out = combine(off,moved)
        require(all(v == 0 for v in wrench(y.coords,local,center)),'unbalanced local transfer')
        y.witness(result.lifts[j],local)
        if methods[0] == 'all':
            v = x.exact_field(out,tx.fixed)
            out_fields.append([v]*len(x.loc))
        else:
            lifted = tx.lift(out,minimize=methods[0])
            x.witness(lifted,out)
            out_fields.append([dict(zip(product(c.nodes, range(3)),
                                        (fraction(p) for vec in a.displacement for p in vec),
                                        strict=True)) for c,a in zip(x.cells,lifted.parts,strict=True)])
        local_fields.append([dict(zip(product(c.nodes, range(3)),
                                       (fraction(p) for vec in a.displacement for p in vec),
                                       strict=True)) for c,a in zip(y.cells,result.lifts[j].parts,
                                                                   strict=True)])
        cost_fields.append(out_fields[-1]+local_fields[-1])
        stats['direct_transfer_checks'] += 1
    mid = EPS**4
    observed = [[F(0)]*3 for _ in range(3)]
    for k, elem in enumerate(model.loc):
        g = model.stress(elem,trial[0])
        delta = model.stress(elem,cost_fields[0][k])
        mid += stress4([b+a/2 for b,a in zip(g,delta,strict=True)])
        for i, j in product(range(3),repeat=2):
            u,v = cost_fields[i][k],cost_fields[j][k]
            z = sum((a*u.get(model.axes[b],0)*v.get(model.axes[c],0) for b,c,a in elem.stiffness),F(0))
            observed[i][j] += z/elem.kden
    require(observed == H,'packed energy Gram mismatch')
    require(mid == fraction(result.midpoint4),'packed midpoint moment mismatch')
    stats['enclosed_boxes'] += 1
    stats['energy_entries'] += 9
    stats['principal_minors'] += 14


def test_support(policy, masks, stats):
    xyz = {v:position(*v,0) for v in product(range(2),repeat=3)}
    base = Model(xyz,cube(0))
    support = {d for d in base.axes if d[0][0] == 0}
    if policy == 0:
        support.discard(((0,1,1),0))
    if policy == 1:
        support = {(v,j) for v,j in support if (j+v[1]+v[2]) % 3}
        support.update({(TRACE[0],0),(TRACE[1],2)})
    if policy == 2:
        support.update(product(TRACE,range(3)))
        support.discard(((0,1,1),0))
    rows, fields = generated(base,support,1093+policy)
    outer = Tree(Region(xyz,base.cells,support,rows[0]))
    require(outer.stable,'bad assumption on supported assembly')
    triangle = tuple(v for j,v in enumerate(TRACE) if j != policy)
    stores = [RoutedExterior.prepare(outer,TRACE,fields,rows[1:],triangle=triangle,minimize=p)
              for p in MODES]
    for mask in masks:
        cells = cube(1,mask)
        active = {n for v in cells for n in v.nodes}
        coords = {n:position(*n,(mask % 3 - 1) if n[0] == 2 else 0) for n in sorted(active)}
        local = Model(coords,cells)
        held = {d for d in support if d[0] in coords}
        if mask % 2 == 0:
            held.add((max(active),mask % 3))
        inside, mesh_trial = generated(local,held,7771+mask+64*policy)
        patch = Tree(Region(coords,cells,held,inside[0]))
        supplied = [{d:v for d,v in row.items() if d[0] not in TRACE} for row in mesh_trial]
        extension = []
        trace_held = held | set(product(TRACE,range(3)))
        for source, given in zip(inside,fields,strict=True):
            shifted = combine(source,local.force(given),-1)
            extension.append(local.exact_field(shifted,trace_held))
        both = Model({**xyz,**coords},[*base.cells,*cells])
        combined = [combine(a,b) for a,b in zip(rows,inside,strict=True)]
        fixed = support | held
        solution = [both.exact_field(row,fixed) for row in combined]
        truth = (*(work(f,solution[0]) for f in combined),both.moment(solution[0]))
        stats['mixed_models'] += 1
        stats['singular_patch'] += int(not patch.stable)
        for dirichlet,private in ((False,supplied),(True,extension)):
            trial = [{**a,**b} for a,b in zip(fields,private,strict=True)]
            local_trial = [{d:v for d,v in row.items() if d in local.ids} for row in trial]
            full = both,fixed,combined,trial,solution,truth
            for i,cache in enumerate(stores):
                p = MODES[(i+mask+policy) % 3]
                result = cache.evaluate(patch,inside[1:],private,minimize=p,bits=mask,eps=EPS)
                if dirichlet:
                    native = cache.evaluate(patch,inside[1:],minimize=p,bits=mask,eps=EPS,
                                            dirichlet=True)
                    for name in ('lo','hi','gram','linear','midpoint4','transfers'):
                        require(getattr(result,name) == getattr(native,name),
                                'independent patch extension differs')
                    stats['dirichlet_extension_matches'] += 1
                check_box(cache,result,(base,outer,rows,fields),(local,patch,inside,local_trial),
                          full,(MODES[i],p),stats)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--pilot',action='store_true')
    args = parser.parse_args()
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    masks = [m for m in range(1,64) if connected(cube(1,m))
             and set(TRACE) <= {n for v in cube(1,m) for n in v.nodes}]
    stats = Counter()
    for policy in range(3):
        test_support(policy,masks[-1:] if args.pilot else masks,stats)
    print(json.dumps({'support_patterns':3,'active_masks':masks,'checks':stats},indent=2))


if __name__ == '__main__':
    main()
