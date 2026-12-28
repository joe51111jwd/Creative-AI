"""One-core adversarial test of the frozen unit-brick certificate.

Use --cases N for a deterministic prefix and --start I to replay from I.
A duration run begins after compilation and the exact preflight checks.
"""
from __future__ import annotations

import os
import sys

for variable in ('OPENBLAS_NUM_THREADS', 'OMP_NUM_THREADS', 'MKL_NUM_THREADS',
                 'NUMEXPR_NUM_THREADS', 'VECLIB_MAXIMUM_THREADS'):
    os.environ[variable] = '1'
sys.dont_write_bytecode = True

from argparse import ArgumentParser
from collections import Counter
from contextlib import contextmanager
from datetime import datetime, timezone
from fractions import Fraction as F
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
import importlib
import json
import math
import platform
import struct
import time
import traceback

import flint
import numpy as np
from threadpoolctl import threadpool_limits

from .brick_cases import (geometry, layout, make_problem, malformed_cases, proposals,
                          random_source)
from .brick_oracle import (A, MAX, Grid, anchored, check, integer_field, local_lemma,
                           power2)

FREEZE = Path('bricks/solver/CERTIFICATE.sha256')
MANIFEST_SHA256 = '12022300bfe8d4a8b55a2c7e78ec1a33b770134a42947053874110b188072ba2'
SOURCES = ('brick_search.py', 'brick_cases.py', 'brick_oracle.py')


def check_freeze():
    data = FREEZE.read_bytes()
    check(sha256(data).hexdigest() == MANIFEST_SHA256, 'changed certificate manifest')
    sources = {}
    for line in data.decode().splitlines():
        digest, filename = line.split()
        path = Path(filename)
        buf = path.read_bytes()
        check(sha256(buf).hexdigest() == digest, f'changed frozen file {filename}')
        sources[path.name] = buf
    check(len(sources) == 7, 'incomplete freeze')
    return sources


def search_hash():
    return sha256(b''.join((Path('audit')/name).read_bytes() for name in SOURCES)).hexdigest()


@contextmanager
def frozen():
    """Load exactly the frozen Python and C++ files from a private build."""
    sources = check_freeze()
    cache = Path('audit/__pycache__').resolve()
    cache.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=cache, prefix='brick_') as tmp:
        folder = Path(tmp)/'frozen_q1'
        folder.mkdir()
        (folder/'__init__.py').write_text('')
        for name, data in sources.items():
            (folder/name).write_bytes(data)
        sys.path.insert(0, tmp)
        os.environ['TMPDIR'] = tmp
        try:
            mod = importlib.import_module('frozen_q1.certificate')
            element = importlib.import_module('frozen_q1.element')
            check(np.array_equal(element.A, A), 'independent integrated matrix differs')
            lib = mod.library()
            yield mod.Certificate, sha256(Path(lib._name).read_bytes()).hexdigest()
        finally:
            sys.path.remove(tmp)
            os.environ.pop('TMPDIR', None)
            for name in list(sys.modules):
                if name == 'frozen_q1' or name.startswith('frozen_q1.'):
                    del sys.modules[name]


def true_outward(lo, hi, exact_lo, exact_hi):
    check(0 <= lo <= hi and math.isfinite(lo), 'invalid display interval')
    check(F(lo) <= exact_lo, 'inward lower rounding')
    if lo != MAX:
        check(F(math.nextafter(lo, math.inf)) > exact_lo, 'overly low display')
    if math.isinf(hi):
        check(exact_hi > F(MAX), 'spurious infinite upper endpoint')
    else:
        check(F(hi) >= exact_hi, 'inward upper rounding')
        if hi:
            check(F(math.nextafter(hi, 0.)) < exact_hi, 'overly high display')


def dot64(a, b):
    return sum(int(x)*int(y) for x, y in zip(a, b, strict=True))


def bucket(n):
    for top in (0, 1, 52, 256, 512, 1024, 1074, 2048, 4096):
        if n <= top:
            return f'up_to_{top}'
    return 'above_4096'


class Record:
    def __init__(self):
        self.cases = Counter()
        self.grids = Counter()
        self.methods = Counter()
        self.loads = Counter()
        self.proposals = Counter()
        self.checks = Counter()
        self.checks['unexpected_refusals'] = 0
        self.force_denominators = Counter()
        self.compliance_denominators = Counter()
        self.upper_status = Counter()
        self.extrema = {'minimum_s': 2048, 'maximum_s': -2048, 'maximum_k': 0,
                        'largest_Q_bits': 0, 'largest_T_bits': 0, 'largest_F_bits': 0,
                        'largest_free_dofs': 0, 'largest_cube_count': 0,
                        'max_force_denominator_exponent': 0, 'max_compliance_denominator_bits': 0,
                        'max_error_over_residual_budget': 0.}
        self.digest = sha256()

    def summary(self):
        return {'cases': self.cases, 'grid_families': self.grids, 'methods': self.methods,
                'loads': self.loads, 'proposals': self.proposals, 'checks': self.checks,
                'force_denominator_exponent': self.force_denominators,
                'compliance_denominator_bits': self.compliance_denominators,
                'upper_status': self.upper_status,
                'extrema': self.extrema, 'sequence_sha256': self.digest.hexdigest()}


class Inspection:
    def __init__(self, g, cert, problem):
        self.grid, self.cert, self.problem = g, cert, problem
        b, self.den = integer_field(problem.force)
        self.entries = [(i, n) for i, n in enumerate(b) if n]
        maximum = max(map(abs, problem.force), default=0.)
        self.force_scale = 52-math.frexp(maximum)[1] if maximum else None

    def verify(self, v, packed, record):
        lo, hi = self.cert.bounds(packed)
        quick, ceiling = self.cert.bounds(packed, upper=False)
        check(quick == lo and ceiling == math.inf, 'quick lower-bound mismatch')
        q, l, h, t, s, k = self.cert._sums(packed)
        check(q >= 0 and l <= h and t >= 0 and 0 <= k < 64, 'invalid integer certificate')
        if not self.entries:
            check(self.problem.truth == 0 and lo == hi == 0, 'zero-force case')
            record.checks['zero_force_proposals'] += 1
            return lo, hi
        maxv = float(np.max(np.abs(v)))
        expected = self.force_scale
        if maxv:
            expected = min(expected, 54-math.frexp(maxv)[1])
        check(s == expected, 'wrong integer witness shift')
        with np.errstate(under='ignore'):
            x = np.rint(np.ldexp(v, s)*(5./1872)).astype(np.int64)
        ax = self.grid.multiply(x)
        check(q == dot64(x, ax), 'integer trial energy mismatch')
        df = power2(s)/self.den
        work = sum(int(x[i])*n for i, n in self.entries)*df
        check(l <= work <= h, 'force work bracket fails')
        # Check the exact primal gap against the residual budget separately.
        # This test still detects failures hidden by the force rounding allowance.
        scale = power2(-2*s)
        error = self.problem.truth/scale - F(1872, 5)*(2*work-q)
        budget = F(78, 5)*(t << (2*k))
        check(0 <= error <= budget, 'exact energy error outside residual budget')
        a = max(0, l, -h)
        left = F(1872*a*a, 5*q)*scale if q else F(0)
        right = (F(1872, 5)*(2*h-q)+budget)*scale
        check(left <= self.problem.truth <= right, 'exact endpoints fail containment')
        true_outward(lo, hi, left, right)
        stats = record.extrema
        stats['minimum_s'] = min(stats['minimum_s'], s)
        stats['maximum_s'] = max(stats['maximum_s'], s)
        stats['maximum_k'] = max(stats['maximum_k'], k)
        stats['largest_Q_bits'] = max(stats['largest_Q_bits'], q.bit_length())
        stats['largest_F_bits'] = max(stats['largest_F_bits'], l.bit_length(), h.bit_length())
        stats['largest_T_bits'] = max(stats['largest_T_bits'], t.bit_length())
        if budget:
            stats['max_error_over_residual_budget'] = max(
                stats['max_error_over_residual_budget'], float(error/budget))
        record.checks['zero_budget'] += int(not budget)
        record.checks['zero_trial_energy'] += int(not q)
        record.checks['nontrivial_work_rounding'] += int(l != h)
        return lo, hi


def run_case(cls, seed, i, record, debug):
    rng = random_source(seed, i)
    family, cubes, held = geometry(rng, i)
    record.grids[family] += 1
    debug.update(family=family, cubes=cubes, held=held)
    c, h = layout(cubes, i), layout(held, i+1)
    record.digest.update(struct.pack('<QIII', i, *cubes.shape))
    record.digest.update(c.tobytes()+h.tobytes())
    if not anchored(cubes, held):
        try:
            cls(c, h, np.zeros((*h.shape, 3)))
        except ValueError:
            record.cases['outside_support_class_refused'] += 1
            return
        raise AssertionError('unanchored face component accepted')
    grid = Grid(cubes, held)
    name, problem = make_problem(grid, family, i, rng)
    force = layout(grid.unpack(problem.force), i+2)
    debug.update(force=force, method=problem.method, load=name,
                 truth=str(problem.truth))
    cert = cls(c, h, force)
    check(np.array_equal(cert.free, grid.free), 'wrong free node set or order')
    inspection = Inspection(grid, cert, problem)
    stats = record.extrema
    force_exp = inspection.den.bit_length()-1
    true_bits = problem.truth.denominator.bit_length()
    record.force_denominators[bucket(force_exp)] += 1
    record.compliance_denominators[bucket(true_bits)] += 1
    stats['max_force_denominator_exponent'] = max(stats['max_force_denominator_exponent'],
                                                   force_exp)
    stats['max_compliance_denominator_bits'] = max(stats['max_compliance_denominator_bits'],
                                                   true_bits)
    stats['largest_free_dofs'] = max(stats['largest_free_dofs'], grid.n)
    stats['largest_cube_count'] = max(stats['largest_cube_count'], int(np.sum(cubes)))
    record.digest.update(problem.force.tobytes())
    for j, (title, v) in enumerate(proposals(problem, rng)):
        # Each family covers packed, N by 3, and full-grid API layouts.
        form = (i+j) % 3
        shape = v if form == 0 else v.reshape(-1, 3) if form == 1 else grid.unpack(v, 1.)
        packed = layout(shape, i+j)
        debug.update(trial=v, proposal=title)
        lo, hi = inspection.verify(v, packed, record)
        true = problem.truth
        check(F(lo) <= true and (hi == math.inf or true <= F(hi)), 'binary64 containment miss')
        record.proposals[title] += 1
        if math.isinf(hi):
            kind = 'truth_too_large' if true > MAX else 'bound_too_large'
        else:
            kind = 'finite'
        record.upper_status[kind] += 1
        record.checks['binary64_upper_infinite'] += int(math.isinf(hi))
        record.checks['binary64_exact'] += int(lo == hi)
        record.checks['completed_boxes'] += 1
        record.digest.update(struct.pack('<dd', lo, hi))
    record.cases['accepted'] += 1
    record.methods[problem.method] += 1
    record.loads[name] += 1


def timestamp():
    return datetime.now(timezone.utc).isoformat(timespec='seconds')


def write_report(path, data):
    text = json.dumps(data, indent=2, sort_keys=True, allow_nan=False)+'\n'
    if path:
        tmp = path.with_suffix('.tmp')
        tmp.write_text(text)
        tmp.replace(path)
    else:
        print(text, end='')


def search(cls, library_hash, args):
    preflight = local_lemma()
    preflight['malformed_inputs_refused'] = malformed_cases(cls)
    source_hash = search_hash()
    info = {'seed': args.seed, 'first_index': args.start, 'requested_cases': args.cases,
            'requested_seconds': args.seconds, 'certificate_manifest_sha256': MANIFEST_SHA256,
            'search_sources_sha256': source_hash, 'native_library_sha256': library_hash,
            'python': platform.python_version(), 'numpy': np.__version__, 'flint': flint.__version__,
            'affinity': sorted(os.sched_getaffinity(0)), 'niceness': os.nice(0),
            'start_utc': timestamp(), 'preflight': preflight}
    initial = time.monotonic()
    start_cpu = time.process_time()
    next_log = initial + 60
    index = args.start
    record = Record()

    def summary(status):
        return {**info, **record.summary(), 'status': status, 'last_update_utc': timestamp(),
                'next_index': index, 'completed_cases': index-args.start,
                'elapsed_seconds': time.monotonic()-initial,
                'cpu_seconds': time.process_time()-start_cpu}

    def checkpoint(status):
        check_freeze()
        check(search_hash() == source_hash, 'test source changed during the run')
        state = summary(status)
        if args.output:
            write_report(args.output, state)
            with args.output.with_suffix('.events.jsonl').open('a') as log:
                compact = {key: state[key] for key in ('status', 'last_update_utc', 'next_index',
                                                        'elapsed_seconds', 'cpu_seconds', 'cases',
                                                        'sequence_sha256')}
                compact['boxes'] = state['checks']['completed_boxes']
                log.write(json.dumps(compact, separators=(',', ':'))+'\n')
        print(status, state['last_update_utc'], state['completed_cases'], 'cases',
              state['checks']['completed_boxes'], 'boxes', flush=True, file=sys.stderr)

    while ((args.cases is None or index-args.start < args.cases) and
           (args.seconds is None or time.monotonic()-initial < args.seconds)):
        detail = {}
        try:
            run_case(cls, args.seed, index, record, detail)
        except Exception as exc:
            if isinstance(exc, (ArithmeticError, ValueError)):
                record.checks['unexpected_refusals'] += 1
            if args.output:
                np.savez_compressed(args.output.with_suffix('.failure.npz'), **detail)
                write_report(args.output, {**summary('failed'), 'failure': traceback.format_exc(),
                                           'replay_index': index})
            raise
        index += 1
        if time.monotonic() >= next_log:
            checkpoint('running')
            next_log += 60
    checkpoint('passed')
    if not args.output:
        write_report(None, summary('passed'))


def main():
    p = ArgumentParser(description=__doc__)
    commands = p.add_mutually_exclusive_group(required=True)
    commands.add_argument('--cases', type=int)
    commands.add_argument('--seconds', type=float)
    p.add_argument('--seed', type=int, default=20261228)
    p.add_argument('--start', type=int, default=0)
    p.add_argument('--cpu', type=int)
    p.add_argument('--output', type=Path)
    args = p.parse_args()
    if args.start < 0 or (args.cases is not None and args.cases <= 0) or (
            args.seconds is not None and (args.seconds <= 0 or not math.isfinite(args.seconds))):
        p.error('positive duration or count and a nonnegative starting index required')
    available = os.sched_getaffinity(0)
    cpu = args.cpu if args.cpu is not None else max(available)
    os.sched_setaffinity(0, {cpu})
    if os.nice(0) < 19:
        os.nice(19-os.nice(0))
    with threadpool_limits(limits=1), frozen() as (cls, library_hash):
        search(cls, library_hash, args)


if __name__ == '__main__':
    main()
