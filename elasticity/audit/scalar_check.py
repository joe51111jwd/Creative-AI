"""Exhaustive signed/unsigned byte checks for the constitutive law and screening."""
from __future__ import annotations

from argparse import ArgumentParser
from collections import Counter
from hashlib import sha256
from itertools import product
from pathlib import Path
import json
import os
import warnings

import numpy as np
from flint import fmpq as Q, fmpq_mat

from editbounds.decision import Policy
from editbounds.model import p1,vm2
from editbounds.verified import Bounds
from .oracle import require

XYZ=((0,0,0),(1,0,0),(0,1,0),(0,0,1))
GRAD=((-1,-1,-1),*XYZ[1:])
AXES=tuple(product(range(4),range(3)))
VOIGT=((0,0),(1,1),(2,2),(0,1),(1,2),(2,0))


def coefficient(mu,lam):
    """Analytic isotropic bilinear form, evaluated on the coordinate simplex."""
    matrix=[]
    for i,r in AXES:
        a=GRAD[i]
        row=[]
        for j,s in AXES:
            b=GRAD[j]
            c=mu*((r==s)*sum(x*y for x,y in zip(a,b,strict=True))+a[s]*b[r])+lam*a[r]*b[s]
            row.append(Q(c,6))
        matrix.append(row)
    stress=[]
    for r,s in VOIGT:
        row=[]
        for j,k in AXES:
            g=GRAD[j]
            row.append(mu*((r==k)*g[s]+(s==k)*g[r])+lam*(r==s)*g[k])
        stress.append(row)
    return fmpq_mat(matrix),fmpq_mat(stress)


K1,S1=coefficient(1,0)
K2,S2=coefficient(0,1)


def domain(dtype,pilot):
    info=np.iinfo(dtype)
    values=range(info.min,info.max+1)
    if pilot:
        values=sorted({info.min,info.min+1,0,1,2,3,63,64,120,127,info.max-1,info.max})
    return [(dtype(i),i) for i in values]


def verify(dtype_a,dtype_b,pilot):
    test_a,test_b=domain(dtype_a,pilot),domain(dtype_b,pilot)
    stats=Counter()
    shape=np.array(XYZ,dtype=dtype_a)
    policy=Policy((0,0))
    band=Policy((0,np.uint8(173),0))
    left={i:Bounds((v,0),(v,0)) for v,i in test_a}
    right={i:Bounds((v,0),(v,0)) for v,i in test_b}
    for (a,x),(b,y) in product(test_a,test_b):
        stats['pairs']+=1
        if x>0 and 3*y+2*x>0:
            result=p1(shape,a,b)
            require(result.vol==Q(1,6) and result.K==K1*x+K2*y and result.stress==S1*x+S2*y,
                    'typed constitutive map differs')
            stats['elements']+=1
        else:
            try:
                p1(shape,a,b)
            except ValueError:
                stats['invalid_modulus_refusals']+=1
            else:
                raise AssertionError('nonpositive bulk or shear accepted')
        expected=(x-y)**2+3*(x*x+2*y*y)
        require(vm2([a,b,a,b,a,b])==expected,'stress arithmetic')
        verdict='discard' if x>=y else 'update'
        require(policy.action(left[x],right[y])==verdict,'inconsistent tie or ranking')
        u,v=(a,b) if x<=y else (b,a)
        box=Bounds((0,u,0),(0,v,0))
        require(band.too_wide(box)==(abs(x-y)>173),'wrapped interval width')
        stats['wide_boxes']+=abs(x-y)>173
        stats['discarded']+=x>=y
        stats['updated']+=x<y
        stats['squared_von_mises']+=1
    return stats


def main():
    p=ArgumentParser(description=__doc__)
    p.add_argument('--pilot',action='store_true')
    args=p.parse_args()
    os.sched_setaffinity(0,{max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    files=['editbounds/'+n+'.py' for n in ('model','decision','verified','binary')]
    digest={n:sha256(Path(n).read_bytes()).hexdigest() for n in files}
    with warnings.catch_warnings():
        warnings.simplefilter('error')
        results={a.__name__+'_'+b.__name__:verify(a,b,args.pilot)
                 for a,b in product((np.int8,np.uint8),repeat=2)}
    require(digest=={n:sha256(Path(n).read_bytes()).hexdigest() for n in files},'changed source')
    print(json.dumps(dict(sources=digest,by_type=results,totals=sum(results.values(),Counter())),
                     indent=2))


if __name__=='__main__':
    main()
