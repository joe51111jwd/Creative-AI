"""Construct compact exact witnesses from a floating-point intact response.

One ordinary Cholesky factorization supplies all proposed changes. After
rounding, no inverse of any global matrix is trusted. Local integer residuals
travel along straight strips of cubes to the clamp. Each exact solve for the
upper certificate has at most 18 free coordinates.
"""
from __future__ import annotations

from argparse import ArgumentParser
from fractions import Fraction as F
from functools import lru_cache
from itertools import product
from math import lcm
import json
import os

from flint import fmpq_mat as M
import numpy as np
from scipy.linalg import cho_factor,cho_solve,solve

from .oracle import Oracle,cross,kuhn,require,tetrahedron
from .rounded_verify import DATA,verify

SHAPE = (5,3,2)
CELLS = (0,5,12,29)
ORIGINS = tuple(product(*(range(n) for n in SHAPE)))
CORNERS = tuple(product(range(2),repeat=3))


def corners(model):
    result = []
    for origin in ORIGINS:
        ids = []
        for v in CORNERS:
            node = model.node[tuple(a+b for a,b in zip(origin,v,strict=True))]
            ids.extend(3*node+k if node>=0 else None for k in range(3))
        result.append(ids)
    return result


@lru_cache(maxsize=None)
def element(k):
    pts = tuple(kuhn())[k]
    tet = tetrahedron(pts,[CORNERS.index(x) for x in pts])
    require(tet.kden == 6,'unit cube scale')
    return [(i,j,10*w) for i,j,w in tet.stiffness]


def responses(model,ids,forces,dtype=np.float64):
    anchor = model.build()
    x = np.zeros((model.n,model.n),dtype=dtype)
    F = np.zeros((model.n,len(forces)),dtype=dtype)
    for i,row in enumerate(anchor.K):
        for j,w in row.items():
            x[i,j] = w
    for j,force in enumerate(forces):
        for i,w in force.items():
            F[i,j] = w
    selected = sorted({i for c in CELLS for i in ids[c] if i is not None})
    ix = {i:j for j,i in enumerate(selected)}
    data = np.column_stack((F,np.eye(model.n,dtype=dtype)[:,selected]))
    ans = cho_solve(cho_factor(x),data)
    return F,ans[:,:len(forces)],ans[:,len(forces):],ix


def predict(model,ids,*,basis=None,index=0,chosen=None):
    F,all_u,G,ix = responses(model,ids,[model.build().f]) if basis is None else basis
    f,u = F[:,index],all_u[:,index]
    single,order,gaps = {},[],[]
    for c in CELLS:
        unique = {}
        for k in range(6):
            terms = element(k)
            local = sorted({j for i,j,w in terms if ids[c][j] is not None})
            free = [ids[c][j] for j in local]
            matrix = [(ids[c][i],ids[c][j],w) for i,j,w in terms if i in local and j in local]
            D = np.zeros((len(free),len(free)),dtype=G.dtype)
            for i,j,w in matrix:
                D[free.index(i),free.index(j)] += w
            columns = G[:,[ix[j] for j in free]]
            a = solve(np.eye(len(free),dtype=G.dtype)-columns[free,:]@D,u[free])
            v = u+columns@(D@a)
            single[c,k] = v
            # Merge structurally identical free operators before numerical ranking.
            unique.setdefault(tuple(sorted(matrix)),(float(f@v),k))
        ranks = sorted(unique.values())
        order.append([k for _,k in ranks])
        gaps.append(ranks[1][0]-ranks[0][0])
    blend = min(range(4),key=lambda j:(gaps[j],CELLS[j]))
    primary = tuple(o[0] for o in order) if chosen is None else tuple(chosen)
    base = sum((single[c,k] for c,k in zip(CELLS,primary,strict=True)),start=-3*u)
    c = CELLS[blend]
    initial = base+(single[c,order[blend][1]]-single[c,primary[blend]])/2
    return primary,base,initial,single


def integers(u,scale):
    return [int(x) for x in np.floor(scale*u+0.5)]


def objective(model,x,scale):
    energy = [sum(10*v*x[i]*x[j] for i,j,v in t.stiffness) for t in model.beam]
    work = sum(x[j]*v for j,v in model.build().f.items())
    offset = 2*scale*work-sum(energy)
    rows = [energy[c*6:c*6+6] for c in CELLS]
    scores = {p:offset+sum(r[k] for r,k in zip(rows,p,strict=True))
              for p in product(range(6),repeat=4)}
    minimum = tuple(min(range(6),key=r.__getitem__) for r in rows)
    return scores,minimum


def trials(model,scale,primary,v,single):
    x = integers(v,scale)
    score,alt = objective(model,x,scale)
    change = sum(single[c,new]-single[c,old] for c,old,new in zip(CELLS,primary,alt,strict=True))
    attempts = []
    for t in range(5):
        y = integers(v+t*change/4,scale)
        other,_ = objective(model,y,scale)
        failures = sum(10000*max(score[p],value) <= 6769*60*scale**2 for p,value in other.items())
        attempts.append((failures,t,y))
    count,t,y = min(attempts)
    return [x,y],count,t


def distribute(model,ids,choice,z,single,scale,source=None):
    """Route exact corrections in units of (8*60*scale)^-1."""
    base = model.build()
    f = base.f if source is None else source
    rho = [scale*f.get(i,0)-sum(w*z[j] for j,w in row.items()) for i,row in enumerate(base.K)]
    charge = [[0]*24 for _ in ORIGINS]
    for c,k in zip(CELLS,choice,strict=True):
        a = integers(single[c,k],scale)
        for i,j,w in element(k):
            s,t = ids[c][i],ids[c][j]
            if s is not None and t is not None:
                rho[s] += w*a[t]
                charge[c][i] += 8*w*(z[t]-a[t])
    incoming = [[0]*12 for _ in ORIGINS]
    for (x,y,h),node in model.node.items():
        if node < 0:
            continue
        b,d = min(y,SHAPE[1]-1),min(h,SHAPE[2]-1)
        c = 6*(x-1)+2*b+d
        for j in range(3):
            r = 3*(2*(y-b)+h-d)+j
            require(ids[c][12+r] == 3*node+j, 'wrong force owner')
            incoming[c][r] += 8*rho[3*node+j]

    for c in reversed(range(len(ORIGINS))):
        b = incoming[c]
        charge[c][12:] = [i+j for i,j in zip(charge[c][12:],b,strict=True)]
        if c < 6:
            continue
        f,m = [0]*3,[0]*3
        for i,(y,h) in enumerate(product((-1,1),repeat=2)):
            load = b[3*i:3*i+3]
            moment = cross((2,y,h),load)
            for j in range(3):
                f[j] += load[j]
                m[j] += moment[j]
        require(all(v%8==0 for v in f+m),'unexpected incoming wrench denominator')
        force = [v//8 for v in f]
        rot = (m[0]//8,m[1]//4,m[2]//4)
        for i,(y,h) in enumerate(product((-1,1),repeat=2)):
            turn = cross(rot,(0,y,h))
            for j in range(3):
                transfer = 2*force[j]+turn[j]
                charge[c][3*i+j] -= transfer
                incoming[c-6][3*i+j] += transfer
    return charge,max(map(abs,rho))


@lru_cache(maxsize=None)
def operator(drop,held):
    P = M(24,24)
    for k in range(6):
        if k != drop:
            for i,j,w in element(k):
                P[i,j] += w
    # Zero displacement on left face or a six-coordinate rigid gauge.
    active = list(range(12,24)) if held else [j for j in range(24) if j not in (0,1,2,13,14,8)]
    R = M([[int(i==j) for j in range(24)] for i in active])
    inverse = R.transpose()*(R*P*R.transpose()).inv()*R
    return P,inverse


def equilibrate(model,ids,choice,primal,single,scale,source=None):
    q,max_rho = distribute(model,ids,choice,primal,single,scale,source)
    cols = []
    drop = dict(zip(CELLS,choice,strict=True))
    total = [0]*model.n
    for c,I in enumerate(ids):
        P,inv = operator(drop.get(c),c < 6)
        rhs = M(24,1,q[c])
        z = inv*rhs
        require(all((P*z)[r,0] == rhs[r,0] for r,j in enumerate(I) if j is not None),
                'local correction incompatible')
        field = M(24,1,[8*primal[j] if j is not None else 0 for j in I])+z
        forces = P*field
        for i,j in enumerate(I):
            if j is not None:
                total[j] += forces[i,0]
        cols.append(list((field/(8*scale)).entries()))
    f = model.build().f if source is None else source
    require(all(v==8*scale*f.get(i,0) for i,v in enumerate(total)),'force assembly')
    den = lcm(*(int(t.q) for row in cols for t in row))
    return den,[[int(t.p)*(den//int(t.q)) for t in row] for row in cols],max_rho


def generate(model,ids,fields,bits):
    scale = 1<<bits
    choice,u,v,single = fields
    candidates,left,step = trials(model,scale,choice,v,single)
    z = integers(u,scale)
    den,blocks,peak = equilibrate(model,ids,choice,z,single,scale)
    data = {'choice':choice,'trial_denominator':scale,'trials':candidates,'primal':z,
            'dual_denominator':den,'cubes':blocks}
    output = {'bits':bits,'uncovered_at_threshold':left,'quarter_step':step,
              'max_scaled_defect':peak,'dual_digits':len(str(den))}
    try:
        result = verify(data)
    except ValueError as exc:
        if str(exc) != 'insufficient separation':
            raise
        output['outcome'] = 'insufficient separation'
    else:
        output.update({k:float(F(result[k])) for k in ('primal','dual','nonwinner_floor','gap')})
        output['outcome'] = 'certified'
    return data,output


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--write',type=type(DATA),help='write one witness to a fresh path')
    parser.add_argument('--bits',type=int,default=20)
    parser.add_argument('--sweep',action='store_true')
    args = parser.parse_args()
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    model = Oracle(*SHAPE)
    ids = corners(model)
    fields = predict(model,ids)
    outputs = []
    for bits in sorted(set([args.bits]+(list(range(9,25)) if args.sweep else []))):
        data,report = generate(model,ids,fields,bits)
        outputs.append(report)
        if args.write and bits == args.bits:
            require(report['outcome'] == 'certified','witness invalid')
            with args.write.open('x') as output:
                output.write(json.dumps(data,separators=(',',':'))+'\n')
            verify(json.loads(args.write.read_text()))
    print(json.dumps(outputs,indent=2))


if __name__ == '__main__':
    main()
