"""Audit the archived four-cube interaction search and 2,048 iterate sequences."""
from __future__ import annotations

from argparse import ArgumentParser
from collections import Counter
from fractions import Fraction as F
from hashlib import sha256
from pathlib import Path
import json
import os

from flint import fmpq as Q
import numpy as np

from editbounds.interactions import InteractingFamily
from editbounds.model import Mesh
from editbounds.verified import Bounds
from .family_check import SHAPE, CELLS, input_rows
from .general_check import contains, fraction
from .interaction_check import Independent, Instrumented
from .oracle import Oracle, require

RESULTS = Path('results')
NAMES = ('compliance','tip_z','mid_y','stress4')


def quantiles(column):
    return dict(zip(('min','median','p95','max'),
                    map(float,np.quantile(column,[0,.5,.95,1])),strict=True))


def box(row):
    return Bounds(tuple(map(Q,row['lo'])),tuple(map(Q,row['hi'])))


def family_answers():
    records = list(input_rows(RESULTS/'family.jsonl.gz'))
    answers = {tuple(r['choice']):tuple(map(F,r['truth'])) for r in records}
    digest = sha256()
    for y in answers.values():
        digest.update((' '.join(map(str,y))+'\n').encode())
    independent = json.loads(Path('audit/family.json').read_text())
    require(digest.hexdigest() == independent['independent_output_digest'], 'unchecked family')
    require(len(records) == len(answers) == 6**4, 'missing family choices')
    return answers


def verify_family():
    ref = Independent(SHAPE)
    reported = json.loads((RESULTS/'pair.json').read_text())
    atlas = Instrumented.prepare(Mesh(*SHAPE),CELLS)
    family = InteractingFamily.prepare(atlas,CELLS)
    for j,opt in atlas.options.items():
        ref.site(j,opt)
    one,pair = ref.scores(atlas,family)
    require(Q(reported['base_lower']) == family.low, 'changed base term')
    for i,row in enumerate(reported['unary']):
        require(tuple(map(Q,row)) == family.losses[i], 'changed individual terms')
    recorded = {(i,a,j,b):Q(value) for i,a,j,b,value in reported['pair']}
    require(recorded == family.pair, 'changed pair terms')
    answers = family_answers()
    leaves = {tuple(r['choice']):box(r) for r in reported['leaves']}
    cuts = {tuple(r['prefix']):(Q(r['lower']),tuple(r['witness']),Q(r['upper']))
            for r in reported['cuts']}
    costs, minima,slacks = {},{},[]
    for choice,y in answers.items():
        value = ref.baseline+sum(one[i,k] for i,k in enumerate(choice))
        value += sum(pair[i,k,j,choice[j]] for i,k in enumerate(choice) for j in range(i))
        require(fraction(value) <= y[0], 'trial score above truth')
        costs[choice] = value
        cover = []
        for n in range(1+len(choice)):
            p = choice[:n]
            minima[p] = min(minima.get(p,value),value)
            if p in cuts:
                cover.append(cuts[p])
        require(len(cover)+int(choice in leaves) == 1, 'not a partition')
        if cover:
            lo,winner,hi = cover[0]
            require(value >= lo >= hi == leaves[winner].hi[0], 'invalid pruning witness')
        else:
            contains(leaves[choice],y)
        slacks.append(float((y[0]-fraction(family.floor(choice)))/y[0]))
    require(quantiles(slacks) == reported['lower_slack_relative'], 'different leaf slacks')
    for p,V in minima.items():
        require(family.floor(p) <= V, 'invalid branch lower score')
    def lookup(holes):
        return leaves[tuple(k%6 for k in holes)]
    w,chosen,actual,used,rivals = family.search(lookup)
    require(actual == cuts and used == leaves, 'search tree changed')
    require(w == tuple(reported['winner']) and set(rivals) == set(map(tuple,reported['rivals'])),
            'winner or rivals changed')
    require(chosen.hi[0] == Q(reported['best_upper']),'missing incumbent upper')
    minimum = min(y[0] for y in answers.values())
    winners = {p for p,y in answers.items() if y[0] == minimum}
    require(winners == set(leaves), 'different minimizers')
    return {'choices':len(costs),'prefixes':len(minima),'cuts':len(cuts),'visited':len(leaves),
            'minimizers':sorted(winners),'individual_scores':len(one),
            'pair_scores':len(pair),'negative_pairs':sum(v<0 for v in pair.values()),
            'max_relative_leaf_slack':max(slacks)}


def verify_sweep():
    oracle = Oracle(*SHAPE)
    records = input_rows(RESULTS/'interactions.jsonl.gz')
    originals = input_rows(RESULTS/'dispersed.jsonl.gz')
    report = json.loads((RESULTS/'interactions.json').read_text())
    require(report['count'] == 2048 and report['steps'] == 3, 'missing sequences')
    times,answers,intervals,sizes = [],{},{},Counter()
    widths = [[] for _ in range(4)]
    for i,(row,anchor) in enumerate(zip(records,originals,strict=True)):
        require(row['i'] == anchor['i'] == i and row['holes'] == anchor['holes'],
                'archive mismatch')
        holes = tuple(row['holes'])
        sizes[str(len(holes))] += 1
        if holes not in answers:
            system = oracle.build(holes=holes)
            answers[holes] = system.outputs(*system.solve())
        y = answers[holes]
        require(tuple(map(F,anchor['truth'])) == y, 'wrong reference')
        boxes = [box(r) for r in row['boxes']]
        require(len(boxes) == 3 and intervals.setdefault(holes,boxes) == boxes,
                'wrong count or reversal drift')
        for n,b in enumerate([box(anchor),*boxes]):
            contains(b,y)
            widths[n].append([float(h-l) for l,h in zip(b.lo,b.hi,strict=True)])
        for outer,inner in zip(boxes,boxes[1:]):
            require(all(a <= b <= c <= d for a,b,c,d in
                        zip(outer.lo,inner.lo,inner.hi,outer.hi,strict=True)), 'intersection drift')
        times.append(row['cpu_s'])
    require(len(times) == 2048 and sizes == report['sizes'], 'case histogram')
    require(quantiles(times) == report['each_s'] and sum(times) == report['online_cpu_s'],
            'duration discrepancy')
    values = [{k:quantiles(col) for k,col in zip(NAMES,zip(*series,strict=True),strict=True)}
              for series in widths]
    require(values == report['widths'], 'width statistics')
    return {'cases':len(times),'distinct_designs':len(answers),'intact_returns':sizes['0'],
            'interaction_boxes':3*len(times),'median_widths_ledger_and_3_steps':
            {k:[v[k]['median'] for v in values] for k in NAMES}}


def main():
    p = ArgumentParser(description=__doc__)
    p.add_argument('--family-only',action='store_true')
    args = p.parse_args()
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    results = {'family':verify_family()}
    if not args.family_only:
        results['sweep'] = verify_sweep()
    print(json.dumps(results,indent=2))


if __name__ == '__main__':
    main()
