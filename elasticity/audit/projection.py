"""Admissible stress moments at singular projection limits and a load sweep."""
from __future__ import annotations

from collections import Counter
from fractions import Fraction as F
from itertools import product
from random import Random
import json
import os

from flint import arb as Ball, ctx, fmpq as Q
from editbounds import Green, Region
from editbounds.examples import beam_probes, with_cap
from editbounds.green import _Sums
from editbounds.model import ANCHOR, Mesh
from .general_check import contains, fraction
from .oracle import Oracle, System, require
from .streams import INITIAL, load


def random_data(rng, n, kind, perturb):
    def vec():
        return tuple(F(rng.randint(-7,7), rng.choice((1, 3, 11))) for _ in range(3))

    single = vec()
    for j in range(n):
        x, t = vec(), vec()
        zero = (F(0),)*3
        if kind == 'constant':
            x = single
        elif kind == 'null':
            x = zero
        elif kind == 'concentrated':
            t = t if j == n//2 else zero
        elif kind == 'collinear':
            t = tuple(-v*(1+perturb) for v in x)
        elif kind == 'reversed':
            t = tuple(-v for v in x)
        elif kind == 'near_parallel':
            x = tuple(a+perturb*b for a,b in zip(single,x))
        elif kind == 'transverse':
            t = (x[1], -x[0], 0)
        elif kind == 'tiny_update':
            t = tuple(perturb*v for v in t)
        elif kind == 'tiny_anchor':
            x = tuple(perturb*v for v in x)
        yield x, t


def synthetic():
    rng = Random(11723)
    kinds = ('constant', 'null', 'concentrated', 'collinear', 'reversed', 'near_parallel',
             'transverse', 'tiny_update', 'tiny_anchor', 'generic')
    counts = Counter()
    top_denominator = 0
    for n, kind, power in product((1, 2, 5, 17), kinds, (0, 17, 64, 250, 1074)):
        perturb = F(1, 1 << power)
        entries = list(random_data(rng, n, kind, perturb))
        sums = [F(0)]*7
        truth = F(0)
        for x, t in entries:
            a = sum(v*v for v in x)
            b = 2*sum(v*w for v,w in zip(x,t))
            d = sum(v*v for v in t)
            values = a,a*a,b,a*b,b*b,d,a*d
            sums = [old+v for old,v in zip(sums,values)]
            truth += sum((v+w)**2 for v,w in zip(x,t))**2
        top_denominator = max(top_denominator,truth.denominator.bit_length())
        for bits, wide in product((48, 80, 160), (False, True)):
            with ctx.workprec(bits):
                def value(v):
                    center = Q(v.numerator,v.denominator)
                    if wide:
                        return Ball(center, (abs(center)+1)/(1 << (bits//2)))
                    return Ball(center)

                obj = _Sums(n,*map(value,sums))
                if not (obj.a1 > 0 and obj.a2 > 0):
                    branch = 'zero_or_uncertain'
                elif obj.a2 - obj.a1*obj.a1/n > 0:
                    branch = 'two_directions'
                else:
                    branch = 'anchor_only'
                counts[branch] += 1
                for option in (False, True):
                    lo,hi = obj.enclose(option)
                    left, right = fraction(lo.lower().fmpq()), fraction(hi.upper().fmpq())
                    require(left <= truth <= right, f'projection missed {(kind,n,power,bits,wide)}')
                    counts['moment_intervals'] += 1
    return {'examples':len(kinds)*4*5, 'maximum_truth_denominator_bits':top_denominator,
            'counts':counts}


def sweep():
    history = load('cubic')
    shape = (5, 3, 2)
    mesh = Mesh(*shape)
    oracle = Oracle(*shape)
    base = oracle.build(INITIAL)
    cache = Green.prepare(with_cap(mesh,ANCHOR), beam_probes(mesh))
    rows = []
    for j in [*range(16), 20, 30, 40, 44, 46, 48, 50, 56, 64]:
        d = 1 << j
        matrix = [{k:d*v for k,v in r.items()} for r in base.K]
        rhs = {k:d*v for k,v in base.f.items()}
        rhs[oracle.n] += base.denominator
        updated = System(matrix, d*base.denominator, rhs, base.observations,base.tets)
        truth = updated.outputs(*updated.solve())
        delta = Region({}, (), loads={(oracle.n//3,0):F(1,d)})
        row = {'step':j}
        for variant in (False, True):
            box = cache.evaluate(patch=delta,project=variant)
            contains(box,truth)
            width = fraction(box.hi[-1]-box.lo[-1])
            normalized = float(width*d**3)
            row['projected' if variant else 'basic'] = normalized
            if not variant and j < 16:
                orig = history[j]
                require(orig['amplitude'] == 1/d and orig['step'] == j, 'wrong perturbation')
                require(orig['width'] == float(width) and orig['normalized'] == normalized,
                        'load sweep record mismatch')
        rows.append(row)
    return rows


if __name__ == '__main__':
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    print(json.dumps({'moment_limits':synthetic(), 'width_divided_by_amplitude_cubed':sweep()},
                     indent=2))
