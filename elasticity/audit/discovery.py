"""Construct a two-field search certificate using only intact and single-hole solves.

The discovery step reads no family, ranking, or multi-hole solution data.
All proposed fields and scores use exact rational arithmetic.
"""
from __future__ import annotations

from collections import Counter
from fractions import Fraction as F
from hashlib import sha256
from itertools import product
from math import floor
import json
import os

from .oracle import Oracle, require, support_check

SHAPE = (5,3,2)
CELLS = (0,5,12,29)
PREC = 1<<20
THRESHOLD = F(6769,10000)
NEAR = F(67674,100000)


def solve(model):
    x,h = model.solve()
    C = model.outputs(x,h)[0]
    return [F(v,h) for v in x], C


def mix(u,v,a):
    return [x+a*(y-x) for x,y in zip(u,v,strict=True)]


def shift(u,v,w,a):
    return [x+a*(z-y) for x,y,z in zip(u,v,w,strict=True)]


def profile(model,u,bits=20):
    scale = 1<<bits
    z = [floor(x*scale+F(1,2)) for x in u]
    f = model.build().f
    work = 2*scale*sum(z[j]*v for j,v in f.items())
    per_tet = [10*sum(z[i]*z[j]*w for i,j,w in el.stiffness) for el in model.beam]
    offset = work-sum(v for j,v in enumerate(per_tet) if j//6 not in CELLS)
    retained = []
    for c in CELLS:
        row = per_tet[6*c:6*c+6]
        retained.append([sum(row)-v for v in row])
    scores = {}
    for d in product(range(6),repeat=len(CELLS)):
        numerator = offset-sum(row[j] for row,j in zip(retained,d,strict=True))
        scores[d] = F(numerator,60*scale**2)
    return z,offset,retained,scores


def propose(model):
    u,base = solve(model.build())
    singles, L, order, delta = {}, {}, {}, {}
    for c in CELLS:
        seen = {}
        for k in range(6):
            v,C = solve(model.build(holes=(6*c+k,)))
            singles[c,k] = v
            L[c,k] = C
            seen.setdefault(C,k)
        vals = sorted(seen)
        order[c] = [seen[v] for v in vals]
        delta[c] = vals[1]-vals[0]
    closest = min(CELLS,key=lambda c:(delta[c],c))
    choice = {c:order[c][0] for c in CELLS}
    inputs = [singles[c,k] for c,k in choice.items()]
    j = CELLS.index(closest)
    inputs[j] = mix(inputs[j],singles[closest,order[closest][1]],F(1,2))
    v0 = [sum(col)-3*t for col,t in zip(zip(*inputs,strict=True),u,strict=True)]
    z,o,row,s0 = profile(model,v0)
    proposal = [min(range(6),key=lambda k:(-r[k],k)) for r in row]
    require(s0[tuple(proposal)] == min(s0.values()),'wrong first minimum')
    changes = [(c,choice[c],k) for c,k in zip(CELLS,proposal,strict=True) if k != choice[c]]
    require(len(changes)==1,'expected one changed choice')
    c,j,k = changes[0]
    proposals = []
    for t in range(5):
        a = F(t,4)
        v1 = shift(v0,singles[c,j],singles[c,k],a)
        zz,oo,rows,s1 = profile(model,v1)
        miss = sum(max(s0[d],s1[d]) <= THRESHOLD for d in s0)
        proposals.append((miss,t,v1,(zz,oo,rows,s1)))
    miss,t,v1,second = min(proposals,key=lambda p:p[:2])
    recipe = {'singleton_orders':order,'selection_gaps':{c:float(d) for c,d in delta.items()},
              'first_choices':list(choice.values()),'mixed_cube':closest,'worst_first':proposal,
              'changed':changes,'uncovered_by_quarter_step':[n for n,*_ in proposals],
              'selected_step':str(F(t,4)),'intact_work':float(base),
              'singletons':len(L)}
    return recipe, (v0,v1), ((z,o,row,s0),second), singles


def field_summary(table):
    values,offset,costs,score = table
    return {'uncovered_at_threshold':sum(s <= THRESHOLD for s in score.values()),
            'offset':offset, 'retained':costs,
            'nodal_digest':sha256(' '.join(map(str,values)).encode()).hexdigest()}


def digest(recipe,tables):
    a,b = [t[3] for t in tables]
    score = {p:max(a[p],b[p]) for p in a}
    low = [p for p,v in score.items() if v <= NEAR]
    under = [p for p,v in score.items() if v <= THRESHOLD]
    require(len(low)==2 and len(under)==3 and set(low) < set(under),'wrong screening count')
    one = next(p for p in under if p not in low)
    least = min(v for v in score.values() if v > THRESHOLD)
    overlap = Counter(str(tuple(i for i,r in enumerate((a,b)) if r[p]>THRESHOLD)) for p in a)
    return {**recipe,'fields':[field_summary(t) for t in tables],
            'overlap':overlap, 'survivors':low,'third':one,
            'third_floor':str(score[one]),'third_floor_decimal':float(score[one]),
            'all_other_floor':str(least),'all_other_floor_decimal':float(least)}


def main():
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    support_check()
    recipe, _, tables, _ = propose(Oracle(*SHAPE))
    print(json.dumps(digest(recipe,tables),indent=2))


if __name__ == '__main__':
    main()
