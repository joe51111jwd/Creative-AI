"""Independent exact solution and hash check for grouped full-field Lean replays.

The first pass solves each assembled P1 system and reconstructs every Lean
source from the recorded intervals. The optional second pass compares all
source hashes, IDs, totals and materialized proof logs to those independent
results.
"""
from __future__ import annotations

from argparse import ArgumentParser
from collections import Counter, defaultdict
from fractions import Fraction as F
from hashlib import sha256
from pathlib import Path
import json
import os

from .oracle import Oracle, require, support_check
from .streams import INITIAL, box, load, raw
from .witness_check import fresh_case, pair, valid

DATASETS = {'green': 'green', 'quick': 'exact', 'ledger': 'dispersed'}
LABELS = {'green': ('one', 'four', 'four_near', 'projected', 'two_anchors'),
          'quick': ('quick', 'original'), 'ledger': ('ledger', 'original')}
AXIOMS = ['propext', 'Classical.choice', 'Quot.sound']


def check_record(r, mesh):
    i, kind, h = r['i'], r['kind'], r['holes']
    require(kind == ('scattered', 'cluster', 'mixed', 'drop_cap')[i % 4], 'wrong kind')
    cells = {k//6 for k in h}
    require(2 <= len(cells) <= 4 and len(cells) == len(h), 'wrong hole pattern')
    if kind == 'cluster':
        require(len({j//(mesh['ny']*mesh['nz']) for j in cells}) == 1, 'wrong cluster layer')
    if kind in ('cluster', 'scattered'):
        require(r['design'] == INITIAL, 'unexpected cap edit')
    else:
        cap = mesh['nx']-1, mesh['ny']//2, mesh['nz']//2
        cells.add((cap[0]*mesh['ny']+cap[1])*mesh['nz']+cap[2])
        require((r['design'] is None) == (kind == 'drop_cap'), 'wrong cap status')
    near = sorted({6*c+t for c in cells for t in range(6)}.difference(h))
    require(r['near'] == near, 'wrong stress refinement set')


def read_cases(name):
    origin = DATASETS[name]
    cases = list(raw(origin+'.jsonl.gz'))
    if name != 'green':
        for r, other in zip(cases, raw(name+'-180.jsonl.gz'), strict=True):
            for key, default in (('i', None), ('design', None), ('holes', [])):
                require(r.get(key, default) == other.get(key, default), 'edited design mismatch')
            r['variants'] = {name: other}
    return cases


def row(bound):
    return '⟨'+','.join('⟨'+pair(lo)+',⟨0,1⟩,'+pair(hi)+'⟩' for lo, hi in
                        zip(*bound, strict=True))+'⟩'


def grouped(oracle, item, bounds):
    truth = tuple(map(F, item['truth']))
    for lo, hi in bounds:
        require(valid(lo, hi, truth), 'missed archived output')
    low, high = ([op(col) for col in zip(*(b[j] for b in bounds), strict=True)]
                 for j, op in enumerate((max, min)))
    current = {**item, 'lo': low, 'hi': high}
    basic, n, m = fresh_case(oracle, current)
    prefix, tail = basic.decode().split('#print axioms verified\n')
    many = ',\n'.join(row(b) for b in bounds)
    text = (prefix+'noncomputable def others : List Row := [\n'+many+'\n]\n'
            'theorem allVerified : ∀ b ∈ others, Certified model b :=\n'
            '  many verified (by decide +kernel)\n#print axioms allVerified\n'+tail)
    return text.encode(), n, m


def statistics(cases, labels, meta):
    seen, kinds = set(), Counter()
    pct = {name:Counter() for name in labels}
    paid = defaultdict(list)
    extra = Counter()
    below = defaultdict(list)
    for item in cases:
        check_record(item, meta['mesh'])
        kind = item['kind']
        seen.add((tuple(item['holes']), json.dumps(item['design'], sort_keys=True)))
        kinds[kind] += 1
        value = F(item['truth'][-1])
        widths = {}
        for name in labels:
            src = item if name == labels[-1] else item['variants'][name]
            lo, hi = box(src)
            w = hi[3]-lo[3]
            widths[name] = w
            # Compare 20 times the true width to the positive fourth root.
            pct[name][kind] += int((20*w)**4 <= value)
            paid[name].append(item[name+'_cpu_s'])
        paid['exact'].append(item['exact_cpu_s'])
        if item['design'] is not None:
            require(box(item) == box(item['variants']['projected']), 'expected reused box')
            require(item['two_anchors_cpu_s'] == item['projected_cpu_s'], 'wrong reused CPU time')
            extra['reused_projected'] += 1
        for new, old in (('projected','four_near'), ('two_anchors','projected')):
            suffix = 'narrower' if widths[new] < widths[old] else (
                'wider' if widths[new] > widths[old] else 'equal')
            extra[new+'_'+suffix] += 1
            if suffix == 'wider':
                below[new].append(item['i'])
    require(len(seen) == meta['distinct'] and kinds == meta['types'], 'stream classification')
    require(sum(paid.pop('exact')) == meta['full_cpu_s'], 'reference time sum')
    for name in labels:
        info = meta['variants'][name]
        require(info['total_cpu_s'] == sum(paid[name]), 'variant time sum')
        require(info['below_5pct_of_truth'] == pct[name], 'relative-width statistic')
    return {'distinct':len(seen), 'type_counts':kinds, 'width_at_most_five_percent':pct,
            'stress_comparisons':extra, 'wider_row_ids':below}


def batch_path(folder, name, ids):
    return folder/f'{name}_{ids[0]}_{ids[-1]}.lean'


def regenerate(name, size, local):
    support_check()
    meta = load(DATASETS[name])
    labels = LABELS[name]
    oracle = Oracle(**meta['mesh'])
    cases = read_cases(name)
    require(len(cases) == meta['count'], 'incomplete stream')
    info = statistics(cases, labels, meta) if name == 'green' else {}
    batches = []
    for start in range(0, len(cases), size):
        rows = cases[start:start+size]
        ids = [r['i'] for r in rows]
        digest = sha256(b'import LocalEdit.Batch\n')
        n = m = 0
        for r in rows:
            bounds = [box(r['variants'][label]) for label in labels[:-1]]+[box(r)]
            data, x, y = grouped(oracle, r, bounds)
            n += x
            m += y
            digest.update(data)
        if local:
            path = batch_path(local, name, ids)
            if path.exists():
                require(digest.hexdigest() == sha256(path.read_bytes()).hexdigest(),
                        f'input mismatch {path}')
        batches.append({'ids': ids, 'boxes': len(ids)*len(labels), 'equations': n, 'elements': m,
                        'sha256': digest.hexdigest()})
        if ids[-1] == len(cases)-1 or (ids[-1]+1) % 256 == 0:
            print(name, ids[-1]+1, 'independently solved fields', flush=True)
    return {'dataset':name, 'labels':list(labels), 'batches':batches, 'statistics':info}


def reconcile(report, local):
    name, batches = report['dataset'], report['batches']
    official = load(name+'-fields')
    for key in ('dataset','labels'):
        require(report[key] == official[key], f'mismatched {key}')
    require(official['axioms'] == AXIOMS, 'unexpected group axioms')
    ids = [i for batch in batches for i in batch['ids']]
    require(ids == list(range(load(DATASETS[name])['count'])), 'coverage gap')
    require(len(ids) == official['fields'], 'wrong number of fields')
    for entry, recorded in zip(batches, official['batches'], strict=True):
        require(entry == {k:recorded[k] for k in entry}, 'batch hash, IDs or totals mismatch')
        if local:
            path = batch_path(local,name,entry['ids'])
            require(sha256(path.read_bytes()).hexdigest() == entry['sha256'],
                    f'changed grouped source {path}')
            logs = [f"'Case{j}.allVerified' depends on axioms: ["+', '.join(AXIOMS)+']'
                    for j in entry['ids']]
            require(path.with_suffix('.log').read_text().splitlines() == logs,
                    f'wrong axiom log {path}')
    totals = {k:sum(b[k] for b in batches) for k in ('boxes','equations','elements')}
    require(all(official[k] == v for k,v in totals.items()), 'incorrect totals')
    return {'dataset':name, 'fields':len(ids), 'matching_batches':len(batches),
            **totals, **report['statistics']}


def main():
    p = ArgumentParser(description=__doc__)
    p.add_argument('dataset', choices=tuple(DATASETS))
    p.add_argument('--batch-size', type=int, default=8)
    p.add_argument('--local', type=Path)
    modes = p.add_mutually_exclusive_group()
    modes.add_argument('--store',type=Path)
    modes.add_argument('--compare',type=Path)
    args = p.parse_args()
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    if args.compare:
        result = json.loads(args.compare.read_text())
        require(result['dataset'] == args.dataset, 'dataset mismatch')
    else:
        result = regenerate(args.dataset,args.batch_size,args.local)
    if args.store:
        args.store.write_text(json.dumps(result, separators=(',',':'))+'\n')
    if not args.store or (Path('results')/(args.dataset+'-fields.json')).exists():
        print(json.dumps(reconcile(result,args.local), indent=2))


if __name__ == '__main__':
    main()
