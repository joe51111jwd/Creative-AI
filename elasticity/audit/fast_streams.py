"""Check every archived accelerated row, including stress gates and nesting."""
from __future__ import annotations

from collections import Counter
from fractions import Fraction as F
import json
import math
import os

from .oracle import require
from .streams import box, load, raw
from .witness_check import valid

NAMES = ('compliance', 'tip_z', 'mid_y', 'stress4')


def display(q, upper):
    approx = float(q)
    if (F(approx)-q)*(1 if upper else -1) < 0:
        approx = math.nextafter(approx, math.inf if upper else -math.inf)
    return F(approx)


class Screen:
    def __init__(self, limit, truth):
        self.limit = F(limit)
        self.best = truth[0]
        require(truth[-1] <= self.limit**4, 'initial stress violation')
        self.lo = self.hi = self.best
        self.count = Counter()
        self.id = -1

    def step(self, i, lo, hi, truth):
        if lo[-1] > self.limit:
            require(truth[-1] > self.limit**4, 'false rejection by stress')
            verdict = 'stress'
        elif lo[0] >= self.hi:
            require(truth[0] >= self.best, 'false rejection by compliance')
            verdict = 'objective'
        elif hi[-1] <= self.limit and hi[0] < self.lo:
            require(truth[-1] <= self.limit**4 and truth[0] < self.best, 'false improvement')
            self.best, self.lo, self.hi, self.id = truth[0], lo[0], hi[0], i
            verdict = 'update'
        else:
            verdict = 'retain'
        self.count[verdict] += 1
        return verdict


def verify(name, info):
    stem = 'dispersed' if name == 'ledger' else 'cap'
    mesh = info['mesh']
    n = 3*mesh['nx']*(mesh['ny']+1)*(mesh['nz']+1)
    start = load('exact')
    audit = info['check']
    exact = audit == 'exact'
    solve = raw(('exact' if stem == 'cap' else 'dispersed')+'.jsonl.gz') if exact else None
    residuals = raw(f'audit-{stem}-{n}.jsonl.gz') if audit == 'residual' else None
    old = raw(f'{stem}-{n}.jsonl.gz')
    source = raw(info['path'])
    screening = exact and stem == 'cap'
    if screening:
        reference = tuple(map(F,start['anchor_truth']))
        current = Screen(info['stress_limit'],reference)
        original = Screen(start['stress_limit'],reference)
        differing = []
    outside = Counter(dict.fromkeys(NAMES,0))
    count = residual_count = 0
    for i, (row, previous) in enumerate(zip(source, old, strict=True)):
        count += 1
        require((row['design'],row['holes']) == (previous['design'],previous['holes']),
                'regenerated stream drift')
        lo, hi = box(row)
        base_lo, base_hi = box(previous)
        require(all(a <= x <= y <= b for a,x,y,b in zip(lo,base_lo,base_hi,hi,strict=True)),
                'new box did not include original')
        require(not any(row[k] for k in ('failures','binary_failures','not_nested')), 'failure log')
        l, h = [tuple(display(x, upper) for x in col) for col, upper in ((lo,False),(hi,True))]
        require(all(a <= b <= c <= d for a,b,c,d in zip(l,lo,hi,h,strict=True)), 'bad display')
        disagreements = [j for j,v in enumerate(previous['dpbsv']) if not l[j] <= F(v) <= h[j]]
        require(disagreements == row['outside'], 'DPBSV comparison discrepancy')
        outside.update(NAMES[j] for j in disagreements)
        if exact:
            target = next(solve)
            truth = tuple(map(F,target['truth']))
            require(valid(lo,hi,truth) and valid(l,h,truth), 'exact mismatch')
            if screening:
                verdict = current.step(i,lo,hi,truth)
                require(verdict == row['verdict'], 'wrong recorded decision')
                if verdict != original.step(i,lo,hi,truth):
                    differing.append(i)
        if residuals:
            other = next(residuals)
            require(row['residual'] == other['residual'] and row['steps'] == other['steps'],
                    'residual or iteration count differs across runs')
            residual_count += 1
    require(count == info['count'] and outside == info['dpbsv_outside'], 'wrong count')
    require(not any(info[k] for k in ('false_prunes','failures','binary_failures','not_nested')),
            'summarized failure')
    stats = {'name':name, 'free_dofs':n, 'nested_boxes':count, 'dpbsv_outside':outside,
             'exact_boxes':count if exact else 0, 'matched_residual_records':residual_count}
    if screening:
        require(current.id == info['best_id'] and current.count == info['screening']
                and current.best == F(info['best_compliance']), 'wrong best solution')
        stats.update(original_gate_decisions=original.count,
                     original_gate_best_id=original.id,
                     reported_gate_decisions=current.count, different_decision_ids=differing,
                     limit_increment=float(current.limit-original.limit))
    return stats


if __name__ == '__main__':
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    print(json.dumps([verify(name, item) for name in ('quick','ledger','fast')
                      for item in load('audit-'+name)], indent=2))
