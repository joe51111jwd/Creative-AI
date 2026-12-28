"""Independent rational checks of the tetrahedral face-tree and Neumann bounds."""
from __future__ import annotations

from argparse import ArgumentParser
from collections import Counter
from fractions import Fraction as F
from itertools import combinations, product
from math import lcm
from random import Random
import json
import os

from flint import fmpq as Q, fmpq_mat

from editbounds import Uncertified
from tet_balance import Neumann, Region, Tet, Tree, enclose
from .general_check import cube, fraction, position, rejected
from .oracle import require, tetrahedron
from .uniform import build

EPS = F(1, 997)


def q(x):
    return Q(x.numerator, x.denominator)


def work(f, u):
    return sum((v*u.get(d, F(0)) for d,v in f.items()), F(0))


class Model:
    """Assemble the full rational stiffness and stress maps from face normals."""

    def __init__(self, xyz, cells):
        self.coords = {k: tuple(map(fraction,v)) for k,v in xyz.items()}
        self.cells = cells
        self.axes = list(product(xyz,range(3)))
        self.ids = {v:i for i,v in enumerate(self.axes)}
        self.n = len(self.axes)
        K = [Counter() for _ in self.axes]
        self.loc = []
        for cell in cells:
            pts = [self.coords[n] for n in cell.nodes]
            scale = lcm(*(a.denominator for p in pts for a in p))
            lattice = [tuple(int(a*scale) for a in p) for p in pts]
            lam, mu = map(fraction, (cell.lam, cell.mu))
            den = lcm(lam.denominator, mu.denominator)
            elem = tetrahedron(lattice, cell.nodes, scale, int(mu*den), den, int(lam*den),
                               self.ids)
            self.loc.append(elem)
            for i,j,v in elem.stiffness:
                K[i][j] += F(v, elem.kden)
        self.K = K

    def rank_test(self, fixed):
        free = [i for i,d in enumerate(self.axes) if d not in fixed]
        if not free:
            return True, None
        A = fmpq_mat([[q(self.K[i][j]) for j in free] for i in free])
        r, rank = A.rref()
        if rank == len(free):
            return True, None
        pivots = {next(j for j in range(len(free)) if r[i,j]) for i in range(rank)}
        j = next(k for k in range(len(free)) if k not in pivots)
        # A is symmetric. An omitted column has a null relation with
        # coefficient 1 on this index. The corresponding point load does work.
        return False, self.axes[free[j]]

    def force(self, u):
        return {d:sum((v*u.get(self.axes[j],0) for j,v in self.K[i].items()),F(0))
                for i,d in enumerate(self.axes)}

    def stress(self, elem, u):
        return tuple(sum((v*u.get(self.axes[j],0) for j,v in row),F(0))/elem.sden
                     for row in elem.maps)

    def moment(self, u):
        value = EPS**4
        for elem in self.loc:
            a,b,c,d,e,f = self.stress(elem,u)
            inner = a*a+b*b+c*c+2*(d*d+e*e+f*f)
            value += ((3*inner-(a+b+c)**2)/2)**2
        return value

    def exact_field(self, rhs, fixed):
        indices = [i for i,d in enumerate(self.axes) if d not in fixed]
        A = fmpq_mat([[q(self.K[i][j]) for j in indices] for i in indices])
        b = fmpq_mat([[q(rhs.get(self.axes[i], F(0)))] for i in indices])
        u = A.solve(b)
        require(A*u == b, 'nonzero independent solution residual')
        return {self.axes[i]:fraction(u[k,0]) for k,i in enumerate(indices)}

    def witness(self, lift, rhs, exact=None):
        forces = Counter()
        total = F(0)
        for cell,elem,part in zip(self.cells, self.loc, lift.parts, strict=True):
            ids = list(product(cell.nodes,range(3)))
            field = dict(zip(ids, (fraction(x) for row in part.displacement for x in row),
                             strict=True))
            sig = tuple(map(fraction,part.stress))
            require(self.stress(elem,field) == sig, 'local stress discrepancy')
            if exact is not None:
                require(self.stress(elem,exact) == sig, 'full minimum changed cell stress')
            load = Counter()
            for i,j,v in elem.stiffness:
                load[self.axes[i]] += F(v,elem.kden)*field[self.axes[j]]
            vals = [fraction(x) for row in part.forces for x in row]
            require(vals == [load[d] for d in ids], 'local force discrepancy')
            require(work(load,field) == fraction(part.energy), 'local work discrepancy')
            total += work(load,field)
            forces.update(load)
        require(total == fraction(lift.energy), 'total cost discrepancy')
        for d in self.axes:
            reaction = fraction(lift.reaction.get(d,0))
            require(forces[d] == rhs.get(d,0)+reaction, 'reaction discrepancy')
            require(d in lift.tree.fixed or not reaction, 'free reaction')
        if exact is not None:
            field = lift.conforming_field()
            require(field is not None, 'missing exact field')
            v = {d:fraction(x) for d,x in field.items()}
            require(all(not v.get(d,0) for d in lift.tree.fixed), 'bad supported field')
            require(self.force(v) == dict(forces), 'recovered field is not a solution')
            if lift.tree.stable:
                require(all(v[d] == exact.get(d,0) for d in self.axes), 'nonunique supported field')


def check_psd(high, low):
    a = fraction(high[0].energy-low[0].energy)
    b = fraction(high[0].pair(high[1])-low[0].pair(low[1]))
    c = fraction(high[1].energy-low[1].energy)
    require(a >= 0 and c >= 0 and a*c >= b*b, 'two-load cost ordering failed')


def contains(result, truth):
    lo, hi = tuple(map(fraction,result.lo)), tuple(map(fraction,result.hi))
    require(len(lo) == len(hi) == len(truth), 'missing output')
    for a,b,c in zip(lo[:-1],truth[:-1],hi[:-1],strict=True):
        require(a <= b <= c, 'linear enclosure miss')
    require(0 <= lo[-1] and lo[-1]**4 <= truth[-1] <= hi[-1]**4, 'stress enclosure miss')


def one(model, fixed, seed, stats, *, root=0, extra=True, source=None):
    rng = Random(seed)
    stable, unbalanced = model.rank_test(fixed)
    fields = [{d:F(rng.randint(-7,7),rng.choice((3,5,11))) for d in model.axes if d not in fixed}
              for _ in range(2)]
    rows = [model.force(u) for u in fields]
    for row in rows:
        for d in model.axes:
            if d in fixed:
                row[d] += F(rng.randint(-2,2),7)
    if source is not None:
        rows[0] = {d:fraction(v) for d,v in source.items()}
        fields[0] = model.exact_field(rows[0],fixed)
    region = Region(model.coords,model.cells,fixed,rows[0])
    t = Tree(region,root=root)
    require(t.stable == stable, 'rigid-motion and assembled rank checks differ')
    exact = Neumann(t)
    require(exact.duplicates == len(model.cells)+3-len(model.coords), 'unexpected duplicate count')
    stats['systems'] += 1
    stats['stable' if stable else 'unstable'] += 1
    stats['tree' if not exact.duplicates else 'cycles'] += 1
    stats['max_reduced_size'] = max(stats['max_reduced_size'],exact.dimension)
    if extra and exact.dimension:
        rejected(Uncertified,Neumann,t,max_modes=exact.dimension-1)
        stats['mode_limit_refusals'] += 1
    if not stable:
        rejected(Uncertified,enclose,t)
        for solver in (t.lift,exact.lift):
            rejected(Uncertified,solver,{unbalanced:1})
            stats['incompatible_load_refusals'] += 1
    lifts = []
    for i in range(2 if extra else 1):
        row, u = rows[i], fields[i]
        truth = work(row,u)
        direct = t.lift(row)
        optimum = t.lift(row, minimize=True)
        final = exact.lift(row)
        require(fraction(final.energy) == truth, 'minimum energy discrepancy')
        require(direct.energy >= optimum.energy >= final.energy, 'negative gain')
        stats['tree_minimum_strict_gain'] += int(direct.energy > optimum.energy)
        stats['completion_strict_gain'] += int(optimum.energy > final.energy)
        stats['exact_work_checks'] += 1
        if extra:
            for lift in (direct,optimum,final):
                model.witness(lift,row,u if lift is final else None)
                stats['independent_lift_checks'] += 1
        lifts.append((direct,optimum,final))
    if not extra:
        return
    plain, tree, best = list(zip(*lifts,strict=True))
    check_psd(plain,tree)
    check_psd(tree,best)
    require(fraction(best[0].pair(best[1])) == work(rows[0],fields[1]), 'wrong paired work')
    stats['two_load_psd_checks'] += 2
    if stable:
        trial = [{d: F(rng.randint(-11,11),7) for d in model.axes if d not in fixed}
                 for _ in range(2)]
        target = work(rows[0],fields[0]),work(rows[1],fields[0]),model.moment(fields[0])
        for mode in (False,True,'all'):
            result = enclose(t,(rows[1],),trial,minimize=mode,eps=EPS,bits=seed % 113)
            contains(result,target)
            if mode == 'all':
                require(fraction(result.hi[0]) == target[0], 'exact mode upper work is loose')
            stats['enclosed_boxes'] += 1


def singles(pilot):
    xyz = dict(enumerate(((0,0,0),(3,2,1),(1,5,3),(2,-1,7))))
    model = Model(xyz,[Tet(tuple(xyz), F(13,7), F(-8,7))])
    stats = Counter()
    masks = sorted({0,1,7,15,31,63,255,511,1023,2047,4094,4095}) if pilot else range(4096)
    for mask in masks:
        fixed = {d for j,d in enumerate(model.axes) if (mask >> j) & 1}
        one(model,fixed,1305+mask,stats,extra=pilot or mask % 31 == 0 or mask == 4095)
    return stats


def connected(cells):
    seen, stack = set(), [0]
    while stack:
        i = stack.pop()
        if i in seen:
            continue
        seen.add(i)
        for j,tet in enumerate(cells):
            if len(set(cells[i].nodes).intersection(tet.nodes)) == 3:
                stack.append(j)
    return len(seen) == len(cells)


def cycles(pilot):
    stats = Counter()
    for mask in ((3,13,31,63) if pilot else range(1,64)):
        cells = cube(0,mask)
        xyz = {v:position(*v,0) for cell in cells for v in cell.nodes}
        if not connected(cells):
            rejected(ValueError,Tree,Region(xyz,cells))
            stats['disconnected_refusals'] += 1
            continue
        model = Model(xyz,cells)
        stats['connected_masks'] += 1
        axes = model.axes
        face = set(product(cells[0].nodes[:3],range(3)))
        for j, fixed in enumerate((set(), {axes[1]}, set(axes[::3]), face,
                                  set(axes[::2]), set(axes)-{axes[-1]})):
            one(model,fixed,2048+mask*11+j,stats,root=0 if j % 2 else len(cells)-1)
    return stats


def center_split(pilot):
    stats = Counter()
    for e in ((2,) if pilot else (2,48,120)):
        h = F(1, 1 << e)
        xyz = {0:(0,0,0),1:(1,0,0),2:(0,1,0),3:(0,0,1),4:(F(1,4), F(1,4),h)}
        cells = [Tet((*ids,4), F(1, 1 << (j*e//4)),
                     F(-2,3*(1 << (j*e//4)))+F(1,1 << (2*e)))
                 for j,ids in enumerate(combinations(range(4),3))]
        model = Model(xyz,cells)
        for root in range(4):
            for fixed in (set(), set(model.axes[0:7]), set(model.axes[:9]),
                          set(model.axes)-{(4,0),(4,2)}):
                one(model,fixed,4123+e+root,stats,root=root)
    return stats


def ligament(pilot):
    stats = Counter()
    for m,e in ([(1,2)] if pilot else [(1,2),(2,48),(4,80)]):
        before, after, _, _ = build(m,F(1,1 << e),True,True)
        for region in (before,after):
            model = Model(region.coordinates,region.cells)
            one(model,region.fixed,7513+m+e,stats,source=region.loads)
    return stats


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--pilot',action='store_true')
    p = parser.parse_args().pilot
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    result = {fun.__name__:fun(p) for fun in (singles,cycles,center_split,ligament)}
    print(json.dumps(result,indent=2))


if __name__ == '__main__':
    main()
