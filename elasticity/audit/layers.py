"""Constant-material P1 obstruction with arbitrarily many independent hidden groups.

An axial unit step on any narrow slab has energy 3h. Its exact work on the
post-deletion displacement is 1. Test both scalar axial fields and a version
with every varying vertex completely free, preserving all support positions.
"""
from __future__ import annotations

from argparse import ArgumentParser
from collections import Counter
from fractions import Fraction as F
from hashlib import sha256
from itertools import combinations, product
import json
import os

from editbounds import Exterior, Green, Region, Tet
from .bridge import EPS
from .general_check import contains, full
from .oracle import cross, require, subtract, tetrahedron
from .uniform import certify_intersection, dot, lattice, plane
from .volume import vm2


def section(j):
    return tuple(k+str(j) for k in 'OAT')


def o(j):
    return 'O'+str(j),2


def widths(parameters):
    result = [F(1)]
    for h in parameters:
        require(0<h<1,'invalid width')
        result.extend((h,h,3-2*h,F(1)))
    return result


def assemble(parameters,free_moving):
    w = widths(parameters)
    n = len(w)-1
    coords = {'L':(0,0,-1),'R':(0,0,n+1)}
    fixed = set(product('LR',range(3)))
    cells = [Tet(('O0','T0','A0','L'),2,2)]
    for j,t in enumerate(w):
        O,A,T = section(j)
        coords.update({O:(0,0,j),A:(1,0,j),T:(0,t,j)})
        transverse = [O,A] if free_moving and j%4 else [O,A,T]
        fixed.update(product(transverse,(0,1)))
        if j<n:
            bot,top = section(j),section(j+1)
            cells.extend(Tet(bot[k:]+top[:k+1],2,2) for k in range(3))
    cells.append(Tet((*section(n),'R'),2,2))
    loads = {o(0):1,o(n):1}
    before = Region(coords,cells,fixed,loads)
    after = Region({v:p for v,p in coords.items() if v!='L'},cells[1:],
                   {d for d in fixed if d[0]!='L'},loads)
    return before,after


def geometry(before,params):
    """Test signed volume, triangular contacts and exact cell intersections."""
    shapes = widths(params)
    scale,points = lattice(before.coordinates)
    expected = [F(1)]
    for a,b in zip(shapes[:-1],shapes[1:],strict=True):
        expected.extend((a,a,b))
    expected.append(F(1))
    require(sum(expected)==2+12*len(params),'changed total volume')
    require(len(points)==len(set(points.values())),'coincident vertices')
    planes = []
    bounds = []
    groups = [set() for _ in params]
    for i,(cell,t) in enumerate(zip(before.cells,expected,strict=True)):
        xyz = [points[v] for v in cell.nodes]
        x,y,z = (subtract(q,xyz[0]) for q in xyz[1:])
        require(dot(cross(x,y),z)==scale**3*t,'wrong signed volume')
        planes.append([plane(xyz,j)[0] for j in range(4)])
        bounds.append((min(q[2] for q in xyz),max(q[2] for q in xyz)))
        if i:
            require(len(set(cell.nodes)&set(before.cells[i-1].nodes))==3,
                    'consecutive tetrahedra miss a face')
        for v in cell.nodes:
            if v.startswith('T') and int(v[1:])%4:
                groups[int(v[1:])//4].add(i)
    require(all(len(g)==10 for g in groups) and
            len(set.union(*groups))==10*len(groups),'parameters share a cell')
    stats = Counter()
    for i,j in combinations(range(len(before.cells)),2):
        common = set(before.cells[i].nodes)&set(before.cells[j].nodes)
        if bounds[i][1]<bounds[j][0]:
            require(not common,'disjoint cells share a node')
            stats['separate_heights']+=1
        else:
            certify_intersection(planes[i],planes[j],{points[v] for v in common})
            stats[('empty','node','edge','face')[len(common)]]+=1
    return stats,groups,expected


def local(model,field,material=(2,2)):
    scale,points = lattice(model.coordinates)
    ids = {d:i for i,d in enumerate(product(points,range(3)))}
    u = [field.get(d,F(0)) for d in ids]
    f = [F(0)]*len(u)
    stresses,forces = [],[]
    for cell in model.cells:
        mu,lam = material
        require((cell.mu,cell.lam)==material,'changed material')
        tet = tetrahedron([points[p] for p in cell.nodes],cell.nodes,scale,mu,1,lam,indices=ids)
        stress = tuple(sum((u[i]*a for i,a in row),F(0))/tet.sden for row in tet.maps)
        stresses.append(stress)
        reaction = Counter()
        for i,j,k in tet.stiffness:
            reaction[i] += u[j]*F(k,tet.kden)
        forces.append(tuple(reaction[ids[d]] for d in product(cell.nodes,range(3))))
        for i,value in reaction.items():
            f[i]+=value
    require(all(f[i]==model.loads.get(d,0) for d,i in ids.items() if d not in model.fixed),
            'nonzero free residual')
    return tuple(u),tuple(stresses),tuple(forces),tuple(f)


def check(model,params,free_moving,volumes,test_boxes):
    before,after = model
    n = 4*len(params)
    dofs = [d for d in product(after.coordinates,range(3)) if d not in after.fixed]
    obs = [{d:1} for d in dofs]
    old = {d:F(int(d[1]==2)) for d in dofs}
    data = local(before,old)
    require(data[1]==((2,2,6,0,0,0),)+((0,)*6,)*(3*n)+((-2,-2,-6,0,0,0),),'old stress')
    old_truth = (F(2),*(old[d] for d in dofs),EPS**4+2*4**4)
    require(full((before,),obs)==old_truth,'old response changed')
    new_truth = full((after,),obs)
    require(new_truth is not None,'singular after removal')
    C,moment = new_truth[0],new_truth[-1]
    v = dict(zip(dofs,new_truth[1:-1],strict=True))
    _,sigma,_,_ = local(after,v)
    require(v[o(n)]==2 and v[o(0)]==C-2,'endpoint displacement')
    require(moment==EPS**4+sum(vm2(s)**2 for s in sigma),'fourth moment')
    low = 4+sum(1/(3*h) for h in params)
    high = 4+(F(3,2) if free_moving else 1)*sum(1/w for w in widths(params)[:-1])
    require(low<=C<=high,'compliance outside analytic bounds')
    factor = F(3,13) if free_moving else F(4,9)
    for j in range(n):
        group = range(3*j,3*j+3)
        require(sum(sigma[k][2]*volumes[k+1]/6 for k in group)==-1,'wrong axial flux')
        for k in group:
            a,b,c = sigma[k][:3]
            require(4*a==b+c,'nonzero xx strain')
            require(vm2(sigma[k])>=factor*c*c,'von Mises lower bound')
        if j%4==1:
            h = params[j//4]
            require(max(abs(sigma[k][2]) for k in group)>=2/h,'insufficient axial stress')
            require(max(vm2(sigma[k]) for k in group)>=factor*4/(h*h),'hidden stress')
    require(moment>=EPS**4+sum((4*factor/h**2)**2 for h in params),'stress floor')
    if test_boxes:
        bits = 220+8*max(h.denominator.bit_length() for h in params)
        rows = [{o(0):1}]
        old_vals = (F(2),F(1),old_truth[-1])
        new_vals = (C,v[o(0)],moment)
        trace = section(0)
        left = Region({p:before.coordinates[p] for p in (*trace,'L')},before.cells[:1],
                      {d for d in before.fixed if d[0] in (*trace,'L')})
        cache = Exterior.prepare(after,trace,rows,bits=bits)
        contains(cache.evaluate(left),old_vals)
        contains(cache.evaluate(Region({},())),new_vals)
        base = Green.prepare(before,rows,bits=bits)
        contains(base.evaluate(),old_vals)
        contains(base.evaluate((0,)),new_vals)
        contains(base.evaluate((0,),project=True),new_vals)
    visible = (tuple(before.coordinates),before.cells,tuple(sorted(before.fixed)),
               tuple(sorted(before.loads.items())),sum(volumes),data)
    if free_moving:
        visible += (tuple((d,before.coordinates[d[0]]) for d in sorted(before.fixed)),)
    return visible,C,moment,len(dofs)


def family(m,powers):
    variants = [tuple([F(1,2)]*m),tuple(F(i+1,2*i+3) for i in range(m))]
    for i,e in product(range(m),powers):
        variants.append(tuple(F(1,2**e) if j==i else F(1,2) for j in range(m)))
    counts = Counter()
    old = {}
    examples = {}
    anchors = {}
    boxes=0
    for ix,params in enumerate(variants):
        first = assemble(params,False)
        stats,groups,sizes = geometry(first[0],params)
        counts.update(stats)
        if ix==0:
            nominal = first[0]
        elif ix>=2:
            i = (ix-2)//len(powers)
            changed = {q for q in first[0].coordinates if
                       first[0].coordinates[q]!=nominal.coordinates[q]}
            require(changed=={'T'+str(4*i+j) for j in (1,2,3)},'other coordinates changed')
            diff = {k for k,c in enumerate(nominal.cells) if changed.intersection(c.nodes)}
            require(diff==groups[i],'other cells changed')
        for f,name in [(False,'axial'),(True,'free_T')]:
            model = assemble(params,True) if f else first
            require(model[0].cells==first[0].cells and model[0].coordinates==first[0].coordinates,
                    'different geometry')
            test_boxes = m<=2 or (m==4 and ix<3)
            visible,C,moment,dofs = check(model,params,f,sizes,test_boxes)
            require(old.setdefault(name,visible)==visible,'hidden observations changed')
            boxes+=5*test_boxes
            if ix==0:
                anchors[name] = dict(free_dofs=dofs,nominal_work=float(C),
                                     visible_sha256=sha256(repr(visible).encode()).hexdigest())
            if ix>=2:
                h=params[i]
                examples.setdefault(name,[]).append((i,(ix-2)%len(powers),float(C*h),
                                                     float(moment*h**4)**.25))
    return dict(parameter_count=m,slabs=4*m,vertices=12*m+5,before_cells=12*m+2,
                six_volume_before=12*m+2,six_volume_after=12*m+1,
                geometries=len(variants),intersection_cases=counts,independent_perturbations=m*len(powers),
                anchors=anchors,scaled_examples=examples,verified_boxes=boxes,full_solves=4*len(variants))


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--groups',nargs='+',type=int,default=[1,2,4,8])
    parser.add_argument('--powers',nargs='+',type=int,default=[4,16,80])
    args = parser.parse_args()
    os.sched_setaffinity(0,{max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    require(min(args.groups)>0 and min(args.powers)>1,'invalid test family')
    tests = [family(m,args.powers) for m in args.groups]
    out = dict(powers=args.powers,example_columns=['group_index','power_index','h*C','h*smooth_stress'],
               total_pairs=sum(sum(row['intersection_cases'].values()) for row in tests),
               full_solves=sum(row['full_solves'] for row in tests),
               verified_boxes=sum(row['verified_boxes'] for row in tests),families=tests)
    print(json.dumps(out,indent=2))


if __name__=='__main__':
    main()
