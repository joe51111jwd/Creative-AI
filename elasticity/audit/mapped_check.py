"""Independent assembly of the mapped-port examples and trial verification.

The nodal restrictions use sparse integer coefficients in units of 1/32.
Element forces come from signed opposite-face normals. All restricted
matrices and stress maps are assembled by explicit scalar loops.
"""
from __future__ import annotations

from collections import Counter
from fractions import Fraction as F
from itertools import product
from math import inf,lcm,nextafter
import base64
import struct

from flint import fmpq as Q, fmpq_mat as Mat, fmpz_mat

from .group_check import row
from .oracle import Element, System, cross, exact_integer, kuhn, require, subtract, tetrahedron
from .witness_check import scales,valid

HEADER=('import LocalEdit.Observations\n'
        'open LocalEdit.Witness LocalEdit.Replay LocalEdit.Observed\n'
        'set_option maxRecDepth 65536\nset_option maxHeartbeats 64000000\n').encode()
NODES=tuple(product(range(2),repeat=3))
CELLS=tuple(tuple(NODES.index(p) for p in cell) for cell in kuhn())
TRACE=(4,6,7)
GRID=32


def number(x):
    if isinstance(x,Q):
        return x
    if isinstance(x,int):
        return Q(x)
    return Q(*x.as_integer_ratio())


def directed(x,sign):
    """The closest enclosing binary64 endpoint, cross-checked one step inward."""
    value=F(int(x.p),int(x.q))
    a=float(value)
    b=nextafter(a,sign*inf) if sign*(F(a)-value)<0 else a
    require(sign*(F(b)-value)>=0 and sign*(F(nextafter(b,-sign*inf))-value)<0,
            'nonminimal outward binary64 endpoint')
    return b


def changed_display(group,name,lo,hi,center,radius,truth,stats):
    stats['reduced_'+group+'_'+name]+=1
    old=(directed(lo,-1),directed(hi,1))
    new=(directed(center-radius,-1),directed(center+radius,1))
    best=(directed(truth,-1),directed(truth,1))
    require(old[0]<=new[0]<=best[0]<=best[1]<=new[1]<=old[1],'inward binary64 display')
    stats['binary64_lower_improved']+=new[0]>old[0]
    stats['binary64_upper_improved']+=new[1]<old[1]
    stats['binary64_boxes_improved']+=new!=old
    stats['binary64_improved_'+group+'_'+name]+=new!=old
    stats['binary64_newly_minimal']+=new==best and old!=best
    return new!=old


def trial(record,system,x,h,keep,readings,stats):
    """Full elimination in the independent model, then test the archived P,v,rho."""
    m=len(keep)
    require(record['local']==m and len(set(keep))==m,'incorrect trial dimension')
    decoded=base64.b64decode(record['Pv'],validate=True)
    packed=list(map(number,struct.unpack('<'+'d'*(m*m+m),decoded)))
    inv=Mat(m,m,packed[:m*m])
    v=Mat(m,1,packed[m*m:])
    rho=[Q(x,1<<160) for x in record['rho']]
    require(len(rho)==m and min(rho)>=0,'invalid stored radius')
    f,K=system.f,system.K
    private=[i for i in range(len(x)) if i not in keep]
    def block(rows,cols):
        return Mat([[K[i].get(j,0) for j in cols] for i in rows])
    coupling=block(private,keep)
    rhs=Mat([[f.get(i,0)]+[K[i].get(j,0) for j in keep] for i in private])
    eliminated=block(private,private).solve(rhs)
    e0=Mat(len(private),1,[eliminated[i,0] for i in range(len(private))])
    R=Mat([r[1:] for r in eliminated.tolist()])
    ft=Mat(m,1,[f.get(j,0) for j in keep])
    y=Mat(m,1,[Q(x[i],h) for i in keep])
    scale=Q(1,system.denominator)
    A=(block(keep,keep)-coupling.transpose()*R)*scale
    g=(ft-coupling.transpose()*e0)*scale
    require(A*y==g and (e0-R*y).entries()==[Q(x[i],h) for i in private],
            'Schur displacement mismatch')
    defect=inv*A
    for i in range(m):
        defect[i,i]-=1
    residual=inv*(g-A*v)
    for i,d in enumerate(defect.tolist()):
        require(sum(map(abs,d))<1,'inverse contraction failed')
        bound=abs(residual[i,0])+sum(abs(t)*rad for t,rad in zip(d,rho,strict=True))
        require(bound<=rho[i],'radius propagation failed')
        require(abs(y[i,0]-v[i,0])<=rho[i],'exact unknown outside proposed radius')
        stats['checked_trial_coordinates']+=1
    c=sum(f.get(i,0)*e0[j,0] for j,i in enumerate(private))*scale
    affines=[(c,g.transpose())]
    for form in readings:
        J=Mat([[number(form.get(i,0)) for i in private]])
        B=Mat([[number(form.get(i,0)) for i in keep]])
        affines.append(((J*e0)[0,0],B-J*R))
    narrower=False
    display=False
    for i,(offset,L) in enumerate(affines):
        center=offset+(L*v)[0,0]
        radius=sum(abs(w)*z for w,z in zip(L.entries(),rho,strict=True))
        lo,hi=Q(record['lo'][i]),Q(record['hi'][i])
        require(lo+hi==2*center and 2*radius<=hi-lo,'archived linear pushforward')
        if not i:
            require(2*radius==hi-lo,'different work radius')
        stats['affine_centers']+=1
        stats['affine_radii_strictly_tighter']+=2*radius<hi-lo
        if 2*radius<hi-lo:
            narrower=True
            display|=changed_display(record['group'],('work','first','second')[i],lo,hi,
                                     center,radius,Q(record['truth'][i]),stats)
    if narrower:
        stats['models_with_tighter_linear_box']+=1
        stats['models_with_tighter_binary64_box']+=display
    stats['checked_trial_matrices']+=1


def exterior():
    cells=[(v,F(i+5,8),F(3,7)) for i,v in enumerate(CELLS)]
    rows=({(5,0):F(2,9),(4,1):F(1,6),(5,2):F(-1,7)},
          {(6,2):F(-1),(5,1):F(3,7)},
          {(4,0):F(1),(7,2):F(-2,3)})
    return dict(enumerate(NODES)),cells,rows


def patch(rng,i):
    """Reconstruct rational vertices and ties from the experiment seed."""
    group=('matching','interpolated','constrained','signed')[i%4]
    depth=i//4
    xyz={j:NODES[j] for j in TRACE}
    dx=2 if depth%23==0 else rng.randint(12,99)
    xyz[8]=(1+F(dx,32),F(rng.randint(8,31),32),F(rng.randint(1,24),32))
    simplices=[TRACE+(8,)]
    for node in range(9,9+depth%3):
        parent=simplices.pop(rng.randrange(len(simplices)))
        xyz[node]=tuple(sum(F(xyz[j][k]) for j in parent)/4 for k in range(3))
        for j in parent:
            simplices.append(tuple(k for k in parent if k!=j)+(node,))
    cells=[]
    for corners in simplices:
        mu=F(rng.randint(3,24),8)
        lam=mu*(F(-1,3),0,1,2)[rng.randrange(4)]
        cells.append((corners,mu,lam))
    top=max(xyz)
    f={(8,0):-F(4097+i,4096),(8,2):F(rng.randint(-8,8),9),
       (top,1):F(rng.randint(-12,12),11),(6,0):F(1,12)}
    first={(7,0):F(1,3),(8,2):F(-4,5)}
    second={(top,0):F(rng.randint(-5,5),4),(6,1):F(-2,7)}
    a,b=2*rng.randint(1,5),rng.randint(1,4)
    return group,(xyz,cells,(f,first,second)),a,b


def ties(xyz,group,a,b,stats):
    active=[node for node in xyz if node!=4 or group!='constrained']
    column={node:3*(i+1) for i,node in enumerate(active)}
    def identity(node,axis):
        return ((column[node]+axis,GRID),) if node in column else ()
    local={(n,j):identity(n,j) for n,j in product(xyz,range(3))}
    full={(n,j):() for n,j in product(range(4),range(3))}
    for j in range(3):
        full[5,j]=((j,GRID),)
    following={4:6,6:7,7:4}
    for node,axis in product(TRACE,range(3)):
        tied=local[node,axis]
        if group=='interpolated':
            tied=((column[node]+axis,GRID-a),(column[following[node]]+axis,a))
        if group=='signed':
            other=(axis+1)%3
            tied=((column[node]+axis,GRID-a),(column[8]+axis,a),
                  (column[node]+other,b),(column[8]+other,-b))
        full[node,axis]=tied
        require(sum(v for _,v in tied)==(GRID if node in active else 0),'wrong translation weight')
        for k in range(3):
            require(sum(v for q,v in tied if q%3==k)==GRID*int(k==axis and node in active),
                    'tie changes a uniform translation')
        stats['trace_rows']+=1
        stats['negative_tie_entries']+=sum(v<0 for _,v in tied)
    return len(active)*3+3,full,local


def elements(region,tie,stats):
    xyz,cells,rows=region
    scale=lcm(*(F(x).denominator for p in xyz.values() for x in p))
    ints={k:tuple(int(scale*c) for c in p) for k,p in xyz.items()}
    total=0
    result=[]
    for nodes,mu,lam in cells:
        coords=[ints[v] for v in nodes]
        a,b,c=(subtract(q,coords[0]) for q in coords[1:])
        total+=abs(sum(u*v for u,v in zip(cross(a,b),c,strict=True)))
        den=lcm(mu.denominator,lam.denominator)
        local=tuple(tie[d] for d in product(nodes,range(3)))
        raw=tetrahedron(coords,range(4),scale,int(den*mu),den,int(den*lam))
        stiff=Counter()
        for i,j,c in raw.stiffness:
            for s,t in local[i]:
                for u,v in local[j]:
                    stiff[s,u]+=t*v*c
        maps=[]
        for comp in raw.maps:
            accum=Counter()
            for i,z in comp:
                for s,t in local[i]:
                    accum[s]+=z*t
            maps.append(tuple(sorted((k,v) for k,v in accum.items() if v)))
        result.append(Element(tuple((s,u,z) for (s,u),z in stiff.items() if z),raw.kden*GRID*GRID,
                              tuple(maps),raw.sden*GRID))
        stats['negative_lame_cells']+=int(lam<0)
    expected=xyz[8][0]-1 if 8 in xyz else 6
    require(F(total,scale**3)==expected,'cell volume mismatch')
    return result


def assemble(r,rng,stats):
    i=r['index']
    kind,local,a,b=patch(rng,i)
    base=exterior()
    require(kind==r['group'] and r['trace']==9 and len(local[1])==r['cells'],'bad patch record')
    n,W,V=ties(local[0],kind,a,b,stats)
    require(n==3+r['local'],'invalid mapped size')
    forces=[Counter() for _ in range(3)]
    tets=[]
    for region,tie in ((base,W),(local,V)):
        tets.extend(elements(region,tie,stats))
        for j,form in enumerate(region[2]):
            for dof,scalar in form.items():
                for k,value in tie[dof]:
                    forces[j][k]+=scalar*F(value,GRID)
    B=lcm(*(e.kden for e in tets),*(w.denominator for f in forces for w in f.values()))
    K=[Counter() for _ in range(n)]
    for e in tets:
        scale=B//e.kden
        for i,j,v in e.stiffness:
            K[i][j]+=v*scale
    require(all(a==K[j][i] for i,t in enumerate(K) for j,a in t.items()),'nonsymmetric assembly')
    require(fmpz_mat([[r[j] for j in range(n)] for r in K]).det()>0,'singular full system')
    f={k:int(v*B) for k,v in forces[0].items() if v}
    stats[kind]+=1
    return System(K,B,f,(),tets),forces[1:]


def mapped_source(r,rng,bounds,stats):
    system,readings=assemble(r,rng,stats)
    x,h=system.solve()
    n=len(x)
    C,M=system.outputs(x,h)
    actual=(C,*(sum(F(x[j],h)*v for j,v in form.items()) for form in readings),M)
    require(actual==tuple(map(F,r['truth'])),'mapped reference differs')
    require(valid(*bounds,actual),'mapped box miss')
    trial(r,system,x,h,list(range(3,n)),readings,stats)
    k,s=scales(system)
    k=lcm(k,*(v.denominator for form in readings for v in form.values()))
    eq=system.equation_string(k)
    sig=system.stress_string(s)
    def probe(form):
        terms=[]
        for j,c in sorted(form.items()):
            if c:
                z=exact_integer(c.numerator*k,c.denominator)
                terms.append(f'({j},{z})')
                stats['probe_entries']+=1
                stats['negative_probe_entries']+=int(z<0)
        return '['+','.join(terms)+']'
    values=' '.join(map(str,x))
    tag='Mapped'+str(r['i'])
    body=f'''namespace {tag}
noncomputable def values : Nat → Int := nodal% "{values}"
noncomputable def model : Field := ⟨values,{h},{k},{s},equations% "{eq}",stresses% "{sig}",0,0⟩
noncomputable def probes : Rows := ⟨{probe(readings[0])},{probe(readings[1])},{k}⟩
noncomputable def box : Row := {row(bounds)}
theorem fullCheck : Confirmed model probes box := sound (by decide +kernel)
#print axioms fullCheck
end {tag}
'''
    return body.encode(),n,len(system.tets)
