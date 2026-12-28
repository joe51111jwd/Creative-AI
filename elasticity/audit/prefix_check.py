"""Rational checks of early-stopped compatibility iterations on P1 cells."""
from __future__ import annotations

from argparse import ArgumentParser
from collections import Counter
from fractions import Fraction as F
from itertools import combinations,product
from random import Random
import json
import os

from editbounds import Uncertified
from tet_balance import Region,Tet,Tree
from tet_balance.prefix import prefixes
from .general_check import cube, fraction, position, rejected
from .oracle import require
from .prefix_tie import loads, sequence, pair, determinant
from .tree_check import Model, work


def unit():
    points={0:(0,0,0),1:(1,0,0),2:(0,1,0),3:(0,0,1)}
    return Model(points,[Tet(tuple(points),1,1)])


def separated(model):
    fixed=set(model.axes)-{(0,2),(2,0),(2,1),(3,0)}
    tree=Tree(Region(model.coords,model.cells,fixed))
    for a,b in [(1,0),(0,1),(1,2)]:
        row={(3,0):F(a),(0,2):F(b)}
        stages=prefixes(tree,row,steps=2)
        for x,p in zip(stages,sequence(a,b),strict=True):
            require(fraction(x.lift.energy)==pair(p,p),'analytic work mismatch')
            actual=tuple(tuple(map(fraction,r)) for r in x.lift.parts[0].forces)
            require(actual==loads(p),'analytic force mismatch')
    return dict(loads=3,checked_stages=9)


def scalar(left,right):
    return fraction(left.lift.pair(right.lift))


def gram(r,s):
    return scalar(r,r),scalar(r,s),scalar(s,s)


def difference(p,q):
    return tuple(a-b for a,b in zip(p,q,strict=True))


def check_set(model,fixed,stats,key,root=0,steps=None):
    rng=Random(key)
    t=Tree(Region(model.coords,model.cells,fixed),root=root)
    stable,fail=model.rank_test(fixed)
    require(t.stable==stable,'support mismatch')
    if not stable:
        # An unbalanced input should be refused before yielding any witness.
        rejected(Uncertified,next,prefixes(t,{fail:1},steps=0))
        stats['unbalanced_refusals']+=1
    stats['systems']+=1
    stats['stable' if stable else 'singular']+=1
    active=[k for k in model.axes if k not in fixed]
    if stable:
        rows=[{active[i]:F(1)} for i in (0,-1)]
        fields=[model.exact_field(row,fixed) for row in rows]
    else:
        fields=[{k:F(rng.randint(-7,7),3) for k in active} for _ in range(2)]
        rows=[model.force(field) for field in fields]
        for row in rows:
            for d in model.axes:
                if d in fixed:
                    row[d]+=F(rng.randint(-2,2),7)
    actual=(work(rows[0],fields[0]),work(rows[0],fields[1]),work(rows[1],fields[1]))
    require(actual[1]==work(rows[1],fields[0]),'reciprocity')
    paths=[]
    for j,(row,field) in enumerate(zip(rows,fields,strict=True)):
        limit=3*len(model.cells)+len(fixed) if steps is None else steps
        seq=list(prefixes(t,row,steps=limit))
        require(seq and seq[0].step==0 and len(seq)<=limit+1,'wrong step count')
        require(seq[0].lift.energy==t.lift(row,minimize=True).energy,'wrong initial energy')
        stats['sequences']+=1
        stats['maximum_dimension']=max(stats['maximum_dimension'],seq[0].dimension)
        if seq[-1].exact:
            stats['terminated']+=1
            require(len(seq)<=seq[0].dimension+1,'late convergence')
        else:
            require(steps is not None and len(seq)==steps+1,'unexpected nontermination')
            stats['budget_exhausted']+=1
        for i,x in enumerate(seq):
            require(x.step==i and x.residual2>=0,'wrong index or negative residual')
            require((fraction(x.lift.energy)==actual[2*j])==x.exact,'inaccurate success marker')
            model.witness(x.lift,row,field if x.exact else None)
            stats['checked_lifts']+=1
            if i:
                require(x.lift.energy<seq[i-1].lift.energy,'scalar gain failed')
                stats['strict_scalar_gains']+=1
            for prior in seq[:i]:
                require(scalar(prior,x)==fraction(x.lift.energy),
                        'CG update is not energy-orthogonal to the new witness')
                stats['orthogonality_checks']+=1
        paths.append(seq)
    for a,b in product(*paths):
        d=difference(gram(a,b),actual)
        require(d[0]>=0 and d[2]>=0 and determinant(d)>=0,'Gram bound is indefinite')
        stats['independent_stopping_gram_checks']+=1
    start=gram(paths[0][0],paths[1][0])
    for i in range(1,min(map(len,paths))):
        end=gram(paths[0][i],paths[1][i])
        d=difference(start,end)
        stats['simultaneous_scalar_gains']+=1
        if determinant(d)<0:
            stats['indefinite_gram_gains']+=1
        start=end


def singles(pilot):
    stats=Counter()
    model=unit()
    for i,mask in enumerate(combinations(model.axes,8)):
        if pilot and i%29:
            continue
        check_set(model,set(mask),stats,7001+i)
    return stats


def cubes(pilot):
    stats=Counter()
    for variation in range(1 if pilot else 2):
        cells=cube(0,63)
        pos={v:position(*v,0) if variation else v for cell in cells for v in cell.nodes}
        if not variation:
            cells=[Tet(c.nodes,1,1) for c in cells]
        model=Model(pos,cells)
        axes=model.axes
        root_face=set(product(cells[0].nodes[:3],range(3)))
        sets=[set(),set(axes[::3]),root_face,set(axes[::2])]
        for root in (0,5):
            for k,fixed in enumerate(sets):
                check_set(model,fixed,stats,100*variation+12*root+k,root)
    return stats


def center_split(pilot):
    stats=Counter()
    for e in ([2] if pilot else [2,16,80]):
        h=F(1,1<<e)
        pts={0:(0,0,0),1:(1,0,0),2:(0,1,0),3:(0,0,1),4:(F(1,4),F(1,4),h)}
        cells=[Tet((*ids,4),F(1,1<<(j*e//4)),
                   F(-2,3*(1<<(j*e//4)))+F(1,1<<(2*e)))
               for j,ids in enumerate(combinations(range(4),3))]
        model=Model(pts,cells)
        for root in (0,3):
            for j,fixed in enumerate((set(),set(model.axes[:7]),set(model.axes[:9]))):
                check_set(model,fixed,stats,e*200+20*root+j,root,None if e==2 else 2)
    return stats


def main():
    parser=ArgumentParser(description=__doc__)
    parser.add_argument('--pilot',action='store_true')
    mode=parser.parse_args().pilot
    os.sched_setaffinity(0,{max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    info={'analytic_example':separated(unit())}
    for fun in (singles,cubes,center_split):
        info[fun.__name__]=fun(mode)
    print(json.dumps(info,indent=2))


if __name__=='__main__':
    main()
