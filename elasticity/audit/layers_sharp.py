"""Exact complementary stresses and sharp growth for variable-width chains.

Check the candidate stress by integrating its actual nodal forces. Compare to
direct whole-system equilibria and verify both energy-gap identities.
"""
from __future__ import annotations

from collections import Counter
from fractions import Fraction as F
from itertools import product
from math import isqrt
import json
import os

from editbounds import Region,Tet
from .bridge import EPS
from .general_check import full
from .layers import local,o,section
from .oracle import cross,require,subtract
from .uniform import dot
from .volume import vm2

Z=(0,0,1,0,0,0)
PARAMETERS=((2,2),(3,0))  # shear, first Lame constant


def chain(w,free):
    n=len(w)-1
    O,A,_=section(n)
    constraints={('R',j) for j in range(3)}
    xyz={'R':(0,0,n+1)}
    cells=[]
    for j,p in enumerate(w):
        low=section(j)
        xyz.update(zip(low,((0,0,j),(1,0,j),(0,p,j)),strict=True))
        if not free:
            constraints.update(product(low,(0,1)))
        if j<n:
            up=section(j+1)
            cells.extend([(low[0],low[1],low[2],up[0]),(low[1],low[2],up[0],up[1]),
                          (low[2],up[0],up[1],up[2])])
    if free:
        constraints.update(((O,0),(O,1),(A,1)))
    cells.append((*section(n),'R'))
    force={o(0):1,o(n):1}
    return Region(xyz,[Tet(t,*PARAMETERS[free]) for t in cells],constraints,force)


def axial(k,free):
    b=0 if free else k/3
    return b,b,k,0,0,0


def dual_cost(s,free):
    a,b,c,d,e,f=s
    if free:
        return F(a*a+b*b+c*c+2*(d*d+e*e+f*f),6)
    return F(c*c+3*(e*e+f*f),6)


def traction(p,q,free):
    """The vector d=O'-T is an edge in all three cells."""
    t=2*p+q
    if free:
        beta=(1+p*p)**2
        B=(0,p*p/beta,1/beta,0,-p/beta,0)
    else:
        beta=1+3*p*p
        B=(0,0,1/beta,0,-p/beta,0)
    R=subtract(Z,B)
    require(6*dual_cost(B,free)==1/beta,'wrong projection')
    require(6*dual_cost(R,free)==1-1/beta,'projection residual')
    common=tuple(-6*b/t for b in B)
    first=tuple(a-6*b/p for a,b in zip(common,R,strict=True))
    cost=p*dual_cost(first,free)/6+(p+q)*dual_cost(common,free)/6
    require(cost==(1-1/beta)/p+1/(beta*t),'dual cost decomposition')
    require(1/t<=cost<=1/t+1,'per slab estimate')
    return [first,common,common]


def assemble_forces(model,sig,v_trial,expected,free):
    """Gradient by oriented face area, then internal force V sigma grad N."""
    forces=Counter()
    sizes=[]
    for cell,s,target in zip(model.cells,sig,expected,strict=True):
        v=[model.coordinates[k] for k in cell.nodes]
        x,y,z=(subtract(p,v[0]) for p in v[1:])
        g=[cross(y,z),cross(z,x),cross(x,y)]
        d=dot(x,g[0])
        require(d>0,'inverted tetrahedron')
        sizes.append(F(d,6))
        g.insert(0,tuple(-sum(t) for t in zip(*g,strict=True)))
        values=[v_trial.get((node,2),F(0)) for node in cell.nodes]
        dx,dy,dz=(dot(values,t)/d for t in zip(*g,strict=True))
        require(dx==dy==0 and axial(6*dz,free)==target,'trial gradient')
        a,b,c,r,t,u=s
        rows=((a,r,u),(r,b,t),(u,t,c))
        for n,grad in zip(cell.nodes,g,strict=True):
            for j,r in enumerate(rows):
                forces[n,j]+=F(dot(r,grad),6)
    for d in product(model.coordinates,range(3)):
        if d not in model.fixed:
            require(forces[d]==model.loads.get(d,0),'unbalanced candidate stress')
    return sizes


def moment(s):
    return EPS**4+sum(vm2(x)**2 for x in s)


def verify_stress(a,b,rad):
    if a==b:
        return
    # A rational upper bound on the gap between the fourth roots is no
    # larger than a rational lower bound on the square root of rad.
    d=1<<160
    lo=isqrt(isqrt(min(a,b)*d**4//1))
    hi=1+isqrt(isqrt(max(a,b)*d**4//1))
    require(hi-lo<=isqrt(rad*d**2//1),'fourth norm sensitivity bound')


def check(w,free,stats):
    n=len(w)-1
    model=chain(w,free)
    dofs=[d for d in product(model.coordinates,range(3)) if d not in model.fixed]
    obs=[{d:1} for d in dofs]
    data=full((model,),obs)
    require(data is not None,'mechanism')
    C,M=data[0],data[-1]
    u=dict(zip(dofs,data[1:-1],strict=True))
    require(u[o(0)]==C-2 and u[o(n)]==2,'point value mismatch')
    _,actual,_,_=local(model,u,PARAMETERS[free])
    require(M==moment(actual),'wrong stress reference')
    nominal=all(p==1 for p in w) and not free
    v={}
    terms=[]
    trial=[]
    dual=[]
    for j,p in enumerate(w[:-1]):
        q=w[j+1]
        t=2*p+q
        terms.append(1/t)
        trial.extend([axial(-6/t,free)]*3)
        dual.extend(traction(p,q,free))
    if nominal:
        dual=[(0,0,F(-2),0,F(0),F(0))]*(3*n)
        dual[0]=(0,0,F(-2),0,F(-2),F(-2))
        dual[-1]=(0,0,F(-2),0,F(2),F(2))
    dual.append(axial(F(-12),free))
    trial.append(axial(F(-12),free))
    for j in range(n+1):
        for node in section(j):
            v[node,2]=2+sum(terms[j:],F(0))
    V=assemble_forces(model,dual,v,trial,free)
    require(min(V)==min(w)/6,'volume scale')
    L=4+sum(terms)
    require(v[o(n)]+v[o(0)]==L,'trial work')
    def charge(s):
        return sum(v*dual_cost(q,free) for v,q in zip(V,s,strict=True))
    U=charge(dual)
    require(charge(trial)==L and charge(actual)==C,'incorrect primal energy')
    require(L<=C<=U<=L+n,'compliance bound')
    if nominal:
        require(U-L==F(4,3),'nominal dual gap')
    error=[subtract(a,b) for a,b in zip(actual,trial,strict=True)]
    slack=[subtract(a,b) for a,b in zip(dual,actual,strict=True)]
    require(charge(error)==C-L and charge(slack)==U-C,'gap identity')
    factor=9 if free else 6
    for d in error:
        require(vm2(d)<=factor*dual_cost(d,free),'deviator factor')
    bound=factor*(C-L)/min(V)
    require(sum(map(vm2,error))<=bound,'unweighted deviator bound')
    verify_stress(M,moment(trial),bound)
    expected=EPS**4+(12 if free else 8)**4+3*sum(((6 if free else 4)*s)**4 for s in terms)
    require(expected==moment(trial),'trial moment formula')
    stats['systems']+=1
    stats['balanced_cells']+=len(V)
    stats['balanced_free_equations']+=len(dofs)
    stats['gap_equalities']+=2
    stats['nominal_endpoint_corrections']+=nominal
    return C,M,L,U


def widths(params):
    return [F(1)]+[x for h in params for x in (h,h,3-2*h,F(1))]


def family(free):
    stats=Counter()
    examples=[]
    separated=[]
    for m in (1,2,4,8):
        base=[F(1,2)]*m
        C0,S0,_,_=check(widths([F(1)]*m),free,stats)
        C,S,_,_=check(widths([F(1,256)]*((m+1)//2)+[F(1)]*(m//2)),free,stats)
        if not free:
            require(C>2*C0 and C-2>2*(C0-2) and S>16*S0,'two-width ratio')
        separated.append([m,float(C/C0),float((C-2)/(C0-2)),float(S/S0)**.25])
        check(widths(base),free,stats)
        check(widths([F(i+1,2*i+3) for i in range(m)]),free,stats)
        for j,e in product(range(m),(4,16,80)):
            parameters=base.copy()
            parameters[j]=h=F(1,1<<e)
            C,S,L,U=check(widths(parameters),free,stats)
            if j==m-1:
                examples.append([m,e,float(h*C),float(h**4*S)**.25,float(C-L),float(U-L)])
    return dict(counts=stats,scaled=examples,two_width=separated)


def main():
    os.sched_setaffinity(0,{max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    data=dict(scaled_columns=['groups','power','h*C','h*stress','C-L','U-L'],
              two_width_columns=['groups','compliance ratio','displacement ratio','stress ratio'],
              axial=family(False),six_constraints=family(True))
    print(json.dumps(data,indent=2))


if __name__=='__main__':
    main()
