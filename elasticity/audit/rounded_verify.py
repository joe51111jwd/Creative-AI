"""Integer-only verifier for an approximate response and exact force certificate.

Run with python -m audit.rounded_verify. Only the Python standard library is
needed. The certificate carries two shared trials and independent displacements
on 30 cubes. There is no numerical solver or reference output in this check.
"""
from __future__ import annotations

from fractions import Fraction as F
from itertools import permutations, product
from pathlib import Path
from argparse import ArgumentParser
import json

SHAPE = 5, 3, 2
CELLS = 0, 5, 12, 29
CUBES = tuple(product(*(range(t) for t in SHAPE)))
CORNERS = tuple(product(range(2),repeat=3))
N = 180
FORCE = {177:12,178:6,179:-15}
DATA = Path(__file__).with_name('rounded_witness.json')


def require(test, message):
    if not test:
        raise ValueError(message)


def vec(xs,n):
    require(len(xs)==n and all(type(x) is int for x in xs),'bad integer vector')
    return tuple(xs)


def dofs(origin):
    ids = []
    for i,j,k in CORNERS:
        x,y,z = origin[0]+i, origin[1]+j, origin[2]+k
        ids.extend(36*(x-1)+9*y+3*z+t if x else None for t in range(3))
    return tuple(ids)


def pieces():
    """For each of six paths, each square is (weight, sparse linear form)."""
    for order in permutations(range(3)):
        idx, vertex = {},0
        for axis in order:
            end = vertex+(4,2,1)[axis]
            for comp in range(3):
                idx[comp,axis] = ((3*vertex+comp,-1),(3*end+comp,1))
            vertex = end
        diagonal = [idx[i,i] for i in range(3)]
        forms = [(10,sum(diagonal,()))]
        forms.extend((20,r) for r in diagonal)
        forms.extend((10,idx[i,j]+idx[j,i]) for i,j in ((0,1),(1,2),(0,2)))
        yield forms


FORMS = tuple(pieces())


def support():
    """Certify rigidity propagation from the left face to the right face.

    Hold the 12 displacement coordinates on the left. A positive-definite
    right-face matrix makes every zero-energy field vanish on the right.
    Starting at x=0 this forces zero on all five layers. Bareiss elimination
    gives exact leading principal minors, with no division by an unknown.
    """
    determinants = []
    for omitted in range(7):
        A = [[0]*12 for _ in range(12)]
        for k,forms in enumerate(FORMS):
            if k == omitted:
                continue
            for w,op in forms:
                for i,a in op:
                    for j,b in op:
                        if i>=12 and j>=12:
                            A[i-12][j-12] += w*a*b
        prev = 1
        for j in range(12):
            pivot = A[j][j]
            require(pivot>0,'unsupported cell')
            for i in range(j+1,12):
                for k in range(j+1,12):
                    A[i][k],rem = divmod(pivot*A[i][k]-A[i][j]*A[j][k],prev)
                    require(rem==0,'nonintegral elimination')
            prev = pivot
        determinants.append(prev)
    return determinants


def apply(forms,x,f=None):
    y = 0
    for w,op in forms:
        value = sum(x[i]*sign for i,sign in op)
        y += w*value*value
        if f is not None:
            for i,sign in op:
                f[i] += sign*w*value
    return y


def energy_table(x):
    x = vec(x,N)
    rows = []
    for p in CUBES:
        y = [x[i] if i is not None else 0 for i in dofs(p)]
        rows.append([apply(t,y) for t in FORMS])
    return rows


def work(x):
    return sum(v*x[i] for i,v in FORCE.items())


def trial(x,scale):
    table = energy_table(x)
    offset = 2*scale*work(x)-sum(sum(row) for row in table)
    return {p:offset+sum(table[c][k] for c,k in zip(CELLS,p,strict=True))
            for p in product(range(6),repeat=4)}


def tie(proposed):
    """A pointwise identity of free energy forms, independent of trials."""
    require(proposed[0] == 3, 'unexpected tie model')
    indices = dofs(CUBES[0])
    def gram(k):
        g = {}
        for w,op in FORMS[k]:
            for i,a in op:
                for j,b in op:
                    if indices[i] is not None and indices[j] is not None:
                        key = indices[i],indices[j]
                        g[key] = g.get(key,0)+w*a*b
        return {key:v for key,v in g.items() if v}
    require(gram(3) == gram(5),'not an exact tie')
    return (5,*proposed[1:])


def upper(choice,den,blocks):
    require(den > 0 and type(den) is int and len(blocks) == len(CUBES),'bad dual denominator')
    drop = dict(zip(CELLS,choice,strict=True))
    resultant = [0]*N
    total = 0
    for c,origin in enumerate(CUBES):
        x = vec(blocks[c],24)
        ids = dofs(origin)
        require(all(not value or i is not None for value,i in zip(x,ids,strict=True)),
                'nonzero prescribed DOF')
        f = [0]*24
        for k,elem in enumerate(FORMS):
            if k != drop.get(c):
                total += apply(elem,x,f)
        for i,w in zip(ids,f,strict=True):
            if i is not None:
                resultant[i] += w
    require(resultant == [den*FORCE.get(i,0) for i in range(N)],'dual equilibrium failed')
    return F(total,60*den*den)


def verify(data):
    support()
    choice = vec(data['choice'],4)
    require(all(0<=k<6 for k in choice),'bad choice')
    second = tie(choice)
    den = data['dual_denominator']
    hi = upper(choice,den,data['cubes'])
    require(hi == upper(second,den,data['cubes']),'dual tie mismatch')
    scale = data['trial_denominator']
    require(type(scale) is int and scale>0 and len(data['trials']) == 2,'bad trial denominator')
    a,b = [trial(x,scale) for x in data['trials']]
    lo = F(trial(data['primal'],scale)[choice],60*scale**2)
    scores = {p:F(max(a[p],b[p]),60*scale**2) for p in a}
    lower,third = min((v,p) for p,v in scores.items() if p not in (choice,second))
    survivors = [p for p,v in scores.items() if v <= hi]
    require(set(survivors)=={choice,second} and lo<=hi<lower,'insufficient separation')
    return {'survivors':survivors,'next_floor_at':third,'choices':len(scores),
            'over_6769':sum(v > F(6769,10000) for v in scores.values()),
            'primal':str(lo),'dual':str(hi),'nonwinner_floor':str(lower),
            'gap':str(lower-hi),'dual_denominator_digits':len(str(den))}


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('witness',nargs='?',type=Path,default=DATA)
    print(json.dumps(verify(json.loads(parser.parse_args().witness.read_text())),indent=2))
