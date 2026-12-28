"""Independent exact three-load reference for all 1,296 geometric choices."""
from __future__ import annotations

from fractions import Fraction as F
from hashlib import sha256
from itertools import combinations, product
from pathlib import Path
import json
import os
import sys

from flint import fmpq_mat as M

from .load_region import NEXT, PAIRS, read, setup
from .oracle import Oracle, require
from .rounded_outputs import FORCES
from .rounded_verify import CELLS, N, SHAPE


def to_fraction(x):
    return F(int(x.p),int(x.q))


def verify_psd(A):
    require(A==A.transpose(),'nonsymmetric work data')
    for size in range(1,4):
        for ids in combinations(range(3),size):
            minor = M(size,size,[A[i,j] for i in ids for j in ids])
            require(minor.det()>=0,'failed semidefinite comparison')


def true_minimum(A,R):
    """Minimum of the compliance difference, from all stationary points and edges."""
    c,a,b,d,e,h = (to_fraction(A[i,j]) for i,j in PAIRS)
    points = list(product((-R,R),repeat=2))
    for end in (-R,R):
        if d:
            points.append((-(a+e*end)/d,end))
        if h:
            points.append((end,-(b+e*end)/h))
    det = d*h-e*e
    if det:
        points.append(((e*b-h*a)/det,(e*a-d*b)/det))
    # A stationary line of a singular quadratic also meets the boundary.
    return min((c+2*(a*x+b*y+e*x*y)+d*x*x+h*y*y,x,y) for x,y in points
               if abs(x)<=R and abs(y)<=R)


def system(model,choice):
    sys = model.build(holes=[6*c+k for c,k in zip(CELLS,choice,strict=True)])
    loads = [sys.f,*({j:60} for j in sys.observations)]
    require(tuple(loads)==FORCES and sys.denominator==60,'different physical loads')
    A = M(N,N)
    for i,row in enumerate(sys.K):
        for j,x in row.items():
            A[i,j]=x
    return A,M(N,3,[f.get(j,0) for j in range(N) for f in loads])


def exact(model,p):
    A,B = system(model,p)
    X = A.solve(B,algorithm='dixon')
    require(A*X==B,'nonzero whole-model residual')
    G = (B.transpose()*X)/60
    require(G==G.transpose(),'failed reciprocity')
    return A,B,G


def check_trial_matrices(A,B,G,U,D,V,coeffs):
    for trial,terms in zip(V,coeffs,strict=True):
        work = B.transpose()*trial
        lower = (work+work.transpose())*D-trial.transpose()*(A*trial)
        gap = lower-U
        require(tuple(gap[i,j] for i,j in PAIRS)==terms,'wrong quadratic coefficient')
        verify_psd(G-lower/(60*D*D))


def run():
    os.sched_setaffinity(0,{max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    model = Oracle(*SHAPE)
    D,winners,U,v,y,z = read()
    U = M(U)
    _,_,fixed,_,shifted = setup()
    zero = [0]*N
    V = [M([x,zero,zero]).transpose() for x in v[:2]]
    V.extend(M([x,y,z]).transpose() for x in v)
    expected = json.loads(Path(__file__).with_name('load_switch.json').read_text())
    R = F(1,40)
    certified = F(expected['uniform_exclusion']['uniform_gap'])
    digest = sha256()
    nearest = None
    rest = 0
    for i,p in enumerate([*winners,*fixed],1):
        A,B,G = exact(model,p)
        digest.update((' '.join(str(G[j,k]) for j,k in PAIRS)+'\n').encode())
        if p in winners:
            if p==winners[0]:
                baseline = G
            require(G==baseline,'wrong permanent tie')
            verify_psd(U/(60*D*D)-G)
            continue
        check_trial_matrices(A,B,G,U,D,V,(*fixed[p],*shifted[p]))
        J = G-baseline
        if p==NEXT:
            nums = [to_fraction(J[i,j])*expected['denominator'] for i,j in PAIRS]
            require(nums==expected['numerators'],'different switch curve')
        else:
            q,x,y = true_minimum(J,R)
            require(q>=certified,'inadequate uniform exclusion')
            if nearest is None or (q,p)<nearest[:2]:
                nearest = q,p,x,y
            rest+=1
        if i%256==0:
            print(i,'whole systems checked',file=sys.stderr,flush=True)
    require(rest==1293,'missed a competitor')
    gap,p,x,y = nearest
    return dict(exact_models=1296,load_vectors=3,free_equations=1296*3*N,
                gram_entries=1296*6,upper_triangle_sha256=digest.hexdigest(),
                polynomial_coefficients=1294*5*6,
                semidefinite_principal_minors=7*(1294*5+2),
                excluded_over_square=rest,halfwidth=str(R),
                closest_excluded_choice=p,closest_point=[str(x),str(y)],
                exact_difference=str(gap),approximate_difference=float(gap))


if __name__=='__main__':
    print(json.dumps(run(),indent=2))
