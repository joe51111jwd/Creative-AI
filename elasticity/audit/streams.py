"""Validate archived stream transitions, pruning and reported counts.

This checks the full exact and timing logs and the hashes of the rational
Lean inputs. The residual audit files record norms, not full fields. Their
consistency is checked here. See residual_check.py for selected full reruns.
"""
from __future__ import annotations

from collections import Counter
from fractions import Fraction as F
from hashlib import sha256
from pathlib import Path
import gzip
import json
import math

from .oracle import Oracle, require
from .witness_check import pair, valid

FOLDER = Path('results')
INITIAL = dict(height=192, fins=[dict(depth=108, offset=64, shear=256), None,
                                dict(depth=98, offset=52, shear=200), None])


def load(name):
    return json.loads((FOLDER / (name+'.json')).read_text())


def raw(path):
    with gzip.open(FOLDER / path, 'rt') as stream:
        for i, line in enumerate(stream):
            row = json.loads(line)
            require(row['i'] == i, f'nonconsecutive row in {path}')
            yield row


def box(item):
    lo, hi = (tuple(map(F, item[k])) for k in ('lo', 'hi'))
    require(len(lo) == len(hi) == 4 and all(a <= b for a, b in zip(lo, hi)), 'invalid interval')
    require(all(not (v.denominator & (v.denominator-1)) for v in (*lo, *hi)),
            'nondyadic endpoint')
    return lo, hi


def check_lean(name, records):
    batches = [b for b in load('lean-replay') if b['dataset'] == name]
    start = 0
    for log in batches:
        require(log['start'] == start and log['rows'] > 0, 'gap in Lean replay batches')
        require(log['axioms'] == ['[propext, Classical.choice, Quot.sound]'], 'unexpected axioms')
        lines = ['import LocalEdit.RationalChecks', 'open LocalEdit.Replay',
                 'set_option maxRecDepth 16384', 'set_option maxHeartbeats 16000000',
                 'set_option linter.unusedVariables false']
        stop = start+log['rows']
        ids = range(start, stop, 16)
        require(len(ids) == log['theorems'], 'wrong theorem count')
        for i in ids:
            data = []
            for item in records[i:min(i+16, stop)]:
                tests = ['⟨'+','.join(map(pair, values))+'⟩' for values in
                         zip(item['lo'], item['truth'], item['hi'], strict=True)]
                data.append('⟨'+','.join(tests)+'⟩')
            lines += [f'def rows{i} : List Row := [', ',\n'.join(data), ']',
                      f'theorem checked{i} : ∀ r ∈ rows{i}, Valid r :=',
                      '  batch_sound (by decide +kernel)', f'#print axioms checked{i}']
        digest = sha256(('\n'.join(lines)+'\n').encode()).hexdigest()
        require(digest == log['sha256'], 'rational replay hash mismatch')
        start = stop
    require(start == len(records), 'rational replay incomplete')
    return len(batches)


def cap_move(previous, current):
    a, b = previous['fins'], current['fins']
    changed = [j for j in range(4) if a[j] != b[j]]
    step = abs(previous['height'] - current['height'])
    require(len(changed)+bool(step) == 1, 'cap step changed multiple features')
    if step:
        require(step <= 8 and 160 <= current['height'] <= 224, 'invalid movement')
        return 'move'
    j, = changed
    if b[j] is None:
        return 'remove'
    require(a[j] is None and 64 <= b[j]['depth'] <= 144 and 32 <= b[j]['offset'] <= 96
            and 96 <= b[j]['shear'] <= 512, 'invalid attachment geometry')
    return 'add'


def check_exact(name, records):
    meta = load(name)
    require(len(records) == meta['count'] and not meta['misses'] and not meta['binary64_misses'],
            'exact archive incomplete or misses reported')
    cap = name == 'exact'
    previous, decisions, operations, seen = INITIAL, Counter(), Counter(), {}
    active = set()
    best_id, resets = -1, 0
    if cap:
        model = Oracle(**meta['mesh']).build(INITIAL)
        best = model.outputs(*model.solve())
        upper = tuple(map(F, meta['anchor_hi']))
        limit = F(meta['stress_limit'])
        require(best == tuple(map(F, meta['anchor_truth'])) and best[0] <= upper[0]
                and best[-1] <= limit**4 and upper[-1] == limit, 'invalid anchor')
    for i, item in enumerate(records):
        lo, hi = box(item)
        truth = tuple(map(F, item['truth']))
        require(valid(lo, hi, truth), 'exact comparison failed')
        if cap:
            d = item['design']
            kind = cap_move(previous, d)
            require(kind == item['kind'], 'mislabeled cap move')
            key = json.dumps(d, sort_keys=True)
            previous = d
            require(item['prior_best'] == best_id and best[-1] <= limit**4, 'wrong incumbent')
            if lo[-1] > limit:
                verdict = 'infeasible'
                require(truth[-1] > limit**4, 'false infeasibility')
            elif lo[0] >= upper[0]:
                verdict = 'no_improvement'
                require(truth[0] >= best[0], 'wrong objective rejection')
            elif hi[-1] <= limit and hi[0] < upper[0]:
                verdict = 'incumbent'
                require(truth[-1] <= limit**4 and truth[0] < best[0], 'invalid improvement')
                upper, best, best_id = hi, truth, i
            else:
                verdict = 'retain'
            require(verdict == item['decision'], 'pruning verdict mismatch')
            decisions[verdict] += 1
        else:
            j, k = item['cell'], item['missing']
            expected = [p for p in active if p//6 == j]
            if k is None:
                kind = 'restore'
                require(len(expected) == 1, 'restoring absent hole')
                active.remove(expected[0])
            else:
                kind = 'remove'
                require(0 <= k < 6 and not expected, 'second hole in cube')
                active.add(6*j+k)
            key = tuple(sorted(active))
            require(key == tuple(item['holes']), 'unexpected current holes')
            resets += not active
        require(seen.setdefault(key, (lo, hi, truth)) == (lo, hi, truth), 'path-dependent outputs')
        operations[kind] += 1
    require(len(seen) == meta['distinct_designs'] and dict(operations) == meta['operations'],
            'stream count mismatch')
    if cap:
        require(meta['screening'] == dict(decisions) and meta['best_id'] == best_id
                and not meta['false_prunes'], 'wrong screening summary')
    else:
        require(meta['cancellations'] == resets and not meta['drift'], 'wrong reset summary')
    return {'rows': len(records), 'distinct': len(seen), 'operations': operations,
            'rational_input_hashes_matched': check_lean(name, records),
            **({'decisions': decisions, 'best_id': best_id} if cap else {'resets': resets})}


def speed(info, records):
    mode, mesh = info['mode'], info['mesh']
    cap = mode == 'cap'
    same_mesh = mesh == load('exact' if cap else 'dispersed')['mesh']
    a = next(row for row in load('audit-'+mode) if row['mesh'] == mesh)
    previous = set()
    max_residual, steps, resets = F(0), 0, 0
    count = flagged = off_reset = 0
    max_error = [F(0)]*4
    bounded, full, fill = [], [], Counter()
    n = 6*math.prod(mesh.values())
    for i, (item, stamp, reference) in enumerate(zip(raw(info['path']), raw(a['path']), records,
                                                       strict=True)):
        count += 1
        lo, hi = box(item)
        if same_mesh:
            require((lo, hi) == box(reference), 'same-mesh boxes differ')
        if cap:
            require(item['design'] == reference['design'] and not item['holes'], 'cap case drift')
        else:
            holes = set(item['holes'])
            require(len(holes ^ previous) == 1 and all(0 <= j < n for j in holes)
                    and len({j//6 for j in holes}) == len(holes) == len(item['holes']) <= 16,
                    'nonlocal or invalid dispersed transition')
            require(item['design'] is None, 'mixed design in dispersed stream')
            previous = holes
            resets += not holes
        flags = []
        for j, (l, r, x, y, approx) in enumerate(zip(item['double_lo'], item['double_hi'],
                                                    lo, hi, item['dpbsv'], strict=True)):
            require(F(l) <= x <= y <= F(r), 'inward display rounding')
            require(F(math.nextafter(l, math.inf)) > x and F(math.nextafter(r, -math.inf)) < y,
                    'unnecessarily wide binary64 display')
            if not l <= approx <= r:
                flags.append(j)
                fill[j] += 1
        require(flags == item['outside'], 'double diagnostic mismatch')
        flagged += bool(flags)
        off_reset += bool(flags and item['holes'])
        bounded.append(item['certification_s'])
        full.append(item['banded_s'])
        require(not stamp['failures'] and stamp['bits'] == 288, 'unresolved comparison')
        rho = F(stamp['residual'])
        require(rho >= 0, 'negative residual norm')
        extra = (2+sum(fin is not None for fin in item['design']['fins'])) if cap else 0
        C = 90*(n+extra)**2 * (16 if item['holes'] else 1)
        delta = C*C*rho
        err = [(F(43, 20) if cap else F(11, 20))*delta, delta, delta, 25*C*rho]
        max_error = [max(x, y) for x, y in zip(max_error, err)]
        max_residual = max(max_residual, rho)
        steps = max(steps, stamp['steps'])
    require(count == info['count'] == a['count'] and not a['failures'] and not a['retries'],
            'timing count mismatch')
    require(max_residual and float(max_residual) == a['max_residual'] and steps == a['max_steps']
            and list(map(float, max_error)) == a['max_error'], 'residual summary mismatch')
    require(flagged == info['double_outside_rows'] and list(info['double_outside'].values()) ==
            [fill[j] for j in range(4)], 'DPBSV summary mismatch')
    b, d = sum(bounded), sum(full)
    require(b == info['certified_total_s'] and d == info['double_total_s'] and
            d/b == info['online_speedup'] and (d+info['double_setup_s']) /
            (b+info['certified_setup_s']) == info['including_setup_speedup'], 'timing sum mismatch')
    return {'rows': count, 'outside_binary64': flagged,
            **({} if cap else {'resets': resets, 'outside_away_from_resets': off_reset})}


def main():
    logs = {name: list(raw(name+'.jsonl.gz')) for name in ('exact', 'dispersed')}
    exact = {name: check_exact(name, records) for name, records in logs.items()}
    timing = {info['path']: speed(info, logs['exact' if info['mode'] == 'cap' else 'dispersed'])
              for info in load('speed')}
    print(json.dumps({'exact': exact, 'timing': timing}, indent=2))


if __name__ == '__main__':
    main()
