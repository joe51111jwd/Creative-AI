"""Locate the sharp load transition after excluding 1,293 other choices.

Python standard library only. The exact step solves two 180 by 180 systems
with three right-hand sides each. Every free force equation is checked.
"""
from __future__ import annotations

from argparse import ArgumentParser
from fractions import Fraction as F
from math import gcd, lcm
from pathlib import Path
import json

from .load_region import NEXT, PAIRS, WIDE, GRID, rest, setup
from .rounded_outputs import FORCES
from .rounded_verify import CELLS, CUBES, FORMS, N, dofs, require


def matrix(p):
    dropped = dict(zip(CELLS,p,strict=True))
    A = [[0]*N for _ in range(N)]
    for c,origin in enumerate(CUBES):
        ids = dofs(origin)
        for k,tet in enumerate(FORMS):
            if dropped.get(c)==k:
                continue
            for w,op in tet:
                for i,a in op:
                    for j,b in op:
                        if ids[i] is not None and ids[j] is not None:
                            A[ids[i]][ids[j]] += w*a*b
    return A


def divide(a,b):
    q,r = divmod(a,b)
    require(r==0,'nonintegral elimination')
    return q


def bareiss(A):
    """Symmetric Bareiss elimination with integer back substitution."""
    B = [a+[f.get(i,0) for f in FORCES] for i,a in enumerate(A)]
    prev = 1
    for k,top in enumerate(B):
        pivot = top[k]
        require(pivot>0,'nonpositive pivot')
        for i in range(k+1,N):
            row = B[i]
            coef = top[i]
            for j in range(i,N+3):
                if row[j] or (coef and top[j]):
                    row[j] = divide(pivot*row[j]-coef*top[j],prev)
        prev = pivot
    det = prev
    solutions = []
    for q,f in enumerate(FORCES):
        x = [0]*N
        for k in range(N-1,-1,-1):
            row = B[k]
            z = sum(row[j]*x[j] for j in range(k+1,N))
            x[k] = divide(det*row[N+q]-z,row[k])
        for i,row in enumerate(A):
            value = sum(a*v for a,v in zip(row,x,strict=True))
            require(value==det*f.get(i,0),'failed full equilibrium')
        solutions.append(x)
    common = gcd(det,*(v for x in solutions for v in x))
    return det//common,[[v//common for v in x] for x in solutions]


def gram(p):
    A = matrix(p)
    den,x = bareiss(A)
    W = [[sum(w*row[k] for k,w in f.items()) for row in x] for f in FORCES]
    require(W==list(map(list,zip(*W))),'work matrix not symmetric')
    return [F(W[i][j],60*den) for i,j in PAIRS],dict(choice=p,denominator=den,fields=x,work=W)


def value(coeff,t,m):
    c,a,b,d,e,h = coeff
    return c+2*a*t+2*b*m+d*t*t+2*e*t*m+h*m*m


def isolate(coeff,R):
    c,a,b,d,e,h = coeff
    require(a>(abs(d)+abs(e))*R and b>(abs(e)+abs(h))*R,'not strictly increasing')
    require(c>0 and value(coeff,-R,-R)<0,'missing switch')
    scale = 10**18
    lo,hi = 0,int(scale*R)
    while hi>lo+1:
        k = (lo+hi)//2
        if value(coeff,-F(k,scale),-F(k,scale))>0:
            lo = k
        else:
            hi = k
    require(value(coeff,-F(lo,scale),-F(lo,scale))>0,'lower bracket')
    require(value(coeff,-F(hi,scale),-F(hi,scale))<0,'upper bracket')
    return dict(lower_numerator=lo,upper_numerator=hi,denominator=scale)


def solve():
    D,winners,_,shifted,_ = setup()
    far = rest(D,shifted)
    require(matrix(winners[0])==matrix(winners[1]),'missing permanent tie')
    G,best = gram(winners[0])
    H,next_field = gram(NEXT)
    coeff = [y-x for x,y in zip(G,H,strict=True)]
    den = lcm(*(x.denominator for x in coeff))
    nums = [int(x*den) for x in coeff]
    R = F(WIDE,GRID)
    interval = isolate(coeff,R)
    examples = []
    for r in (F(1,125),F(81,10000),F(1,100)):
        gap = value(coeff,-r,-r)
        require((gap>0 if r==F(1,125) else gap<0),'switch witness')
        examples.append(dict(tip=str(-r),middle=str(-r),
                             minimizers=winners if gap>0 else [NEXT],
                             approximate_pair_work=float(value(G,-r,-r)),
                             approximate_next_work=float(value(H,-r,-r)),
                             approximate_next_minus_pair=float(gap)))
    report = dict(excluded=1293,uniform_exclusion=far,permanent_tie=winners,
                  challenger=NEXT,exact_solved_models=2,right_hand_sides=3,
                  free_equations_checked=2*3*N,interval=interval,
                  coefficient_order=['1','2t','2m','t^2','2tm','m^2'],
                  denominator=den,numerators=nums,
                  approximate_coefficients=list(map(float,coeff)),examples=examples)
    return report,[best,next_field]


if __name__=='__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--export',type=Path,help='optional new JSON path for exact field vectors')
    path = parser.parse_args().export
    summary,witnesses = solve()
    if path:
        with path.open('x') as f:
            json.dump(witnesses,f,separators=(',',':'))
            f.write('\n')
    print(json.dumps(summary,indent=2))
