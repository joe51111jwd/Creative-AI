"""Independently regenerate the exact full-field inputs to Lean.

Example from the repository root
    .venv/bin/python -m audit.witness_check

No edited solver, field generator, or archive truth is used to solve for x.
The SHA-256 comparison binds the separately assembled model, loads, fields,
output indices, interval endpoints and stress operators to each Lean input.
This is a check of the serialized inputs, not a second Lean kernel run.
"""
from __future__ import annotations

from argparse import ArgumentParser
from fractions import Fraction as F
from hashlib import sha256
from math import gcd, lcm
from pathlib import Path
import gzip
import json

from .oracle import Oracle, require, support_check


def pair(x):
    r = F(x)
    return f'⟨{r.numerator},{r.denominator}⟩'


def scales(system):
    gcd_k = gcd(system.denominator, *system.f.values())
    for row in system.K:
        gcd_k = gcd(gcd_k, *row.values())
    s = 1
    for e in system.tets:
        common = gcd(abs(e.sden), *(w for row in e.maps for _, w in row))
        s = lcm(s, abs(e.sden)//common)
    return system.denominator//gcd_k, s


def valid(lo, hi, truth):
    return (len(lo) == len(hi) == len(truth) == 4 and
            all(a <= x <= b for a, x, b in zip(lo[:3], truth[:3], hi[:3], strict=True)) and
            hi[3] >= 0 and max(0, lo[3])**4 <= truth[3] <= hi[3]**4)


def fresh_case(oracle, item):
    system = oracle.build(item.get('design'), item.get('holes', []))
    x, h = system.solve()
    outputs = system.outputs(x, h)
    require(outputs == tuple(map(F, item['truth'])), 'archive truth mismatch')
    require(valid(list(map(F, item['lo'])), list(map(F, item['hi'])), outputs), 'interval miss')
    k, s = scales(system)
    i, j = system.observations
    ix = item['i']
    values = ' '.join(map(str, x))
    endpoints = ','.join('⟨'+pair(a)+',⟨0,1⟩,'+pair(b)+'⟩'
                         for a, b in zip(item['lo'], item['hi'], strict=True))
    equations = system.equation_string(k)
    stresses = system.stress_string(s)
    body = f'''namespace Case{ix}
open LocalEdit.Witness LocalEdit.Replay
set_option maxRecDepth 65536
set_option maxHeartbeats 64000000
noncomputable def values : Nat → Int := nodal% "{values}"
noncomputable def model : Field := ⟨values,{h},{k},{s},equations% "{equations}",stresses% "{stresses}",{i},{j}⟩
noncomputable def bounds : Row := ⟨{endpoints}⟩
theorem verified : Certified model bounds :=
  verify_sound (by decide +kernel)
#print axioms verified
end Case{ix}
'''
    return body.encode(), len(x), len(system.tets)


def independent_batch(dataset, oracle, records, ids):
    digest = sha256(b'import LocalEdit.ReadData\n')
    equations = elements = 0
    for i in ids:
        data, n, m = fresh_case(oracle, records[i])
        digest.update(data)
        equations += n
        elements += m
    return {'dataset': dataset, 'ids': ids, 'equations': equations, 'elements': elements,
            'sha256': digest.hexdigest()}


def check_manifest(batches, manifest, folder, local=None):
    keys = ('dataset', 'ids', 'equations', 'elements', 'sha256')
    target = [{k: r[k] for k in keys} for r in manifest['batches']]
    require(batches == target, 'mismatching replay inputs or batch coverage')
    for dataset in ('exact', 'dispersed'):
        count = json.loads((folder / (dataset+'.json')).read_text())['count']
        ids = [j for b in batches if b['dataset'] == dataset for j in b['ids']]
        require(ids == list(range(count)), 'missing or duplicate case in batch manifest')
    require(all(b['dataset'] in ('exact', 'dispersed') for b in batches), 'unknown dataset')
    for b in manifest['batches']:
        require(b['axioms'] == ['propext', 'Classical.choice', 'Quot.sound'], 'unexpected axioms')
        if local:
            path = local / f"{b['dataset']}_{b['ids'][0]}_{b['ids'][-1]}.lean"
            require(sha256(path.read_bytes()).hexdigest() == b['sha256'], f'wrong hash for {path}')
            require(path.with_suffix('.log').read_text().splitlines() == [
                f"'Case{j}.verified' depends on axioms: [propext, Classical.choice, Quot.sound]"
                for j in b['ids']], f'wrong proof log for {path}')
    summary = {'rows': sum(len(b['ids']) for b in batches),
               'equations': sum(b['equations'] for b in batches),
               'elements': sum(b['elements'] for b in batches)}
    require(summary == {k: manifest[k] for k in summary}, 'mismatching replay totals')
    return summary


def generate(folder, batch_size, limit):
    support_check()
    rows = []
    for dataset in ('exact', 'dispersed'):
        config = json.loads((folder / (dataset+'.json')).read_text())
        oracle = Oracle(**config['mesh'])
        with gzip.open(folder / (dataset+'.jsonl.gz'), 'rt') as stream:
            records = [json.loads(line) for line in stream]
        require([r['i'] for r in records] == list(range(config['count'])), 'incomplete dataset')
        n = len(records) if limit is None else min(limit, len(records))
        for start in range(0, n, batch_size):
            ids = list(range(start, min(start+batch_size, n)))
            batch = independent_batch(dataset, oracle, records, ids)
            existing = Path('.work/fields') / f'{dataset}_{ids[0]}_{ids[-1]}.json'
            if existing.exists():
                info = json.loads(existing.read_text())
                require(batch == {k: info[k] for k in batch}, f'mismatch with {existing}')
            rows.append(batch)
            if ids[-1] == n-1 or (ids[-1]+1) % 128 == 0:
                print(dataset, ids[-1]+1, 'independent full solves', flush=True)
    return rows


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--folder', type=Path, default=Path('results'))
    parser.add_argument('--batch-size', type=int, default=8)
    parser.add_argument('--pilot', type=int, help='only check the initial rows of each dataset')
    parser.add_argument('--store', type=Path, help='write intermediate SHA-256 and row counts')
    parser.add_argument('--compare', type=Path, help='verify previously stored batches only')
    parser.add_argument('--local', type=Path, help='also inspect materialized Lean sources and logs')
    args = parser.parse_args()
    require(args.batch_size > 0 and (args.pilot is None or args.pilot > 0), 'invalid length')
    batches = (json.loads(args.compare.read_text()) if args.compare
               else generate(args.folder, args.batch_size, args.pilot))
    if args.store:
        args.store.write_text(json.dumps(batches, separators=(',', ':'))+'\n')
    path = args.folder / 'field-replay.json'
    if args.pilot is None and (path.exists() or not args.store):
        summary = check_manifest(batches, json.loads(path.read_text()), args.folder, args.local)
        print(json.dumps({**summary, 'matching_lean_input_batches': len(batches)}, indent=2))
    else:
        print('Full manifest comparison pending')


if __name__ == '__main__':
    main()
