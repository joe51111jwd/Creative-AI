"""Whole-system integer nullspaces versus local rational condensation.

For every compatible test use independently manufactured displacements.
For incompatible tests check the returned partial mode against the full
nullspace, including its extension through any eliminated exterior DOFs.
"""
from __future__ import annotations

from argparse import ArgumentParser
from collections import Counter
from fractions import Fraction as F
from itertools import product
from math import lcm
from random import Random
import json
import os

from flint import fmpq_mat, fmpz_mat
from editbounds import Region, Tet, Uncertified
from editbounds.singular import RationalExterior, NoEquilibrium
from .general_check import fraction, rejected
from .oracle import require
from .tree_check import Model, EPS, work


def axis_data(coords, cells):
    labels = tuple(dict.fromkeys(v for cell in cells for v in cell.nodes))
    return Model({n:coords[n] for n in labels}, cells)


def whole_stiffness(model):
    den = lcm(*(e.kden for e in model.loc))
    K = [[int(row[j]*den) for j in range(model.n)] for row in model.K]
    require(all(F(K[i][j],den) == model.K[i][j] for i,j in product(range(model.n),repeat=2)),
            'wrong integer scale')
    return K


def modes(K, free):
    n = len(free)
    A = fmpz_mat(n,n,[K[i][j] for i in free for j in free])
    Z,k = A.nullspace()
    require(A*Z == fmpz_mat(n,n) and A.rank()+k == n, 'nullspace defect')
    require(Z.rank() == k, 'dependent basis')
    return [[int(Z[i,j]) for j in range(k)] for i in range(n)], k


def projected_nullity(Z,k,rows):
    return k-fmpz_mat(len(rows),k,[x for i in rows for x in Z[i]]).rank()


def check_defect(error, Z, k, free, private, load):
    active = private if error.stage == 'exterior' else set(free)-private
    require(error.stage in ('exterior','condensed') and set(error.mode) == active,
            'wrong certificate coordinates')
    equations = [Z[j]+[error.mode[d]] for j,d in enumerate(free) if d in active]
    R,rank = fmpq_mat(equations).rref()
    # Recover one global null vector with these prescribed coordinates.
    a = [F(0)]*k
    for i in range(rank):
        j = next(j for j in range(k+1) if R[i,j])
        require(j < k, 'the partial mode does not extend to the whole system')
        a[j] = fraction(R[i,k])
    v = {d:sum((r*s for r,s in zip(Z[j],a,strict=True)),F(0)) for j,d in enumerate(free)}
    if error.stage == 'exterior':
        # This witness is claimed to extend by zeros, which is stronger than
        # existence of some compatible global mode with the indicated entries.
        full = [Z[j]+[error.mode.get(d,0)] for j,d in enumerate(free)]
        require(fmpq_mat(full).rank() == k, 'private mode cannot be extended by zeros')
        v = {d:fraction(error.mode.get(d,0)) for d in free}
    for d,value in error.mode.items():
        require(v[d] == fraction(value), 'partial kernel witness mismatch')
    require(work(load,v) == fraction(error.defect) != 0, 'incorrect nonzero defect')


def add(x,y):
    return {d:x.get(d,0)+y.get(d,0) for d in x.keys()|y.keys()}


class Assembly:
    def __init__(self, coords, exterior, patch):
        self.left = axis_data(coords,exterior)
        self.right = axis_data(coords,patch)
        self.model = axis_data(coords,[*exterior,*patch])
        self.K = whole_stiffness(self.model)
        self.trace = tuple(n for n in self.left.coords if n in self.right.coords)

    def check(self, fixed, seed, stats):
        rng = Random(seed)
        model, left, right = self.model, self.left, self.right
        free = [d for d in model.axes if d not in fixed]
        Z,k = modes(self.K,[model.ids[d] for d in free])
        held = [set(x.axes)&fixed for x in (left,right)]
        private = {d for d in free if d in left.ids and d[0] not in self.trace}
        rest = [j for j,d in enumerate(free) if d not in private]
        private_nullity = projected_nullity(Z,k,rest)
        u = {d:F(rng.randint(-9,9),7) for d in free}
        a,b = left.force(u),right.force(u)
        lrows = [{d:1} for d in left.axes]+[a.copy()]
        rrows = [{d:1} for d in right.axes if d not in left.ids]+[b.copy()]
        # Transfer arbitrary work between the two regions on trace nodes.
        for d in product(self.trace,range(3)):
            transfer = F(rng.randint(-4,4),5)
            a[d] += transfer
            b[d] -= transfer
        for row,support in zip((a,b),held,strict=True):
            for d in sorted(support):
                row[d] += F(rng.randint(-5,5),3)
        combined = add(a,b)
        f = model.force(u)
        require(all(combined[d] == f[d] for d in free), 'wrong total external force')

        def exterior(a):
            region = Region(left.coords,left.cells,held[0],a)
            return RationalExterior.prepare(region,self.trace,lrows,eps=EPS)
        def patch(b):
            return Region(right.coords,right.cells,held[1],b)

        ext = exterior(a)
        require(ext.old_nullity == private_nullity, 'wrong eliminated nullity')
        result = ext.evaluate(patch(b),rrows)
        require(result.nullity == k, 'wrong full nullity')
        require(fraction(result.compliance) == work(combined,u), 'wrong compliance')
        require(fraction(result.moment) == model.moment(u), 'wrong fourth moment')
        stats['systems'] += 1
        stats['singular' if k else 'full_rank'] += 1
        stats['maximum_nullity'] = max(stats['maximum_nullity'],k)
        stats['maximum_private_nullity'] = max(stats['maximum_private_nullity'],private_nullity)
        finite = []
        for i,(row,value) in enumerate(zip(lrows+rrows,result.points,strict=True)):
            unbounded = any(sum(w*row.get(d,0) for d,w in zip(free,col,strict=True))
                            for col in zip(*Z,strict=True))
            if unbounded:
                require(value is None, 'unbounded output was treated as finite')
                stats['unbounded_points'] += 1
            else:
                require(value is not None and fraction(value) == work(row,u),
                        'misclassified or incorrect observable')
                finite.append(i)
                stats['finite_points'] += 1
        if k:
            rejected(Uncertified,result.box)
        bits = seed % 129
        box = result.box(bits=bits,keep=finite)
        low,high = fraction(box.lo[-1]),fraction(box.hi[-1])
        require(low >= 0 and low**4 <= model.moment(u) <= high**4 and high-low <= F(1,1<<bits),
                'outward positive root failed')
        require(box.lo[:-1] == box.hi[:-1] ==
                (result.compliance, *(result.points[i] for i in finite)), 'lost finite reading')
        if not k:
            return
        rows = [j for j,z in enumerate(Z) if any(z)]
        # A perturbation on a kernel-active DOF must destroy equilibrium.
        probes = {rows[0]}
        if private_nullity:
            probes.update(j for j in rows if free[j] in private)
            probes.add(rows[-1])
        for j in sorted(probes):
            d = free[j]
            inc = F(1,1 << (1+seed%32))
            if seed % 2:
                inc = -inc
            try:
                if d in right.ids:
                    ext.evaluate(patch(add(b,{d:inc})),rrows)
                else:
                    exterior(add(a,{d:inc})).evaluate(patch(b),rrows)
            except NoEquilibrium as exc:
                check_defect(exc,Z,k,free,private,add(combined,{d:inc}))
                stats[exc.stage+'_witnesses'] += 1
            else:
                raise AssertionError('unbalanced load was accepted')


def fixture(kind,e=1):
    h = F(1,1<<e)
    xyz = {0:(0,0,0),1:(1,0,0),2:(0,1,0),3:(0,0,h),
           4:(0,-1,0),5:(0,0,-1),6:(-1,0,0),7:(-1,-2,-3)}
    left = [Tet((0,1,2,3),F(3,2),F(-1,3))]
    right = {'face':(0,1,2,5),'hinge':(0,1,4,5),'point':(0,4,5,6),
             'separate':(4,5,6,7)}[kind]
    return Assembly(xyz,left,[Tet(right,F(5,4),F(-2,5))])


def run(pilot):
    answer = {}
    for i,kind in enumerate(('face','hinge','point','separate')):
        stats = Counter()
        for e in ((1,) if kind == 'face' or pilot else (1,48,120)):
            test = fixture(kind,e)
            axes = test.model.axes
            n = len(axes)
            rng = Random(457+i+e)
            masks = {0,1,3,7,63,(1<<n)-1,(1<<n)-2,
                     sum(1<<j for j in range(0,n,2))}
            if not pilot:
                if kind == 'face':
                    masks = range(1<<n)
                else:
                    masks.update(rng.getrandbits(n) for _ in range(96))
            for j,mask in enumerate(sorted(masks)):
                fixed = {d for k,d in enumerate(axes) if (mask >> k)&1}
                test.check(fixed,30211+e+mask,stats)
        answer[kind] = stats
    return answer


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--pilot',action='store_true')
    pilot = parser.parse_args().pilot
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    print(json.dumps(run(pilot),indent=2))


if __name__ == '__main__':
    main()
