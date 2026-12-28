"""Reconcile independent unit-brick search totals against checkpoint logs.

Use --running only while generating a fresh four-hour recording. Each
checkpoint is a cumulative snapshot, so its counts must never decrease.
"""
from __future__ import annotations

from argparse import ArgumentParser
from datetime import datetime
from hashlib import sha256
from pathlib import Path
import json

MANIFEST = Path('bricks/solver/CERTIFICATE.sha256')
SOURCES = ('brick_search.py', 'brick_cases.py', 'brick_oracle.py')
FAMILIES = ('filament', 'bridge', 'comb', 'labyrinth', 'perforated', 'cavity',
            'islands', 'slab', 'corner')
UNSUPPORTED = ('unanchored', 'edge', 'point', 'isolated', 'three_pins')


def require(ok, what):
    if not ok:
        raise ValueError(what)


def verify_manifest(report):
    require(sha256(MANIFEST.read_bytes()).hexdigest() == report['certificate_manifest_sha256'],
            'certificate manifest changed')
    records = [row.split() for row in MANIFEST.read_text().splitlines()]
    require(len(records) == len({name for _, name in records}) == 7, 'certificate file count')
    for digest, name in records:
        require(sha256(Path(name).read_bytes()).hexdigest() == digest,
                f'certificate source changed {name}')
    test_code = b''.join((Path('audit')/name).read_bytes() for name in SOURCES)
    require(sha256(test_code).hexdigest() == report['search_sources_sha256'],
            'search code changed')


def count(record, label, expected):
    d = record[label]
    require(all(isinstance(v, int) and v >= 0 for v in d.values()),
            f'invalid count in {label}')
    require(sum(d.values()) == expected, f'wrong {label} subtotal')


def compare(report, events, running):
    verify_manifest(report)
    require(report['status'] == 'passed' or (running and report['status'] == 'running'),
            'search not complete')
    require(report['requested_seconds'] == 14400 and report['requested_cases'] is None,
            'unexpected stopping condition')
    require(report['first_index'] == 0 and report['seed'] == 20261228, 'seed or offset')
    require(len(report['affinity']) == 1 and report['niceness'] == 19,
            'priority or CPU affinity')
    if report['status'] == 'passed':
        require(report['elapsed_seconds'] >= 14400, 'early stop')
    n = report['completed_cases']
    require(n == report['next_index'] and n > 1530, 'missing prefix')
    accepted = report['cases']['accepted']
    refused = report['cases']['outside_support_class_refused']
    boxes = report['checks']['completed_boxes']
    require(accepted+refused == n, 'unclassified grid')
    for key in ('cases', 'grid_families'):
        count(report, key, n)
    for key in ('methods', 'loads', 'force_denominator_exponent', 'compliance_denominator_bits'):
        count(report, key, accepted)
    for key in ('proposals', 'upper_status'):
        count(report, key, boxes)
    c = report['checks']
    hi = report['upper_status']
    require(hi['truth_too_large']+hi['bound_too_large'] == c['binary64_upper_infinite'],
            'infinite endpoint count')
    require(hi['finite'] >= c['binary64_exact'] >= c['zero_force_proposals'],
            'exact point boxes')
    require(c['unexpected_refusals'] == 0, 'unexpected refusal')
    proposals = report['proposals']
    for kind in ('nearest', 'reversed', 'toward_zero', 'zero'):
        require(proposals[kind] == accepted, f'missing proposal {kind}')
    require(proposals['max_alternating'] == proposals['impulse'] <= accepted,
            'adverse trial count')
    require(proposals['near_half']+proposals['subnormal'] == proposals['impulse'],
            'rounding boundary count')
    require(proposals['random_words'] <= proposals['impulse'], 'extra random words')
    groups, rem = divmod(n-1530, 20)
    grids = report['grid_families']
    require(grids['exhaustive'] == 1530 and grids['small'] == 9*groups+min(rem, 9),
            'small geometry count')
    for j, kind in enumerate(FAMILIES, 9):
        require(grids[kind] == groups+(j < rem), f'large geometry count for {kind}')
    unsupported = sum(grids[k] for k in UNSUPPORTED)
    require(unsupported == 2*groups+(rem == 19) and refused >= unsupported,
            'unstable fixture count')
    ext = report['extrema']
    require(ext['maximum_s'] <= 1125 and ext['minimum_s'] >= -972,
            'witness exponent bound')
    require(ext['max_force_denominator_exponent'] <= 1074, 'non-binary64 load')
    require(ext['max_error_over_residual_budget'] <= 1, 'energy error check')
    require(ext['largest_Q_bits'] <= 126 and ext['largest_T_bits'] <= 120 and
            ext['largest_F_bits'] <= 120, 'integer capacity')
    require(ext['maximum_k'] <= 55, 'sum shift')
    start = datetime.fromisoformat(report['start_utc'])
    before = (0, 0, 0, 0, 0, 0)
    largest_drift = 0.
    digests = set()
    for i, row in enumerate(events, 1):
        elapsed = row['elapsed_seconds']
        require(len(bytes.fromhex(row['sequence_sha256'])) == 32, 'sequence digest')
        wall = (datetime.fromisoformat(row['last_update_utc'])-start).total_seconds()
        largest_drift = max(largest_drift, abs(elapsed-wall))
        counts = row['cases']
        current = (row['next_index'], elapsed, row['cpu_seconds'], row['boxes'],
                   counts['accepted'], counts['outside_support_class_refused'])
        require(current[0] == sum(current[4:]) and current[2] <= current[1]+.1,
                f'checkpoint {i} cumulative statistics')
        require(all(a <= b for a, b in zip(before, current, strict=True)),
                f'checkpoint {i} decreased')
        if current[0] > before[0]:
            require(row['sequence_sha256'] not in digests, f'checkpoint {i} unchanged digest')
        digests.add(row['sequence_sha256'])
        if i < len(events) or report['status'] == 'running':
            require(row['status'] == 'running' and elapsed >= i*60,
                    f'checkpoint {i} timing')
        before = current
    expected = {k: report[k] for k in events[-1] if k != 'boxes'}
    require(events[-1] == dict(expected, boxes=boxes), 'last checkpoint does not match summary')
    return {'status': report['status'], 'checkpoints': len(events), 'cpu': report['affinity'][0],
            'max_clock_discrepancy_seconds': round(largest_drift, 3),
            'duration_seconds': round(report['elapsed_seconds'], 3),
            'cpu_seconds': round(report['cpu_seconds'], 3),
            'grids': n, 'accepted': accepted, 'outside_support_class': refused,
            'boxes': boxes, 'upper_status': hi, 'digest': report['sequence_sha256']}


def main():
    p = ArgumentParser(description=__doc__)
    p.add_argument('summary', nargs='?', type=Path, default=Path('audit/brick_run.json'))
    p.add_argument('--running', action='store_true')
    args = p.parse_args()
    log = args.summary.with_suffix('.events.jsonl')
    require(not args.summary.with_suffix('.failure.npz').exists(), 'failure recording present')
    report = json.loads(args.summary.read_text())
    rows = [json.loads(line) for line in log.read_text().splitlines()]
    print(json.dumps(compare(report, rows, args.running), indent=2))


if __name__ == '__main__':
    main()
