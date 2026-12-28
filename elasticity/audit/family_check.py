"""Re-solve the four-cube search, including every discarded completion."""
from __future__ import annotations

from collections import Counter
from fractions import Fraction as F
from hashlib import sha256
from itertools import product
from pathlib import Path
import gzip
import json
import os

from flint import fmpq as Q
from editbounds.verified import Bounds
from editbounds.family import OneOfSix
from editbounds.model import Mesh
from editbounds.quick import quick_anchor
from .general_check import fraction
from .oracle import Oracle, require

SHAPE = (5,3,2)
CELLS = (0,5,12,29)


def input_rows(path):
    with gzip.open(path,'rt') as f:
        for line in f:
            yield json.loads(line)


def check_truth(model, rows):
    answers = {}
    digest = sha256()
    for i,(p,row) in enumerate(zip(product(range(6),repeat=len(CELLS)),rows,strict=True)):
        holes = tuple(6*c+k for c,k in zip(CELLS,p,strict=True))
        require(i == row['i'] and tuple(row['choice']) == p, 'damaged case order')
        require(tuple(row['holes']) == holes, 'wrong removed tets')
        system = model.build(holes=holes)
        y = system.outputs(*system.solve())
        require(y == tuple(map(F,row['truth'])), 'reference disagreement')
        digest.update((' '.join(map(str,y))+'\n').encode())
        answers[p] = y
    return answers, digest.hexdigest()


def exact_terms(model):
    anchor = model.build()
    x,h = anchor.solve()
    C0 = anchor.outputs(x,h)[0]
    terms = []
    for c in CELLS:
        t = []
        for e in model.beam[6*c:6*c+6]:
            work = sum(v*x[i]*x[j] for i,j,v in e.stiffness)
            t.append(F(work,e.kden*h*h))
        terms.append(t)
    return C0, terms


def structure(model, answers):
    """Identify algebraically identical free operators on the four disjoint cubes."""
    coords = list(product(*(range(n) for n in SHAPE)))
    origins = [coords[c] for c in CELLS]
    cubes = [{tuple(a+b for a,b in zip(p,v,strict=True))
              for v in product(range(2),repeat=3)} for p in origins]
    require(len(set.union(*cubes)) == 8*len(CELLS),'the selected cubes touch')
    partitions = []
    for c in CELLS:
        op,stress,classes = {},{},[]
        for k,e in enumerate(model.beam[6*c:6*c+6]):
            # The first denominator is positive. A stress denominator can
            # include a sign from the orientation of the local tetrahedron.
            A = tuple(sorted((i,j,F(w,e.kden)) for i,j,w in e.stiffness))
            S = tuple(tuple(sorted((j,F(w,e.sden)) for j,w in row)) for row in e.maps)
            cid = op.setdefault(A,k)
            require(stress.setdefault(S,k) == cid,'different stress equivalence')
            classes.append(cid)
        partitions.append(classes)
    groups, values = {}, {}
    for choice,y in answers.items():
        op = tuple(r[k] for r,k in zip(partitions,choice,strict=True))
        groups.setdefault(op,[]).append(choice)
        require(values.setdefault(op,y) == y,'same operator changed outputs')
    require(len(groups) == len({y[0] for y in values.values()}),'unexplained compliance tie')
    ranked = sorted(values,key=lambda k:values[k][0])
    return {'origins':origins, 'representative_local_ids':partitions,
            'distinct_operators_and_compliances':len(groups),
            'class_sizes':Counter(map(len,groups.values())),
            'minimizers':groups[ranked[0]], 'next_best':groups[ranked[1]]}


def audit_anchor(model, family):
    C0, terms = exact_terms(model)
    require(fraction(family.low) <= C0 <= fraction(family.high), 'anchor work')
    for actual, nominal in zip(terms, family.losses,strict=True):
        for q,v in zip(actual,nominal,strict=True):
            require(0 <= fraction(v) <= q, 'invalid removed work')
    for n in range(1+len(CELLS)):
        for p in product(range(6),repeat=n):
            decrease = sum(row[p[j]] if j < n else min(row) for j,row in enumerate(terms))
            energy = C0-decrease
            require(energy > 0, 'trial became unstiff')
            best_trial_floor = C0**2/energy
            require(fraction(family.floor(p)) <= best_trial_floor, 'invalid descendant floor')
    return len(CELLS)*6


def check_tree(family, answers, summary, rows):
    stats, levels = Counter(), Counter()
    leaves,cuts = {},{}
    for item in summary['proof']:
        p = tuple(item['prefix'])
        require(p not in cuts, 'duplicate cut')
        cuts[p] = (F(item['lower']),tuple(item['incumbent']),F(item['upper']))
        require(cuts[p][0] == fraction(family.floor(p)), 'published floor changed')
        levels[len(p)] += 1
    for p,row in zip(answers,rows,strict=True):
        y = answers[p]
        cover = [p[:j] for j in range(len(CELLS)+1) if p[:j] in cuts]
        if cover:
            require(len(cover) == 1 and tuple(row['cut']) == cover[0], 'ambiguous pruning')
            floor, inc, upper = cuts[cover[0]]
            require(y[0] >= floor >= upper >= answers[inc][0], 'unsound cut')
            stats['pruned'] += 1
        else:
            lo, hi = (tuple(map(F,row[k])) for k in ('lo','hi'))
            require(len(lo) == len(hi) == len(y) == 4, 'output dimension')
            for a,x,b in zip(lo[:-1],y[:-1],hi[:-1],strict=True):
                require(a <= x <= b, 'linear miss')
            require(0 <= lo[-1] and lo[-1]**4 <= y[-1] <= hi[-1]**4, 'stress miss')
            leaves[p] = Bounds(tuple(map(Q,row["lo"])),tuple(map(Q,row["hi"])))
            stats['visited'] += 1
    for _,(_,inc,upper) in cuts.items():
        require(upper == fraction(leaves[inc].hi[0]), 'missing or mismatched incumbent witness')
    order = {}
    def lookup(holes):
        p = tuple(k%6 for k in holes)
        require(p in leaves and p not in order, 'search changed a leaf')
        order[p] = len(order)
        return leaves[p]
    w,best,jumps,observed,rivals = family.search(lookup)
    require(set(jumps) == set(cuts) and set(observed) == set(leaves), 'tree changed')
    for p,(lower, inc, upper) in jumps.items():
        require((fraction(lower), inc, fraction(upper)) == cuts[p], 'prune witness changed')
    require(w == tuple(summary['winner']) and best == leaves[w], 'wrong returned incumbent')
    require(list(rivals) == [tuple(q) for q in summary['unresolved']], 'rival mismatch')
    minimum = min(y[0] for y in answers.values())
    winners = [p for p,y in answers.items() if y[0] == minimum]
    require(answers[w][0] == minimum == F(summary['exact_C']), 'wrong minimum')
    require(all(q in leaves and q not in cuts for q in rivals), 'lost rival')
    for p in winners:
        require(p == w or p in rivals or answers[w][0] == fraction(leaves[w].hi[0]), 'lost exact tie')
    if 'all_minimizers' in summary:
        require(winners == [tuple(q) for q in summary['all_minimizers']], 'tie list')
    gap = min(y[0]-minimum for y in answers.values() if y[0] != minimum)
    if 'next_gap' in summary:
        require(float(gap) == summary['next_gap'], 'runner-up gap')
    return {'total':len(answers),'cut_count':len(cuts),'cut_counts_by_depth':levels,
            'checks':stats,'winner':w,'unresolved':list(rivals),'all_minimizers':winners,
            'minimum_compliance':float(minimum),'next_strict_gap':float(gap)}


def main():
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    report = json.loads(Path('results/family.json').read_text())
    require(tuple(report['cells']) == CELLS, 'unexpected cube selection')
    path = Path('results/family.jsonl.gz')
    oracle = Oracle(*SHAPE)
    family = OneOfSix.prepare(quick_anchor(Mesh(*SHAPE)), CELLS)
    terms = audit_anchor(oracle,family)
    answers,digest = check_truth(oracle,input_rows(path))
    print(json.dumps({'anchor_terms':terms,'prefixes':sum(6**i for i in range(len(CELLS)+1)),
                      'independent_output_digest':digest,
                      'equivalence':structure(oracle,answers),
                      **check_tree(family,answers,report,input_rows(path))},indent=2))


if __name__ == '__main__':
    main()
