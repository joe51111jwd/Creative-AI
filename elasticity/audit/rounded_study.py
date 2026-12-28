"""One-core repeatability, quantization, precision and corrupt-record probes."""
from __future__ import annotations

from collections import Counter
from contextlib import contextmanager
from hashlib import sha256
from statistics import median
from time import process_time_ns
from unittest.mock import patch
import ctypes
import json
import os
import platform
import sys

import flint
import numpy as np
import scipy
from threadpoolctl import threadpool_info, threadpool_limits

from . import rounded as gen
from .oracle import Oracle, require
from .rounded_generate import generate as make_three
from .rounded_outputs import DATA as THREE, check_outputs
from .rounded_verify import DATA as PRIMARY, verify

ARCHIVE = ('252e6234839983ced84b8558676e4c3ec4585ec94e705e3a61cf2f5f5b7506fd',
           '00f03b21e3f59e98ca2857d4c173e4849b9e892bd0be34d47fb7b1ea984b1c41')
WIDTHS = (14,16,20,21,24,32,40,48,52)


def encode(data):
    return (json.dumps(data,separators=(',',':'))+'\n').encode()


def check_archive():
    for path,digest in zip((PRIMARY,THREE),ARCHIVE,strict=True):
        require(sha256(path.read_bytes()).hexdigest()==digest,'source certificate changed')


@contextmanager
def hardware(mode):
    if platform.system() != 'Linux' or platform.machine() != 'x86_64':
        raise RuntimeError('hardware study requires Linux x86-64')
    lib = ctypes.CDLL(None)
    old = lib.fegetround()
    require(old >= 0,'cannot read rounding mode')
    try:
        require(lib.fesetround(mode)==0 and lib.fegetround()==mode,'rounding control failed')
        yield
        require(lib.fegetround()==mode,'rounding mode drift')
    finally:
        require(lib.fesetround(old)==0 and lib.fegetround()==old,'rounding restoration failed')


def convert(mode):
    op = {'floor':np.floor,'ceil':np.ceil,'toward_zero':np.trunc,'nearest_even':np.rint}[mode]
    def integerize(values,scale):
        return [int(v) for v in op(np.asarray(values,dtype=np.float64)*scale)]
    return integerize


def probe(dtype,mode,hardware_mode,bits):
    result = []
    model = Oracle(*gen.SHAPE)
    ids = gen.corners(model)
    with hardware(hardware_mode):
        basis = gen.responses(model,ids,[model.build().f],dtype=dtype)
        fields = gen.predict(model,ids,basis=basis)
        op = gen.integers if mode=='default' else convert(mode)
        with patch.object(gen,'integers',op):
            for width in bits:
                data,info = gen.generate(model,ids,fields,width)
                result.append((data,info))
    records = []
    for info_data,case in result:
        # Acceptance is checked with an integer-only verifier again after
        # restoring the ordinary rounding mode and decoding the serialized file.
        serialized = encode(info_data)
        try:
            verify(json.loads(serialized))
        except ValueError as exc:
            require(str(exc) == 'insufficient separation' and
                    case['outcome'] == 'insufficient separation','unexpected invalid record')
        else:
            require(case['outcome'] == 'certified','unexpected valid record')
        case.update(bytes=len(serialized),digest=sha256(serialized).hexdigest())
        records.append(case)
    return records


def corruptions():
    tests = [
        ('zero_primal_trials',lambda x:x.update(trials=[[0]*180,[0]*180])),
        ('short_trial',lambda x:x['trials'][0].pop()),
        ('short_cube',lambda x:x['cubes'][0].pop()),
        ('missing_cube',lambda x:x['cubes'].pop()),
        ('invalid_denominator',lambda x:x.update(dual_denominator=-1)),
        ('wrong_support',lambda x:x['cubes'][0].__setitem__(0,1)),
        ('alter_one_unit',lambda x:x['cubes'][1].__setitem__(15,x['cubes'][1][15]+1)),
        ('change_choice',lambda x:x['choice'].__setitem__(2,5)),
    ]
    signed = [
        ('primal_perturbation',lambda x:x['fields'][1]['primal'].__setitem__(1,0)),
        ('adjoint_load',lambda x:x['fields'][2]['load'][0].__setitem__(1,59)),
        ('dual_perturbation',lambda x:x['fields'][2]['cubes'][6].__setitem__(7,1)),
        ('moment_perturbation',lambda x:x['certificate'].__setitem__('moment_numerator',1)),
        ('output_perturbation',lambda x:x['certificate']['bounds'][0].__setitem__(1,1)),
        ('wrong_denominator',lambda x:x.update(denominator=x['denominator']+1)),
    ]
    failures = {}
    for path,checker,mutations in ((PRIMARY,verify,tests),(THREE,check_outputs,signed)):
        for name,modify in mutations:
            blob = json.loads(path.read_text())
            modify(blob)
            try:
                checker(blob)
            except ValueError as exc:
                failures[name] = str(exc)
            else:
                raise AssertionError('mutation passed '+name)
    return failures


def generate_one():
    model = Oracle(*gen.SHAPE)
    ids = gen.corners(model)
    fields = gen.predict(model,ids)
    data,record = gen.generate(model,ids,fields,20)
    require(record['outcome']=='certified','unexpected replay failure')
    return data


def measure(factory,path,check,repeats=21):
    payload = path.read_bytes()
    construct, replay, hashes = [],[],set()
    for _ in range(repeats):
        gen.operator.cache_clear()
        gen.element.cache_clear()
        t0 = process_time_ns()
        blob = encode(factory())
        t1 = process_time_ns()
        check(json.loads(payload))
        t2 = process_time_ns()
        construct.append(t1-t0)
        replay.append(t2-t1)
        hashes.add(sha256(blob).hexdigest())
        require(blob == payload,'nondeterministic ordinary replay')
    def show(values):
        return {'min':min(values),'median':median(values),'max':max(values),'raw':values}
    return {'repeats':repeats,'digests':sorted(hashes),
            'generation_with_check_cpu_ns':show(construct),'verifier_cpu_ns':show(replay)}


def study():
    check_archive()
    timings = {'one':measure(generate_one,PRIMARY,verify),
               'three':measure(make_three,THREE,check_outputs)}
    names = ('default','nearest_even','floor','ceil','toward_zero')
    base = {}
    tests = {}
    cases = Counter()
    for dtype in (np.float64,np.float32):
        for method in names:
            rows = probe(dtype,method,0,WIDTHS)
            if dtype == np.float64 and method=='default':
                base = {r['bits']:r for r in rows}
                require(base[20]['digest'] == ARCHIVE[0],'baseline digest changed')
            tests[dtype.__name__+'_'+method] = rows
    for name,mode in (('nearest',0),('down',0x400),('up',0x800),('toward_zero',0xc00)):
        tests['hardware_'+name] = probe(np.float64,'default',mode,WIDTHS)
    compact = {}
    for key,rows in tests.items():
        summary = {}
        for row in rows:
            cases[row['outcome']] += 1
            b = row['bits']
            summary[b] = {'same_as_default':base[b]['digest']==row['digest'],
                          'gap':row.get('gap'),'under_threshold':row['uncovered_at_threshold']}
        compact[key] = summary
    check_archive()
    return {'cpu':sorted(os.sched_getaffinity(0)),'niceness':os.nice(0),
            'versions':{'python':sys.version.split()[0],'numpy':np.__version__,
                        'scipy':scipy.__version__,'flint':flint.__version__},
            'threads':[{'api':x['internal_api'],'version':x['version'],'threads':x['num_threads']}
                       for x in threadpool_info()],
            'timings':timings,'probes':cases,'default':base,'sensitivity':compact,
            'corruptions_refused':corruptions()}


if __name__=='__main__':
    os.sched_setaffinity(0,{max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    with threadpool_limits(limits=1):
        print(json.dumps(study(),indent=2))
