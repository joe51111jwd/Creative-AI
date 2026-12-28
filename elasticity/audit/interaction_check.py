"""Independent multi-hole interval and pairwise-pruning checks.

Inspect pre-intersection and cumulative boxes. Reconstruct trial functionals,
individual terms and residual-operator costs from exact full matrices.
"""
from __future__ import annotations

from argparse import ArgumentParser
from collections import Counter
from dataclasses import replace
from fractions import Fraction as F
from itertools import combinations, product
from math import isqrt
from random import Random
import json
import os

from flint import arb_mat as BallMat, ctx, fmpq as Q, fmpq_mat as M
from editbounds import Uncertified
from editbounds.interactions import Atlas, InteractingFamily
from editbounds.model import Mesh
from .general_check import fraction, rejected
from .oracle import Oracle, kuhn, require, tetrahedron
from .reversals import templates

CELLS = (2,3,6,7)   # all touch the edge X=Z=1, 1<=Y<=2
EPS = Q(1,1000)
OMEGAS = (0, 1, -1, F(1,8), F(3,2), F(-7,4), 2**10, -2**12)


def stiffness(system):
    A = M(len(system.K),len(system.K))
    for i,row in enumerate(system.K):
        for j,v in row.items():
            A[i,j] = Q(v,system.denominator)
    return A


def read(A):
    require(all(x.is_exact() for x in A.entries()), 'trial is not an exact point')
    return M(A.nrows(),A.ncols(),[x.fmpq() for x in A.entries()])


def contains(Mball, exact, message):
    require(Mball.nrows() == exact.nrows() and Mball.ncols() == exact.ncols(),
            'wrong matrix dimensions')
    # Arb first encloses rational arguments at the ambient precision.
    with ctx.workprec(1024):
        require(all(b.contains(x) for b,x in zip(Mball.entries(),exact.entries(),strict=True)),message)


def select(A, rows, cols):
    return M(len(rows),len(cols),[0 if i is None or j is None else A[i,j]
                                  for i in rows for j in cols])


def psd(A):
    require(A == A.transpose(), 'nonsymmetric matrix')
    for size in (1,2,3):
        for idx in combinations(range(3),size):
            require(select(A,idx,idx).det() >= 0, 'negative principal minor')


def bracket(x,n,bits=512):
    v = (int(x.p) << (bits*n))//int(x.q)
    t = isqrt(isqrt(v)) if n == 4 else isqrt(v)
    a = Q(t,1<<bits)
    return a, a if a**n == x else Q(t+1,1<<bits)


def stress4(t,u):
    a,b,c,d,e,f = [sum((w*u[j,0] for j,w in row),Q(0))/t.sden for row in t.maps]
    return ((3*(a*a+b*b+c*c+2*(d*d+e*e+f*f))-(a+b+c)**2)/2)**2


class Instrumented(Atlas):
    def _update(self, active, trials, charges, columns, rows, Gsub):
        box, errors = super()._update(active,trials,charges,columns,rows,Gsub)
        self.raw.append((box,trials,charges,errors))
        return box,errors


class Independent:
    def __init__(self, shape=(2,2,2)):
        model = self.oracle = Oracle(*shape)
        system = model.build()
        self.K = stiffness(system)
        self.G = self.K.inv()
        self.F = M(model.n,3)
        for i,v in system.f.items():
            self.F[i,0] = Q(v,system.denominator)
        for j,i in enumerate(system.observations,1):
            self.F[i,j] = 1
        self.U = self.G*self.F
        self.baseline = (self.U.transpose()*self.F)[0,0]
        self.tets = list(kuhn())
        self.corners = list(product(range(2),repeat=3))
        self.cube = {}
        self.ids, self.local = {}, {}
        self.template = list(templates())
        self.tetids = []
        for p,k in zip(self.tets,range(6),strict=True):
            self.tetids.append(tuple(3*self.corners.index(node)+j for node in p for j in range(3)))
            tet = tetrahedron(p,range(4))
            D = M(12,12)
            for i,j,w in tet.stiffness:
                D[i,j] += Q(w,tet.kden)
            self.local[k] = D
        for c,p in enumerate(product(*(range(n) for n in shape))):
            cube = []
            for x in self.corners:
                n = model.node[tuple(a+b for a,b in zip(p,x,strict=True))]
                cube.extend([None]*3 if n < 0 else range(3*n,3*n+3))
            self.cube[c] = tuple(cube)
            for k in range(6):
                self.ids[6*c+k] = tuple(cube[i] for i in self.tetids[k])
        self.answers = {}

    def exact(self, holes):
        if holes not in self.answers:
            system = self.oracle.build(holes=holes)
            y = system.outputs(*system.solve())
            self.answers[holes] = tuple(Q(x.numerator,x.denominator) for x in y)
        return self.answers[holes]

    def site(self, j, opt):
        ids = self.ids[j]
        U = select(self.U,ids,range(3))
        D = self.local[j%6]
        G = select(self.G,ids,ids)
        S = (M([[int(i == k) for i in range(12)] for k in range(12)])-G*D).inv()
        for A,B in zip((opt.U,opt.D,opt.G,opt.response,opt.charge),
                       (U,D,G,S,D*read(opt.trial)),strict=True):
            contains(A,B,'inconsistent site cache')

    def moment(self, V, correction):
        moment = EPS**4
        tets = self.template[0][0]
        for c,ids in self.cube.items():
            v = select(V,ids,[0])
            omitted = None
            if c in correction:
                omitted,z = correction[c]
                v += z/2
            for k,t in enumerate(tets):
                if k != omitted:
                    moment += stress4(t,v)
        return moment

    def raw_exact(self, holes, raw):
        box,trials,charges,errors = raw
        W = M(self.oracle.n,3)
        A = stiffness(self.oracle.build(holes=holes))
        Ubase = self.U
        for j,a,w in zip(holes,trials,charges,strict=True):
            exact = self.local[j%6]*read(a)
            contains(w,exact,'incorrect charge')
            for i,k in enumerate(self.ids[j]):
                if k is not None:
                    for col in range(3):
                        W[k,col] += exact[i,col]
        V = Ubase+self.G*W
        H,correction = M(3,3),{}
        for j,a,e in zip(holes,trials,errors,strict=True):
            c,k = divmod(j,6)
            diff = select(V,self.ids[j],range(3))-read(a)
            contains(e,diff,'incorrect local residual')
            inj = M(24,3)
            for i,r in enumerate(self.tetids[k]):
                for col in range(3):
                    inj[r,col] = diff[i,col]
            _,_,_,P,Z = self.template[k]
            z = Z*inj
            H += z.transpose()*P*z
            correction[c] = k,select(z,range(24),[0])
        L = self.F.transpose()*V+V.transpose()*self.F-V.transpose()*A*V
        error = self.F.transpose()*A.solve(self.F)-L
        psd(error)
        psd(H-error)
        require(box.lo[0] <= L[0,0] and L[0,0]+H[0,0] <= box.hi[0],
                'raw compliance enclosure narrower than exact energy bounds')
        for i in (1,2):
            middle = L[0,i]+H[0,i]/2
            for margin in (middle-box.lo[i],box.hi[i]-middle):
                require(margin >= 0 and 4*margin*margin >= H[0,0]*H[i,i],
                        'raw signed interval narrower than exact midpoint bounds')
        low,high = bracket(self.moment(V,correction),4)
        radius = bracket(Q(9,2)*H[0,0],2)[1]
        require(box.lo[-1] <= max(Q(0),low-radius) and box.hi[-1] >= high+radius,
                'raw stress interval narrower than exact midpoint bounds')

    def scores(self, atlas, family):
        one, pair = {}, {}
        charges = {}
        require(family.low <= self.baseline <= family.high, 'anchor work')
        for i,c in enumerate(family.cells):
            for k in range(6):
                j = 6*c+k
                ids = self.ids[j]
                u = select(self.U,ids,[0])
                a = select(read(atlas.options[j].trial),range(12),[0])
                w = self.local[k]*a
                charges[i,k] = w
                one[i,k] = (w.transpose()*(2*u-a+select(self.G,ids,ids)*w))[0,0]
                require(family.losses[i][k] <= one[i,k], 'unsafe one-site floor')
                for r in range(i):
                    for s in range(6):
                        ids2 = self.ids[6*family.cells[r]+s]
                        term = 2*(w.transpose()*select(self.G,ids,ids2)*charges[r,s])[0,0]
                        pair[i,k,r,s] = term
                        require(family.pair[i,k,r,s] <= term, 'unsafe pair floor')
        return one,pair


def custom(atlas, code):
    if code == 'nominal':
        return atlas
    rng = Random(2908)
    updated = {}
    with ctx.workprec(atlas.green.bits):
        for j,opt in sorted(atlas.options.items()):
            a = M(12,3)
            for i,col in product(range(12),range(3)):
                x = rng.randint(-9,9)
                if code == 'zero':
                    x = 0
                elif code == 'rigid':
                    x = (j+1)*(i%3-col)
                elif code == 'dual' and col == 0:
                    x = 0
                elif code == 'opposite':
                    x = -opt.trial[i,col].fmpq()
                elif code == 'large':
                    x *= 2**60
                elif code == 'tiny':
                    x = Q(x,2**160)
                elif code == 'random':
                    x = Q(x,2**(i+1))
                elif code != 'dual':
                    raise ValueError(code)
                a[i,col] = x
            x = BallMat(a)
            updated[j] = replace(opt,trial=x,charge=opt.D*x)
    return replace(atlas,options=updated)


def floor_test(ref, atlas, stats, pilot):
    cells = CELLS[:2] if pilot else CELLS
    fam = InteractingFamily.prepare(atlas,cells)
    one,pair = ref.scores(atlas,fam)
    stats['one_site_scores'] += len(one)
    stats['pair_scores'] += len(pair)
    stats['negative_pairs'] += sum(v < 0 for v in pair.values())
    stats['positive_pairs'] += sum(v > 0 for v in pair.values())
    stats['zero_pairs'] += sum(v == 0 for v in pair.values())
    minimum = {}
    for choice in product(range(6),repeat=len(cells)):
        holes = tuple(6*c+k for c,k in zip(cells,choice,strict=True))
        value = ref.baseline+sum(one[i,k] for i,k in enumerate(choice))
        value += sum(pair[i,k,j,choice[j]] for i,k in enumerate(choice) for j in range(i))
        require(value <= ref.exact(holes)[0], 'trial score above exact work')
        stats['scores_below_truth'] += 1
        for j in range(len(choice)+1):
            p = choice[:j]
            minimum[p] = min(minimum.get(p,value),value)
    for p,best in minimum.items():
        require(fam.floor(p) <= best, 'unsafe incomplete assignment floor')
        stats['prefix_checks'] += 1


def verify_box(box,truth,stats):
    for i in range(3):
        require(box.lo[i] <= truth[i] <= box.hi[i], 'linear miss')
    require(box.lo[-1] >= 0 and box.lo[-1]**4 <= truth[-1] <= box.hi[-1]**4, 'stress miss')
    try:
        a,b = box.binary64()
    except Uncertified:
        require(any(abs(x) > Q(2**1024-2**971) for x in (*box.lo,*box.hi)),
                'unexpected binary conversion refusal')
        stats['binary64_overflow_refusals'] += 1
    else:
        require(all(F(l) <= fraction(x) <= fraction(y) <= F(h)
                    for l,x,y,h in zip(a,box.lo,box.hi,b,strict=True)), 'binary64 miss')


def run_case(ref, atlas, holes, steps, omega, stats, expensive=False):
    holes = tuple(sorted(holes))
    truth = ref.exact(holes)
    atlas.raw = []
    boxes = atlas.iterate(reversed(holes),steps=steps,omega=omega)
    require(len(boxes) == steps, 'wrong iterate count')
    if not holes:
        require(not atlas.raw, 'unexpected empty update')
        for b in boxes:
            verify_box(b,truth,stats)
            stats['empty_checks'] += 1
        return
    low,high = None,None
    for box,raw in zip(boxes,atlas.raw,strict=True):
        first = raw[0]
        verify_box(first,truth,stats)
        verify_box(box,truth,stats)
        if low is None:
            low,high = first.lo,first.hi
        else:
            low = tuple(map(max,low,first.lo))
            high = tuple(map(min,high,first.hi))
        require(low == box.lo and high == box.hi, 'incorrect cumulative intersection')
        if not omega:
            require(first == atlas.raw[0][0], 'stationary trial changed')
        if expensive:
            ref.raw_exact(holes,raw)
            stats['exact_raw_reconstructions'] += 1
        stats['raw_boxes'] += 1
        stats['cumulative_boxes'] += 1
    initial = atlas.raw[0][0]
    final = atlas.raw[-1][0]
    if final.hi[0]-final.lo[0] > (initial.hi[0]-initial.lo[0])*10**6:
        stats['raw_work_width_grew_millionfold'] += 1
    stats['runs'] += 1
    if omega < 0:
        stats['negative_steps'] += 1
    if omega == 0:
        stats['zero_steps'] += 1


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--pilot',action='store_true')
    pilot = parser.parse_args().pilot
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    atlas = Instrumented.prepare(Mesh(2,2,2))
    ref = Independent()
    stats = Counter()
    for j,option in atlas.options.items():
        ref.site(j,option)
        stats['site_checks'] += 1
    for bad in ([-1],[0,0],[0,5],[48]):
        rejected(ValueError,atlas.iterate,bad)
    rejected(ValueError,atlas.iterate,[0],steps=0)
    run_case(ref,atlas,(),3,1,stats)
    singles = [(i,) for i in range(48)]
    pairs = [(i,j) for i,j in combinations(range(48),2) if i//6 != j//6]
    for n,holes in enumerate((singles+pairs)[::133 if pilot else 1]):
        run_case(ref,atlas,holes,3,OMEGAS[n%len(OMEGAS)],stats,expensive=True)
    all_cubes = [tuple(6*i+k for i in range(8)) for k in range(6)]
    central = []
    for c,t in enumerate(ref.corners):
        want = tuple(1-x for x in t)
        central.append([6*c+k for k,p in enumerate(ref.tets) if want in p])
    rng = Random(3172)
    focused = [tuple(rng.choice(r) for r in central) for _ in range(20)]
    dense = [tuple(6*i+rng.randrange(6) for i in range(8)) for _ in range(24)]
    cases = all_cubes+focused+dense
    for n,holes in enumerate(cases[:2] if pilot else cases):
        run_case(ref,atlas,holes,5,OMEGAS[n%len(OMEGAS)],stats,expensive=True)
    fields = ('nominal','zero','rigid','dual','opposite','random','large','tiny')
    for code in fields:
        trial = custom(atlas,code)
        floor_test(ref,trial,stats,pilot)
        for n,omega in enumerate((F(-7,4),) if pilot else (*OMEGAS,2**200)):
            run_case(ref,trial,cases[6+n],4,omega,stats,expensive=True)
    result = {'family_cells':CELLS[:2] if pilot else CELLS,'trial_fields':fields,
              'tested_omega':[str(x) for x in (OMEGAS if pilot else (*OMEGAS,2**200))],
              'distinct_exact_models':len(ref.answers),'statistics':stats}
    print(json.dumps(result,indent=2))


if __name__ == '__main__':
    main()
