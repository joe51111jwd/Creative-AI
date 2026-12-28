"""An all-unit three-component chain with a length-independent energy gap.

All interior components are free. Verify the periodic P1 displacement,
equilibrated stress and endpoint corrections, then compare the records for
all nominal and selected two-width inputs.
"""
from __future__ import annotations

from collections import Counter
from fractions import Fraction as F
from itertools import product
import json
import os

from editbounds import Region,Tet
from .bridge import EPS
from .general_check import full
from .layers import local,o,section
from .layers_sharp import chain,dual_cost,moment,verify_stress,widths
from .oracle import cross,require
from .oracle import subtract
from .tree_check import Model,work
from .uniform import dot
from .volume import vm2

GAP=F(74360,36*191**2)
RATE=F(129,191)
NARROW=F(1,256)


def scale(k,entries):
    return tuple(F(x,k) for x in entries)


def add(*xs):
    return tuple(sum(j) for j in zip(*xs,strict=True))


TOP=((0,0,0),(0,0,0),scale(573,(-2,-2,0)))
SHIFT=scale(573,(-90,-126,387))
SPIN=scale(573,(-324,264,-6))
S=tuple(scale(191,row) for row in ((0,-4,-774,-2,-198,-174),
                                  (0,8,-246,4,72,90),
                                  (0,-4,-126,-2,126,84)))
TETHER=(0,0,F(-12),0,0,0)
END=add(TETHER,scale(191,(0,-4,0,-2,0,0)))
DELTA=scale(191,(94,122,0,82,0,0))
GAMMA=sum(vm2(q)**2 for q in S)


def trial(n):
    values={}
    r=(0,0,2)
    spin=(0,0,0)
    for j in range(n,-1,-1):
        for name,x,v in zip(section(j),[(0,0,0),(1,0,0),(0,1,0)],TOP,strict=True):
            u=add(r,cross(spin,x),v)
            values.update({(name,k):q for k,q in enumerate(u)})
        r=add(r,cross(spin,(0,0,-1)),SHIFT)
        spin=add(spin,SPIN)
    return values


def check_forces(model,dual):
    """Test full three-component reactions against integrated face tractions."""
    f=Counter()
    for cell,s in zip(model.cells,dual,strict=True):
        v=[model.coordinates[k] for k in cell.nodes]
        x,y,z=(subtract(q,v[0]) for q in v[1:])
        gradients=[cross(y,z),cross(z,x),cross(x,y)]
        require(dot(x,gradients[0])==1,'wrong unit prism determinant')
        gradients.insert(0,tuple(-sum(t) for t in zip(*gradients,strict=True)))
        a,b,c,d,e,g=s
        for node,grad in zip(cell.nodes,gradients,strict=True):
            for j,row in enumerate(((a,d,g),(d,b,e),(g,e,c))):
                f[node,j]+=F(dot(grad,row),6)
    require(+f==Counter(model.loads) and -f==Counter({('R',2):2}),'wrong force balance')


def charge(sig):
    return sum(dual_cost(s,True)/6 for s in sig)


def uniform(model,C,M,m,stats):
    n=4*m
    v=trial(n)
    require(all(not v.get(d,0) for d in model.fixed),'unsupported displacement')
    require(work(model.loads,v)==4+n*RATE,'wrong trial work')
    geometry=Model(model.coordinates,model.cells)
    sig=[geometry.stress(cell,v) for cell in geometry.loc]
    require(sig==[*S*n,END],'trial stress mismatch')
    require(work(geometry.force(v),v)==charge(sig),'incorrect candidate energy')
    dual=[*S*n,TETHER]
    dual[0]=add(dual[0],DELTA)
    dual[-2]=subtract(dual[-2],DELTA)
    check_forces(model,dual)
    L=2*work(model.loads,v)-charge(sig)
    U=charge(dual)
    require(L<=C<=U and U-L==GAP==charge([subtract(a,b) for a,b in zip(dual,sig,strict=True)]),
            'primal-dual identity')
    require(L==4+n*RATE-F(24,36*191**2) and U<=7*m,'analytic energy')
    test=EPS**4+n*GAMMA+vm2(END)**2
    require(test==moment(sig) and test<=13**4*m and 54*GAP<=4,'stress coefficient')
    verify_stress(M,test,54*GAP)
    require(M<=15**4*m,'all-unit stress')
    stats['periodic_elements']+=3*n
    stats['uniform_models']+=1
    return (float(C),float(M)**.25,float(C-L),float(U-C))


def hidden(m,mask,stats):
    parameters=[NARROW if (mask>>j)&1 else F(1) for j in range(m)]
    w=widths(parameters)
    model=chain(w,True)
    fixed=set(model.fixed)
    fixed.update(('L',j) for j in range(3))
    left=Tet(('O0','T0','A0','L'),3,0)
    old=Region({**model.coordinates,'L':(0,0,-1)},[left,*model.cells],fixed,model.loads)
    old_field={(node,2):F(1) for node in model.coordinates if node!='R'}
    forces=local(old,old_field,(3,0))
    require(sum(2*p+q for p,q in zip(w,w[1:]))==12*m,'total volume change')
    active=tuple(sorted((d,old.coordinates[d[0]]) for d in old.fixed))
    visible=(old.cells,tuple(sorted(old.loads.items())),active,forces)
    dofs=[d for d in product(model.coordinates,range(3)) if d not in model.fixed]
    values=full((model,),[{d:1} for d in dofs])
    require(values is not None,'singular post-edit model')
    C,M=values[0],values[-1]
    sol=dict(zip(dofs,values[1:-1],strict=True))
    require(sol[o(0)]==C-2 and sol[o(4*m)]==2,'point identities')
    _,sig,_,_=local(model,sol,(3,0))
    require(M==moment(sig),'wrong exact fourth moment')
    k=mask.bit_count()
    require(C>=4+F(k,3)/NARROW,'work lower bound')
    for j,h in enumerate(parameters):
        if h==NARROW:
            pieces=sig[12*j+3:12*j+9]
            require(max(map(vm2,pieces))>=((1-h)/(2*h))**2,'local stress lower bound')
    require(M>=EPS**4+k*((1-NARROW)/(2*NARROW))**4,'stress lower bound')
    stats['full_solves']+=1
    stats['free_rows']+=len(dofs)
    return model,visible,C,M


def family(m,stats):
    model,reference,C0,M0=hidden(m,0,stats)
    sample=uniform(model,C0,M0,m,stats)
    if m<=4:
        cases=range(1,1<<m)
    else:
        cases=sorted({(1<<m)-1,0b01010101,0b10101010,
                      *(1<<i for i in range(m)),
                      *(sum(1<<((i+j)%m) for j in range(3)) for i in range(m))})
    worst=[10000.]*3
    for mask in cases:
        new,visible,C,M=hidden(m,mask,stats)
        require(reference==visible,'old data changed')
        changed={k for k in new.coordinates if new.coordinates[k]!=model.coordinates[k]}
        cells={j for j,c in enumerate(new.cells) if changed.intersection(c.nodes)}
        require(len(cells)==10*mask.bit_count(),'wrong number of changed cells')
        if mask.bit_count()*3>=m:
            require(C>4*C0 and C-2>4*(C0-2) and M>4**4*M0,'factor-four separation')
            worst=[min(a,b) for a,b in zip(worst,(float(C/C0),float((C-2)/(C0-2)),
                                                   float(M/M0)**.25),strict=True)]
            stats['separated_models']+=1
    return dict(groups=m,edited_widths=len(cases),nominal=sample,minimum_ratios=worst)


def main():
    os.sched_setaffinity(0,{max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    require(GAP<F(57,1000) and GAMMA<500 and vm2(END)<144,'uniform constants')
    require(F(1,9)/NARROW>28 and ((1-NARROW)/(2*NARROW))**4>3*60**4,
            'hidden constants')
    stats=Counter()
    runs=[family(m,stats) for m in (1,2,4,8)]
    print(json.dumps(dict(counts=stats,energy_gap=str(GAP),slab_rate=str(RATE),
                          slab_fourth_moment=str(GAMMA),end_fourth_moment=str(vm2(END)**2),
                          nominal_columns=['C','stress','C-L','U-C'],
                          ratio_columns=['C','point','stress'],runs=runs),indent=2))


if __name__=='__main__':
    main()
