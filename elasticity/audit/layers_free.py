"""Every interior scalar is free. Verify face compatibility and stress transfer.

Uses exactly the layer geometries in audit.layers. Compare support at both
end sections to the minimum of six scalar constraints after removal.
"""
from __future__ import annotations

from argparse import ArgumentParser
from collections import Counter
from fractions import Fraction as F
from hashlib import sha256
from itertools import combinations
import json
import os

from editbounds import Exterior, Green, Region, Tet
from .bridge import EPS
from .general_check import contains, full
from .layers import assemble, local, o, section, widths
from .oracle import cross, require, subtract
from .uniform import dot
from .volume import vm2


def model(params,minimal):
    n = 4*len(params)
    endpoints = {'L','R',*section(0),*section(n)}
    regions=[]
    for r in assemble(params,True):
        fixed = {d for d in r.fixed if d[0] in endpoints}
        cells = r.cells
        if minimal:
            O,A,_ = section(n)
            fixed = {d for d in fixed if d[0] in ('L','R',O) or d==(A,1)}
            cells = [Tet(c.nodes,3,0) for c in cells]
            require(len(fixed)==6+3*('L' in r.coordinates),'wrong scalar support count')
        regions.append(Region(r.coordinates,cells,fixed,r.loads))
    return regions


def components(stress,direction):
    x,y,z = direction
    a,b,c,d,e,f = stress
    val = a*x*x+b*y*y+c*z*z+2*(d*x*y+e*y*z+f*x*z)
    mean = (a+b+c)/3
    dev = val/dot(direction,direction)-mean
    require(9*dev*dev<=4*vm2(stress),'directional deviator limit')
    return mean,dev


def check_edges(model,stress,values,material):
    mu,lam = material
    bulk3 = 3*lam+2*mu
    comparisons = 0
    for j,left in enumerate(model.cells[:-1]):
        shared = sorted(set(left.nodes)&set(model.cells[j+1].nodes))
        require(len(shared)==3,'missing common face')
        M2 = max(vm2(stress[j]),vm2(stress[j+1]))
        a,b,c = [model.coordinates[k] for k in shared]
        normal = cross(subtract(a,c),subtract(b,c))
        p,d = components(stress[j],normal)
        q,e = components(stress[j+1],normal)
        require(2*p/bulk3-d/(2*mu)==2*q/bulk3-e/(2*mu),'shared-face strain mismatch')
        require((3*mu*(p-q))**2<=bulk3**2*M2,'pressure jump bound')
        for a,b in combinations(shared,2):
            v = subtract(model.coordinates[a],model.coordinates[b])
            jump = [values.get((a,i),F(0))-values.get((b,i),F(0)) for i in range(3)]
            strain = dot(jump,v)/dot(v,v)
            p,d = components(stress[j],v)
            q,e = components(stress[j+1],v)
            require(strain==p/bulk3+d/(2*mu)==q/bulk3+e/(2*mu),'edge strain mismatch')
            comparisons+=1
    return comparisons


def check_widths(stress,params,material):
    mu,lam = material
    amax = F(3*lam+2*mu,3*mu)
    total = F(0)
    w = widths(params)
    for j,p in enumerate(w[:-1]):
        a,b,c = stress[3*j:3*j+3]
        require(p*(a[2]+b[2])+w[j+1]*c[2]==-6,'wrong integrated stress')
    for i,h in enumerate(params):
        start = 3*(4*i+1)
        neck = stress[start:start+3]
        next_slab = stress[start+3:start+6]
        s = neck+next_slab
        p = [sum(t[:3])/3 for t in s]
        da = [t[2]-q for t,q in zip(s,p,strict=True)]
        weights = (-F(1,3),)*3+(h/3,h/3,1-2*h/3)
        require(dot(weights,range(6))==4-h,'weighted distance')
        require(dot(weights,[t[2] for t in s])==2/h-2,'wrong mean stress difference')
        M2 = max(map(vm2,neck+next_slab))
        require(dot(weights,p)**2<=((4-h)*amax)**2*M2,'mean pressure difference')
        require(9*dot(weights,da)**2<=16*M2,'mean axial deviator difference')
        require((2/h-2)**2<=((4-h)*amax+F(4,3))**2*M2,'mean axial stress bound')
        factor = 4 if lam else 2
        require(M2>=((1-h)/(factor*h))**2,'insufficient deviator stress')
        total += ((1-h)/(factor*h))**4
    return total


def check(params,test_boxes,minimal):
    before,after = model(params,minimal)
    mu,lam = material = (3,0) if minimal else (2,2)
    n = 4*len(params)
    interior = set(v for j in range(1,n) for v in section(j))
    require(all(d[0] not in interior for d in before.fixed),'restrained interior vertex')
    dofs = [(v,k) for v in after.coordinates for k in range(3) if (v,k) not in after.fixed]
    require(len(dofs)==9*(n-1)+6+9*minimal,'free scalar count')
    rows = [{d:1} for d in dofs]
    old = {d:F(int(d[1]==2)) for d in dofs}
    archived = local(before,old,material)
    require(archived[1]==((lam,lam,6,0,0,0),)+((0,)*6,)*(3*n)+((-lam,-lam,-6,0,0,0),),
            'old stress')
    intact = full((before,),rows)
    require(intact==(F(2),*(old[d] for d in dofs),EPS**4+2*(2*mu)**4),'old equilibrium')
    truth = full((after,),rows)
    require(truth is not None,'unstable post-deletion model')
    u = dict(zip(dofs,truth[1:-1],strict=True))
    _,sig,_,_ = local(after,u,material)
    C,moment = truth[0],truth[-1]
    require(u[o(n)]==2 and u[o(0)]==C-2,'endpoint displacements')
    require(4+sum(1/(3*h) for h in params)<=C<=4+F(3,mu)*sum(1/p for p in widths(params)[:-1]),
            'compliance estimate')
    require(moment==EPS**4+sum(vm2(s)**2 for s in sig),'stress moment')
    edges = check_edges(after,sig,u,material)
    require(moment>=EPS**4+check_widths(sig,params,material),'global stress floor')
    if test_boxes:
        bits = 256+12*max(h.denominator.bit_length() for h in params)
        rows = [{o(0):1}]
        values0 = (intact[0],F(1),intact[-1])
        values1 = (C,C-2,moment)
        trace = section(0)
        removed = Region({v:before.coordinates[v] for v in (*trace,'L')},before.cells[:1],
                         {d for d in before.fixed if d[0] in (*trace,'L')})
        ext = Exterior.prepare(after,trace,rows,bits=bits)
        contains(ext.evaluate(removed),values0)
        contains(ext.evaluate(Region({},())),values1)
        cache = Green.prepare(before,rows,bits=bits)
        contains(cache.evaluate(),values0)
        contains(cache.evaluate((0,)),values1)
        contains(cache.evaluate((0,),project=True),values1)
    visible = (tuple(before.coordinates),before.cells,tuple(sorted(before.loads.items())),
               tuple((d,before.coordinates[d[0]]) for d in sorted(before.fixed)),archived)
    return visible,C,moment,edges,len(dofs)


def family(m,powers,minimal):
    cases = [tuple([F(1,2)]*m),tuple(F(i+1,2*i+3) for i in range(m))]
    for i in range(m):
        for e in powers:
            cases.append(tuple(F(1,2**e) if j==i else F(1,2) for j in range(m)))
    totals=Counter()
    examples=[]
    for ix,params in enumerate(cases):
        selected = m<=2 or (m==4 and ix<3)
        visible,C,M,edges,dofs=check(params,selected,minimal)
        if ix==0:
            common=visible
        require(visible==common,'old observations changed')
        totals['full_solves']+=2
        totals['verified_boxes']+=5*selected
        totals['edge_comparisons']+=edges
        totals['face_comparisons']+=edges//3
        totals['bottleneck_pairs']+=m
        if ix>=2:
            i,k = divmod(ix-2,len(powers))
            h=params[i]
            examples.append([i,powers[k],float(C*h),float(M*h**4)**.25])
    return dict(groups=m,cases=len(cases),free_dofs=dofs,**totals,
                old_data_sha256=sha256(repr(common).encode()).hexdigest(),scaled_examples=examples)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--minimal',action='store_true')
    args = parser.parse_args()
    os.sched_setaffinity(0,{max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    families=[family(m,(4,16,80),args.minimal) for m in (1,2,4,8)]
    totals={k:sum(c[k] for c in families)
            for k in ('cases','full_solves','verified_boxes','edge_comparisons',
                      'face_comparisons','bottleneck_pairs')}
    print(json.dumps(dict(**totals,minimal=args.minimal,
                          columns=['group','power','h*C','h*stress'],families=families),
                     indent=2))


if __name__=='__main__':
    main()
