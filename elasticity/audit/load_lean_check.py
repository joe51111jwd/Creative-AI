"""Recompute every proposed polynomial and exclusion in the Lean load proof.

Run with python -S -m audit.load_lean_check. This is a literal source-data
comparison against the separate standard-library beam verifier. It does not
run Lean or establish what proof the kernel accepted.
"""
from __future__ import annotations

from collections import Counter
from fractions import Fraction as F
from hashlib import sha256
from itertools import product
from pathlib import Path
import json
import re

from .load_region import NEXT, PAIRS, read
from .load_switch import matrix
from .rounded_lean_check import integer, nodal, one, source
from .rounded_outputs import FORCES
from .rounded_verify import CELLS, N, energy_table, require, work

S = 2**20
DEGREES = (1,2,2,1,2,1)


def parse_table(src,label,x):
    text = one(src,rf'^def {label} : Table := ⟨([^⟩]+)⟩')
    values = [int(v) for v in re.findall(r'-?\d+',text)]
    require(len(values)==25,'table length')
    table = energy_table(x)
    offset = 2*S*work(x)-sum(sum(r) for i,r in enumerate(table) if i not in CELLS)
    expected = [sum(table[c])-t for c in CELLS for t in table[c]]
    require(values==[offset,*expected],'bad table '+label)
    common = 2*S*work(x)-offset
    return {p:common+sum(expected[6*i+k] for i,k in enumerate(p))
            for p in product(range(6),repeat=4)}


def exact(src,label,p):
    n = integer(src,label+'Den')
    txt = one(src,rf'^noncomputable def {label}Load : Triple := ⟨([^⟩]+)⟩')
    cols = [[int(z) for z in row.split()] for row in re.findall(r'nodal% "([0-9 -]+)"',txt)]
    require(len(cols)==3 and all(len(v)==N for v in cols) and n>0,'field shape')
    A = matrix(p)
    for v,f in zip(cols,FORCES,strict=True):
        for j,row in enumerate(A):
            require(sum(a*b for a,b in zip(row,v,strict=True))==n*f.get(j,0),'wrong equilibrium')
    return n,work_coeffs(cols)


def work_coeffs(cols):
    B = [[sum(w*v[k] for k,w in f.items()) for v in cols] for f in FORCES]
    return [B[i][j] if i==j else B[i][j]+B[j][i] for i,j in PAIRS]


def floor(q):
    c,a,b,d,e,h = q
    return 1600*c-40*abs(a)-40*abs(b)+min(0,d)-abs(e)+min(0,h)


def add(x,y):
    return [a+b for a,b in zip(x,y,strict=True)]


def verify():
    src = source('LoadData')
    short = source('ShortData')
    report = json.loads(Path(__file__).with_name('load_switch.json').read_text())
    D,winners,_,v,y,z = read()
    x0,x1 = [nodal(short,'x'+str(i)) for i in (0,1)]
    u,w = (nodal(src,'guess'+label) for label in ('Tip','Mid'))
    for r,x in zip([x0,x1,u,w],[v[0],v[1],y,z],strict=True):
        require([a*D for a in r]==[a*S for a in x],'different dyadic field')
    n,W = exact(src,'best',winners[0])
    m,V = exact(src,'next',NEXT)
    coeffs = [int(a) for a in re.findall(r'-?\d+',one(src,r'^def change : Poly := ⟨([^⟩]+)⟩'))]
    require(coeffs==[n*b-m*a for a,b in zip(W,V,strict=True)],'wrong change polynomial')
    for a,s,b in zip(coeffs,DEGREES,report['numerators'],strict=True):
        require(a*report['denominator']==60*n*m*s*b,'incorrect polynomial normalization')
    A,B,AB = [parse_table(src,label,x) for label,x in
              [('tabTip',u),('tabMid',w),('tabTM',add(u,w))]]
    coverage = {}
    for j,x in enumerate((x0,x1)):
        X = parse_table(short,f'data{j}',x)
        XA = parse_table(src,f'tabT{j}',add(x,u))
        XB = parse_table(src,f'tabM{j}',add(x,w))
        T = work_coeffs((x,u,w))
        for p in X:
            if p in winners or p==NEXT:
                continue
            cost = (X[p],XA[p]-X[p]-A[p],XB[p]-X[p]-B[p],A[p],AB[p]-A[p]-B[p],B[p])
            q = [n*(2*S*a-b)-S*S*omega for a,b,omega in zip(T,cost,W,strict=True)]
            coverage.setdefault(p,[]).append(floor(q))
    require(len(coverage)==1293,'coverage count')
    counts = Counter(max((v,i) for i,v in enumerate(row))[1] for row in coverage.values())
    worst,p = min((max(row),p) for p,row in coverage.items())
    require(worst>0,'unexcluded choice')
    gap = F(worst,1600*60*S*S*n)
    return dict(load_data_sha256=sha256(src.encode()).hexdigest(),
                exact_force_equations=2*3*N,dyadic_fields=4,table_integers=9*25,
                exact_polynomial_coefficients=6,trial_comparisons=2*len(coverage),
                covered_choices=len(coverage),trial_counts=counts,
                smallest_floor_at=p,smallest_floor=str(gap),approximate_floor=float(gap))


if __name__=='__main__':
    print(json.dumps(verify(),indent=2))
