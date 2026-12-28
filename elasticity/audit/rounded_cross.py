"""Compare the standalone integer three-field records to signed-normal FE solves."""
from __future__ import annotations

from dataclasses import replace
from fractions import Fraction as F
from hashlib import sha256
from itertools import product
from math import lcm
import json
import os

from flint import fmpq as Q, fmpq_mat as M

from .interaction_check import psd
from .oracle import Oracle, require
from .rounded_outputs import DATA, FORCES, check_outputs
from .rounded_verify import DATA as PRIMARY, verify

CELLS = (0,5,12,29)
SHAPE = (5,3,2)


def compare(model,data,choice):
    holes = [6*c+k for c,k in zip(CELLS,choice,strict=True)]
    system = model.build(holes=holes)
    require(FORCES == (system.f,*({j:60} for j in system.observations)),'wrong applied loads')
    states = []
    for f in FORCES:
        ref = replace(system,f=f)
        x,h = ref.solve()
        require(ref.residual_l1(x,h)==0,'nonzero full residual')
        states.append((x,h))
    y = system.outputs(*states[0])
    d = data['denominator']
    blocks = data['fields']
    cert = data['certificate']
    for i,(a,b,h) in enumerate(cert['bounds']):
        if i == 3:
            require(F(max(0,a),h)**4 <= y[i] <= F(b,h)**4,'stress miss')
        else:
            require(F(a,h) <= y[i] <= F(b,h),'linear output miss')
    rhs = M(model.n,3)
    for j,f in enumerate(FORCES):
        for i,v in f.items():
            rhs[i,j] = Q(v,60)
    U = M([[Q(x[i],h) for x,h in states] for i in range(model.n)])
    exact = rhs.transpose()*U
    center = M(cert['linear_numerators'])/(60*d*d)
    H = M(cert['gap_numerators'])/(60*d*d)
    error = exact-center
    psd(error)
    psd(H-error)
    common = lcm(d,*(h for _,h in states))
    midgap = [[0]*3 for _ in range(3)]
    actual_moment = (2*d//1000)**4
    corners = list(product(range(2),repeat=3))
    for c,origin in enumerate(product(*(range(n) for n in SHAPE))):
        idx = {}
        for j,v in enumerate(corners):
            n = model.node[tuple(x+z for x,z in zip(origin,v,strict=True))]
            if n>=0:
                for t in range(3):
                    idx[3*n+t] = 3*j+t
        sums,delta = [],[]
        for load,(x,h) in zip(blocks,states,strict=True):
            s = {k:load['primal'][k]+load['cubes'][c][j] for k,j in idx.items()}
            sums.append(s)
            delta.append({k:2*x[k]*(common//h)-val*(common//d) for k,val in s.items()})
        for k in range(6):
            if 6*c+k in holes:
                continue
            t = model.beam[6*c+k]
            a,b,e,g,j,r = [sum(v*sums[0][i] for i,v in row) for row in t.maps]
            vm_twice = 3*(a*a+b*b+e*e+2*(g*g+j*j+r*r))-(a+b+e)**2
            require(abs(t.sden)==1 and vm_twice%2==0,'integer stress normalization')
            actual_moment += (vm_twice//2)**2
            for i,j in product(range(3),repeat=2):
                midgap[i][j] += sum(w*delta[i][u]*delta[j][v] for u,v,w in t.stiffness)
    require(M(midgap)/(6*common**2)==H,'four times midpoint Gram differs')
    require(actual_moment == cert['moment_numerator'],'wrong midpoint stress moment')
    return y


def main():
    os.sched_setaffinity(0,{max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    data = json.loads(DATA.read_text())
    primary = verify(json.loads(PRIMARY.read_text()))
    check_outputs(data)
    model = Oracle(*SHAPE)
    a,b = [compare(model,data,choice) for choice in primary['survivors']]
    require(a == b,'different tied equilibrium outputs')
    summary = {'primary_sha256':sha256(PRIMARY.read_bytes()).hexdigest(),
               'three_load_sha256':sha256(DATA.read_bytes()).hexdigest(),
               'models':2,'whole_system_solves':6,'exact_force_equations':1080,
               'gram_principal_minors':28,'exact_midpoint_gram_entries':18,
               'midpoint_vm4_terms':352,
               'equilibrium_checks':'zero residual, signed-normal assembly',
               'display':[float(x) for x in a[:3]]+[float(a[3])**.25]}
    print(json.dumps(summary,indent=2))


if __name__ == '__main__':
    main()
