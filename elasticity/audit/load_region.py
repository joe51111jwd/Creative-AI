"""Exact finite certificate for all loads in a neighborhood, using archived fields.

No global or local solve is performed. The only inputs are the two rounded JSON
records. Run with python -S -m audit.load_region from the project root.
"""
from __future__ import annotations

from collections import Counter
from fractions import Fraction as F
from itertools import product
import json

from .rounded_outputs import DATA, FORCES, check_outputs
from .rounded_verify import (DATA as PRIMARY, CELLS, CUBES, FORMS, N, dofs, require, verify)

PAIRS = ((0,0),(0,1),(0,2),(1,1),(1,2),(2,2))
GRID = 10**6
NEXT = (4,0,4,2)
WIDE = GRID//40


def read():
    p = json.loads(PRIMARY.read_text())
    a = verify(p)
    q = json.loads(DATA.read_text())
    b = check_outputs(q)
    require(p['choice']==q['choice'],'mismatched incumbent')
    D = q['denominator']
    m,r = divmod(D,p['trial_denominator'])
    require(r==0,'integer trial scaling')
    v = [[m*y for y in x] for x in p['trials']]
    incumbent,tip,middle = (w['primal'] for w in q['fields'])
    require(incumbent==[m*y for y in p['primal']],'primal differs')
    challenger = [2*x-y for x,y in zip(v[0],incumbent,strict=True)]
    return D,a['survivors'],b['effort_numerators'],(*v,challenger),tip,middle


def additive_tables(D,U,fields):
    """Six coefficients of a trial work floor minus the balanced upper bound.

    The coefficient order is c,a,b,d,e,h giving the polynomial
    c + 2*a*t + 2*b*m + d*t**2 + 2*e*t*m + h*m**2 over 60*D**2.
    """
    rhs = [[sum(w*x[k] for k,w in f.items()) for x in fields] for f in FORCES]
    intact = [D*(rhs[i][j]+rhs[j][i])-U[i][j] for i,j in PAIRS]
    tables = []
    for c,origin in enumerate(CUBES):
        ids = dofs(origin)
        local = [[x[j] if j is not None else 0 for j in ids] for x in fields]
        row = []
        for forms in FORMS:
            g = [0]*6
            for w,op in forms:
                a = [sum(s*x[k] for k,s in op) for x in local]
                for r,(i,j) in enumerate(PAIRS):
                    g[r] += w*a[i]*a[j]
            row.append(g)
            for r,z in enumerate(g):
                intact[r] -= z
        if c in CELLS:
            tables.append(row)
    require(len(tables)==4 and list(CELLS)==sorted(CELLS),'bad variable cells')
    return intact,tables


def coefficients(D,U,fields,choices):
    intact,tables = additive_tables(D,U,fields)
    out = {}
    for p in choices:
        z = intact.copy()
        for table,k in zip(tables,p,strict=True):
            for r,y in enumerate(table[k]):
                z[r] += y
        out[p] = tuple(z)
    return out


def corner_bound(coeff,T,M):
    """Concavity is provided by affine lower minus PSD broken energy."""
    c,a,b,d,e,h = coeff
    require(d<=0 and h<=0 and d*h>=e*e,'expected concave polynomial')
    return min(c*GRID**2+2*GRID*(a*t+b*m)+d*t*t+2*e*t*m+h*m*m
               for t,m in product((-T,T),(-M,M)))


def simple_bound(coeff,T,M):
    """Bound each monomial in the rectangle independently."""
    c,a,b,d,e,h = coeff
    return (c*GRID**2-2*GRID*(abs(a)*T+abs(b)*M) +
            min(d,0)*T*T+min(h,0)*M*M-2*abs(e)*T*M)


def box_bound(coeff,T,M):
    """Use nonnegative square terms only when a full interval is monotone."""
    c,a,b,d,e,h = coeff
    def term(x,y,R):
        v = abs(x)*GRID
        if y>0 and y*R>v:
            # Integer lower bound on the unconstrained real minimum.
            return -(v*v)//y
        return y*R*R-2*v*R
    return c*GRID**2+term(a,d,T)+term(b,h,M)-2*abs(e)*T*M


def compare(inputs,T,M,bound=box_bound):
    labels = Counter()
    best = None
    for p,terms in inputs.items():
        lo,i = max((bound(q,T,M),i) for i,q in enumerate(terms))
        labels[i]+=1
        best = min(best,(lo,p,i)) if best is not None else (lo,p,i)
    return *best,labels


def record(inputs,D,T,M,bound):
    lo,p,i,counts = compare(inputs,T,M,bound)
    require(lo>0,'inconclusive load region')
    gap = F(lo,60*D*D*GRID**2)
    return dict(tip_halfwidth=str(F(T,GRID)),middle_halfwidth=str(F(M,GRID)),
                uniform_gap=str(gap),approximate_gap=float(gap),
                limiting_choice=p,limiting_trial=i,trial_counts=dict(sorted(counts.items())))


def setup():
    D,winners,U,v,y,z = read()
    choices = [p for p in product(range(6),repeat=4) if p not in winners]
    zero = [0]*N
    static = [coefficients(D,U,(x,zero,zero),choices) for x in v[:2]]
    shifted = [coefficients(D,U,(x,y,z),choices) for x in v]
    def bundle(tables):
        return {p:tuple(t[p] for t in tables) for p in choices}
    return D,winners,bundle(static),bundle(shifted[:2]),bundle(shifted)


def rest(D,shifted):
    tables = {p:v for p,v in shifted.items() if p!=NEXT}
    require(len(tables)==1293,'wrong number of eliminated alternatives')
    return record(tables,D,WIDE,WIDE,simple_bound)


def solve():
    D,winners,static,shifted,enriched = setup()
    out = dict(denominator=D,optimal_choices=winners,alternatives=len(enriched),
               coefficient_unit=f'1/{60*D*D}',width_grid=GRID)
    out['unchanged'] = record(static,D,1500,3000,corner_bound)
    out['shifted'] = record(shifted,D,3500,3500,simple_bound)
    out['enriched'] = record(enriched,D,7500,7500,simple_bound)
    out['enriched_separable'] = record(enriched,D,7980,7980,box_bound)
    out['all_except_first_three'] = rest(D,shifted)
    return out


if __name__=='__main__':
    print(json.dumps(solve(),indent=2))
