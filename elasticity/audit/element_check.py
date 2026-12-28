"""Cross-check the Lean unit-cell tables using independent element matrices.

The one-hole generalized eigenvalues are obtained by rational characteristic
polynomial factorization. Engineered integer fields give counterexamples to
using the equal-modulus comparison constant for other Lamé pairs.
"""
from __future__ import annotations

from fractions import Fraction as F
from itertools import product
from math import isqrt
from pathlib import Path
import json
import os
import re

from flint import fmpq_mat as M
from .brick_oracle import integrate
from .general_check import fraction
from .oracle import kuhn, require, tetrahedron

CORNERS = list(product(range(2),repeat=3))
FREE = tuple(i for i in range(24) if i not in (0,1,2,13,14,8))
PROBE = [-3,1,1, 0,0,0, 2,0,-2, 0,2,0, -5,9,-6, 2,1,-4, 4,-8,2, -1,0,0]


def identity(n):
    return M([[int(i == j) for j in range(n)] for i in range(n)])


def tables(name):
    src = Path('LocalEdit',name+'.lean').read_text()
    pattern = r'def (\w+) : Matrix \(Fin (\d+)\) \(Fin (\d+)\) [ℤℕ] := !!\[([^]]*)\]'
    found = {}
    for label,n,m,text in re.findall(pattern,src):
        rows = [list(map(int,r.split(','))) for r in text.split(';')]
        require(len(rows) == int(n) and all(len(r)==int(m) for r in rows), 'table length')
        found[label] = M(rows)
    return src,found


def count(entries):
    return sum(m.nrows()*m.ncols() for m in entries.values())


def diag(values):
    return M([[v if i == j else 0 for j in range(len(values))] for i,v in enumerate(values)])


def relabel(A,ids):
    return M([[A[i,j] for j in ids] for i in ids])


def check_brick():
    src,T = tables('BrickData')
    A,R,U,P,V = [T[k] for k in ('A','R','U','T','V')]
    require(set(T) == set('ARUTV'),'unexpected brick table')
    w = [int(v) for v in re.search(r'def w .*?!\[([^]]+)\]',src)[1].split(',')]
    require(len(w) == 16 and min(w) > 0,'nonpositive weight')
    base = M(integrate().tolist())
    require(A == base == M(json.loads(Path('bricks/solver/element.json').read_text())),
            'Q1 quadrature disagrees with certificate')
    rows = []
    for x,y,z in product((-1,1),repeat=3):
        rows.extend(([1,0,0,0,z,-y],[0,1,0,-z,0,x],[0,0,1,y,-x,0]))
    require(R == M(rows) and R.rank() == 6 and A*R == M(24,6), 'rigid basis')
    require(U == R*diag((2,2,2,1,1,1)), 'wrong normalization')
    require(P == 16*(identity(24)-R*(R.transpose()*R).inv()*R.transpose()), 'projector')
    require(V.transpose()*diag(w)*V == 399*(32*A-3*P.transpose()*P), 'SOS discrepancy')
    factors = base.charpoly().factor()[1]
    require(all(f.degree() == 1 for f,k in factors),'unexpected brick factor')
    values = {str(-f[0]/f[1]):k for f,k in factors}
    require(values == {'0':6,'24':2,'44':3,'72':3,'96':1,'144':8,'468':1},'spectrum')
    return {'integer_scalars':count(T)+len(w),'scaled_eigenvalues':values,
            'physical_minimum_positive':'5/78'}


def parts(lam,mu):
    K,S = [],[]
    for pts in kuhn():
        tet = tetrahedron(pts,[CORNERS.index(x) for x in pts],shear=mu,lam=lam)
        require(tet.kden == 6 and abs(tet.sden) == 1,'unit shape scale')
        A = M(24,24)
        B = M(6,24)
        for i,j,w in tet.stiffness:
            A[i,j] += w
        for r,op in enumerate(tet.maps):
            for j,w in op:
                B[r,j] += w*tet.sden
        K.append(A)
        S.append(B)
    return K,S


def check_cube():
    _,T = tables('CubeData')
    low,high,C,B,P,W,L,X,J,G = [T[k] for k in ('low','high','C','B','P','W','F','X','J','G')]
    require(len(T) == 10, 'unexpected cube table')
    order = Path('LocalEdit/CubeOrder.lean').read_text()
    body = order.split('def fwd :')[1].split('def rev :')[0]
    perms = [tuple(map(int,s.split(','))) for s in re.findall(r'!\[([\d, ]+)\]',body)]
    rev = [int(v) for v in re.search(r'def rev .*?!\[([^]]+)\]',order)[1].split(',')]
    require(len(perms) == len(rev) == 6, 'permutation count')
    pieces,stresses = parts(1,1)
    base = sum(pieces,M(24,24))
    require(P == base-pieces[0], 'retained stiffness')
    for k,path in enumerate(kuhn()):
        ids = [CORNERS.index(c) for c in path]
        for a in range(3):
            v = next(j for j in range(3) if path[j][a] != path[j+1][a])
            require(low[k,a] == ids[v] and high[k,a] == ids[v+1], 'edge endpoints')
        grad = C.inv()*stresses[k]
        require(grad.transpose()*C*grad == pieces[k], 'strain convention')
        if not k:
            require(grad == B, 'canonical strain map')
        perm = perms[k]
        require(sorted(perm) == list(range(24)) and
                all(perms[rev[k]][j] == i for i,j in enumerate(perm)), 'inverse permutation')
        require(relabel(base,perm) == base and relabel(pieces[k],perm) == pieces[0],
                'permutation identity')
    require(W*L == 36*identity(6) and W.transpose()*C*W == G, 'metric')
    require(P*X == 1045*B.transpose()*C*W and B*X == W*J, 'response')
    return {'integer_scalars':count(T)+len(rev)+sum(map(len,perms)),
            'verified_axis_orders':len(perms)}


def largest_root(poly):
    """Bracket the largest generalized eigenvalue to absolute width 2^-100."""
    factors = poly.factor()[1]
    candidates = []
    factor_list = []
    for f,n in factors:
        c = [fraction(f[i]) for i in range(f.degree()+1)]
        factor_list.append(([str(z) for z in c],n))
        if len(c) == 2:
            root = -c[0]/c[1]
            candidates.append((root,root))
        else:
            require(len(c) == 3 and c[2] > 0, 'unrecognized factor')
            d = c[1]**2-4*c[2]*c[0]
            require(d > 0, 'unexpected discriminant')
            y = isqrt((d.numerator<<204)//d.denominator)
            candidates.append(tuple((F(t,1<<102)-c[1])/(2*c[2]) for t in (y,y+1)))
    low,high = map(max,zip(*candidates,strict=True))
    require(0 <= high-low <= F(1,1<<100), 'insufficient precision')
    return low,high,sorted(factor_list)


def ratios(lam,mu):
    pieces,_ = parts(lam,mu)
    intact = sum(pieces,M(24,24))
    B = relabel(intact,FREE)
    require(B.rank() == intact.rank() == 18,'bad reference gauge')
    reference = None
    for D in pieces:
        P = intact-D
        A = relabel(P,FREE)
        require(A.rank() == P.rank() == 18, 'gauge missed a mechanism')
        poly = A.solve(B).charpoly()
        if reference is None:
            reference = poly
        require(reference == poly, 'local orientation altered the sharp ratio')
    lo,hi,factors = largest_root(reference)
    e = 3*CORNERS.index((1,0,0))+1
    require(pieces[0][e,e] == lam+3*mu and intact[e,e] == lam+5*mu,
            'single-coordinate witness')
    if (lam,mu) == (3,2):
        u = M(24,1,PROBE)
        whole,remaining = [(u.transpose()*T*u)[0,0] for T in (intact,intact-pieces[0])]
        require(whole == 4275 and remaining == 386 and whole > 11*remaining, 'ratio witness')
    result = {'lambda':lam,'mu':mu,'largest_ratio':float((lo+hi)/2),
              'exact_lower':str(lo),'exact_upper':str(hi)}
    if (lam,mu) in ((1,1),(3,2)):
        result['polynomial_factors_low_to_high_with_multiplicity'] = factors
    return result


def main():
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    pairs = [(-(1<<81)+1,3<<80),(-3,5),(-1,2),(-1,3),(0,1),(1,2),(1,1),(3,2),
             (2,1),(10,1),(100,1),(128,1),(512,1)]
    records = [ratios(a,b) for a,b in pairs]
    unit = next(r for r in records if r['lambda'] == r['mu'])
    lo,hi = F(unit['exact_lower']),F(unit['exact_upper'])
    require((lo-6)**2 <= 18 <= (hi-6)**2 and lo > 6,'equal-modulus constant')
    print(json.dumps({'Q1':check_brick(),'P1':check_cube(),'material_ratios':records,
                      'orientation_tests':6*len(records),
                      'witness_at_lambda_3_mu_2':{'u':PROBE,'intact_over_remaining':'4275/386'}},
                     indent=2))


if __name__ == '__main__':
    main()
