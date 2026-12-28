"""Independently re-certify the online Q1 trial vectors by exact local forces.

The independent test uses no native energy, rounded work or forest-budget sums.
A private copy of the solver supplies the candidate fields and displayed boxes.
Each field is checked before returning the original box to the stream driver.
"""
from __future__ import annotations

from argparse import ArgumentParser
from collections import Counter
from fractions import Fraction as F
from hashlib import sha256
from pathlib import Path
from time import process_time
import json
import math
import os
import sys

import numpy as np

from .brick_exam import CASES, Score, box, check, interval_stats
from .brick_online import Stream
from .brick_oracle import CORNERS, FACES, Grid, local_lemma
from .brick_refine import compiled, data, serialize, wishes


def face_lists():
    """Local face corners, the opposite corners one grid step away, twice offsets."""
    faces = []
    for axis,side in FACES:
        center = tuple(2*side if k==axis else 1 for k in range(3))
        pairs = []
        for i,p in enumerate(CORNERS):
            if p[axis]!=side:
                continue
            other = tuple(1-v if k==axis else v for k,v in enumerate(p))
            r = tuple(2*x-y for x,y in zip(p,center,strict=True))
            pairs.append((i,CORNERS.index(other),*r))
        faces.append((center,pairs))
    return faces


DIRECTIONS = face_lists()


def force_moment(p):
    """Force and moment about a cell's lower corner, using integer coordinates."""
    fx,fy,fz = sum(p[0::3]),sum(p[1::3]),sum(p[2::3])
    # For example M_x is sum of z-forces on y=1 minus y-forces on z=1.
    mx = p[8]+p[11]+p[20]+p[23] - p[4]-p[10]-p[16]-p[22]
    my = p[3]+p[9]+p[15]+p[21] - p[14]-p[17]-p[20]-p[23]
    mz = p[13]+p[16]+p[19]+p[22] - p[6]-p[9]-p[18]-p[21]
    return fx,fy,fz,mx,my,mz


def preflight():
    info = local_lemma()
    for i,(x,y,z) in enumerate(CORNERS):
        for a in range(3):
            p = [0]*24
            p[3*i+a]=1
            u,v,w = [int(a==k) for k in range(3)]
            expected = (u,v,w,y*w-z*v,z*u-x*w,x*v-y*u)
            check(force_moment(p)==expected,'invalid rigid test basis')
    return info


def forest(cubes,corners,n):
    """Face flood from all fully held faces. Exact balance is checked later."""
    origins = [tuple(x) for x in np.argwhere(cubes).tolist()]
    position = {p:j for j,p in enumerate(origins)}
    up = [None]*len(origins)
    order = []
    for i,row in enumerate(corners):
        if n in row:
            for d,(_,pairs) in enumerate(DIRECTIONS):
                if all(row[k]==n for k,*_ in pairs):
                    up[i]=(-1,d)
                    order.append(i)
                    break
    for e in order:
        x,y,z = origins[e]
        adjacent = ((x-1,y,z),(x+1,y,z),(x,y-1,z),(x,y+1,z),(x,y,z-1),(x,y,z+1))
        for k,p in enumerate(adjacent):
            j = position.get(p)
            if j is not None and up[j] is None:
                up[j]=(e,k^1)
                order.append(j)
    check(len(order)==len(origins),'unanchored grid')
    return up,order


def balanced_sum(cubes,grid,r):
    """Construct the local forces in units 1/(8*B), verify and sum their squares."""
    n = len(r)//3
    corners = (grid.gather[:,::3]//3).tolist()
    up,order = forest(cubes,corners,n)
    seen = [False]*n+[True]
    packets = [[0]*24 for _ in order]
    for i in order:
        z = packets[i]
        for j,u in enumerate(corners[i]):
            if not seen[u]:
                seen[u] = True
                z[3*j] = 8*r[3*u]
                z[3*j+1] = 8*r[3*u+1]
                z[3*j+2] = 8*r[3*u+2]
    # Reconstruct the local balanced force explicitly, with no budget rounding.
    total = 0
    assembled = [0]*(3*n+3)
    for i in reversed(order):
        p = packets[i]
        parent,d = up[i]
        dst = packets[parent] if parent>=0 else None
        (x,y,z),pairs = DIRECTIONS[d]
        a,b,c,l,m,k = force_moment(p)
        # T/4 gives the force part. For twice the moment M about the face,
        # add (2*M_t + M_normal) cross (twice offset) / 8.
        spin = [2*l-y*c+z*b,2*m-z*a+x*c,2*k-x*b+y*a]
        spin[d//2] //= 2
        wx,wy,wz = (q//4 for q in spin)
        ax,ay,az = a//4,b//4,c//4
        for u,v,X,Y,Z in pairs:
            tx = ax+wy*Z-wz*Y
            ty = ay+wz*X-wx*Z
            tz = az+wx*Y-wy*X
            p[3*u]-=tx
            p[3*u+1]-=ty
            p[3*u+2]-=tz
            if dst is not None:
                dst[3*v]+=tx
                dst[3*v+1]+=ty
                dst[3*v+2]+=tz
        check(force_moment(p)==(0,0,0,0,0,0),'unbalanced local force')
        total += sum(v*v for v in p)
        for j,u in enumerate(corners[i]):
            assembled[3*u]+=p[3*j]
            assembled[3*u+1]+=p[3*j+1]
            assembled[3*u+2]+=p[3*j+2]
    check(all(assembled[i]==8*v for i,v in enumerate(r)),'assembled free force mismatch')
    return total


def certify(cubes,held,force,proposal):
    grid = Grid(cubes,held)
    free = force.reshape(-1,3)[grid.free].ravel()
    check(np.count_nonzero(free)==np.count_nonzero(force),'force outside active free nodes')
    check(proposal.shape==free.shape and np.isfinite(proposal).all(),'invalid proposal')
    s = min(52-math.frexp(float(np.max(np.abs(free))))[1],
            54-math.frexp(float(np.max(np.abs(proposal))))[1])
    # Any chosen vector may be used. The exact check below is independent
    # of floating accuracy in this proposal or in the solver's iteration.
    x = np.rint(np.ldexp(proposal,s)*(5/1872)).astype(np.int64)
    y = grid.multiply(x).tolist()
    xi = x.tolist()
    q = sum(a*b for a,b in zip(xi,y,strict=True))
    check(q>=0,'negative quadratic form')
    nz = [(int(i),*float(free[i]).as_integer_ratio()) for i in np.flatnonzero(free)]
    B = max(1<<max(0,s),max((den for _,_,den in nz),default=1))
    factor = (B>>s) if s>=0 else B<<(-s)
    r = [-a*factor for a in y]
    work = 0
    for i,a,b in nz:
        w = (B//b)*a
        work += w*xi[i]
        r[i] += w
    S = balanced_sum(cubes,grid,r)
    lower = F(1872*work*work,5*B*B*q) if q else F(0)
    primal = F(1872*(2*factor*work-factor*factor*q),5*B*B)
    upper = primal+F(78*S,5*64*B*B)
    check(0<=lower<=upper,'bad independent interval')
    return lower,upper,len(r),len(grid.gather),B.bit_length()-1


class Replay:
    def __init__(self):
        self.count = Counter()
        self.stamp = sha256()
        self.narrowest = 1.
        self.widest = 0.
        self.max_shift = 0
        self.ratio_sum = 0.

    def observe(self,arrays,v,lo,hi):
        a,b,n,c,key = certify(*arrays,v)
        check(F(lo)<=a<=b<=F(hi),'native interval misses independent enclosure')
        width = F(hi)-F(lo)
        ratio = float((b-a)/width) if width else 0.
        self.narrowest = min(self.narrowest,ratio)
        self.widest = max(self.widest,ratio)
        self.max_shift = max(self.max_shift,key)
        self.ratio_sum+=ratio
        self.count['independent_intervals']+=1
        self.count['strictly_tighter_lower']+=a>F(lo)
        self.count['strictly_tighter_upper']+=b<F(hi)
        self.count['balanced_cell_forces']+=c
        self.count['free_force_equations']+=n
        self.stamp.update(f'{a} {b}\n'.encode())
        self.current.append(Score(a,b))

    def report(self):
        return dict(**self.count,comparison_sha256=self.stamp.hexdigest(),
                    maximum_denominator_power=self.max_shift,minimum_width_ratio=self.narrowest,
                    maximum_width_ratio=self.widest,
                    mean_width_ratio=self.ratio_sum/self.count['independent_intervals'])


def run(name,judge,module,original,cap):
    replay = Replay()
    first_native,first_direct = [],[]
    def capture(cells,held,force,limit,memory):
        replay.current=[]
        lo,hi,status = judge(cells,held,force,limit,memory)
        check(replay.current,'judge returned without any certificate')
        if not calls:
            volume = int(cells.sum())
            native.append(box(volume,lo,hi))
            a = max(z.lo for z in replay.current)
            b = min(z.hi for z in replay.current)
            check(a<=b,'disjoint independent intervals')
            direct.append(Score(a*volume,b*volume))
        calls.append(status)
        return lo,hi,status

    class Instrumented(original):
        def __init__(self,cubes,held,force):
            self.inputs = cubes,held,force
            super().__init__(cubes,held,force)

        def bounds(self,v,upper=True):
            check(upper,'unexpected lower-only call')
            lo,hi=super().bounds(v,upper)
            replay.observe(self.inputs,v,lo,hi)
            return lo,hi

    module.Certificate=Instrumented
    proof = {}
    start = process_time()
    for rank,(s,designs,held,force) in enumerate(wishes(name)):
        if cap and rank==cap:
            break
        records = []
        driver = Stream(capture)
        native,direct=[],[]
        for i,cubes in enumerate(designs):
            calls=[]
            parent,child,verdict,counts = driver.step(i,cubes,held,force)
            check(len(calls)==1+sum(counts),'wrong retry count')
            update = data(parent)[1:] if counts[0] else None
            records.append((*data(child),parent.key if parent else -1,verdict,*counts,update))
        proof[s] = records
        first_native.append(native)
        first_direct.append(direct)
        if rank%500==499 or name!='h12':
            print(s,'cpu',round(process_time()-start,2),'seconds',file=sys.stderr,flush=True)
    actual = sha256(serialize(proof)).hexdigest()
    if not cap:
        record = json.loads(Path(__file__).with_name('brick_refine.json').read_text())
        check(record['runs']['online_'+name]['sha256']==actual,'different online intervals')
    module.Certificate=original
    return dict(online_sha256=actual,streams=len(proof),**replay.report(),
                first_calls_native=interval_stats(first_native),
                first_calls_direct=interval_stats(first_direct))


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--suite',choices=tuple(CASES))
    parser.add_argument('--prefix',type=int)
    args = parser.parse_args()
    os.sched_setaffinity(0,{max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    out={'preflight':preflight()}
    with compiled() as (judge,info):
        module=sys.modules['score_checker.judge']
        out['solver']=info
        for name in ([args.suite] if args.suite else CASES):
            out[name]=run(name,judge,module,module.Certificate,args.prefix)
    print(json.dumps(out,indent=2))


if __name__=='__main__':
    main()
