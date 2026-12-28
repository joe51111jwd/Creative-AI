"""Resolve pairs using only current score intervals, then score against the archive.

Run as a module at the repository root. All judge code is compiled privately.
Input arrays are read without opening the supplied limit array. The online
predictions run before the references or the archived timings are decoded.
"""
from __future__ import annotations

from argparse import ArgumentParser
from collections import Counter, defaultdict
from contextlib import contextmanager
from hashlib import sha256
from pathlib import Path
from statistics import median
from tempfile import TemporaryDirectory
from time import process_time_ns
import gzip
import importlib
import json
import math
import os
import sys

import numpy as np

from .brick_exam import CASES, ROOTS, Score, box, check, digest, reference, score_sets
from .brick_online import Stream

MANIFEST = Path('bricks/solver/SOURCES.sha256')
MANIFEST_HASH = 'a85a3f55905f7d7fcf93075756b9dbb981df36694a59222c08b6ddb2f94dd9f2'


@contextmanager
def compiled():
    """Build in a private directory from the frozen source hashes."""
    check(digest(MANIFEST)==MANIFEST_HASH,'changed solver manifest')
    cache = Path('audit/__pycache__').resolve()
    cache.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=cache,prefix='q1_retest_') as tmp:
        pkg = Path(tmp)/'score_checker'
        pkg.mkdir()
        for line in MANIFEST.read_text().splitlines():
            expected,path = line.split()
            src = Path(path)
            data = src.read_bytes()
            check(sha256(data).hexdigest()==expected,'changed '+path)
            (pkg/src.name).write_bytes(data)
        saved = os.environ.get('TMPDIR')
        os.environ['TMPDIR'] = tmp
        sys.path.insert(0,tmp)
        try:
            solver = importlib.import_module('score_checker.judge')
            lib = importlib.import_module('score_checker.native').library()
            info = {'manifest_sha256':MANIFEST_HASH,'certificate_so':digest(Path(lib._name)),
                    'proposal_so':digest(Path(solver._proposals()._name))}
            cells = np.ones((2,2,2),dtype=bool)
            held = np.zeros((3,3,3),dtype=bool)
            held[0]=True
            force = np.zeros((3,3,3,3))
            force[-1,-1,-1,1]=1.
            check(solver.judge(cells,held,force,math.inf,{})[2]=='wins','warmup failure')
            yield solver.judge,info
        finally:
            sys.path.remove(tmp)
            for key in tuple(sys.modules):
                if key=='score_checker' or key.startswith('score_checker.'):
                    del sys.modules[key]
            if saved is None:
                os.environ.pop('TMPDIR',None)
            else:
                os.environ['TMPDIR']=saved


def wishes(name):
    for file in sorted((ROOTS[name]/'inputs').glob('*.npz')):
        with np.load(file,allow_pickle=False) as z:
            arrays = (z['cubes'],z['held'],z['force'])
        if name=='h12':
            block = int(file.stem.split('-')[1])
            for i,items in enumerate(zip(*arrays,strict=True)):
                yield f'h12-{100*block+i:05d}',*items
        else:
            yield file.stem,*arrays


def data(row):
    b = row.score
    lo,hi = float(b.lo/row.volume),float(b.hi/row.volume)
    check(box(row.volume,lo,hi)==b,'failed exact endpoint export')
    return row.volume,lo,hi


def predict(name,judge,initial=None):
    proof = {}
    times = defaultdict(Counter)
    for s,designs,held,force in wishes(name):
        group = s.split('-')[0]
        records = []
        timing = times[group]
        def timed(cells,support,f,limit,memory):
            if not i:
                kind = 'initial'
            elif parent_calls[0] == 0 and prior is None:
                kind = 'first_child'
            else:
                kind = 'retry_child' if cells is cubes else 'retry_parent'
            prior_time = process_time_ns()
            result = judge(cells,support,f,limit,memory)
            timing[kind] += process_time_ns()-prior_time
            parent_calls[0]+=1
            return result
        start = process_time_ns()
        driver = Stream(timed)
        for i,cubes in enumerate(designs):
            prior = None if initial is None else initial[s][i]
            parent_calls = [0]
            parent,child,verdict,counts = driver.step(i,cubes,held,force,archived=prior)
            check(parent_calls[0]==sum(counts)+(prior is None),'incorrect call count')
            update = data(parent)[1:] if counts[0] else None
            records.append((*data(child),parent.key if parent else -1,verdict,*counts,update))
            # Release arrays and trial caches before stopping the timer.
            del parent,child
        del driver
        timing['all']+=process_time_ns()-start
        proof[s] = records
    return proof,times


def reconcile(proof,refs):
    check(proof.keys()==refs.keys(),'wrong series list')
    result = defaultdict(Counter)
    depth = defaultdict(Counter)
    for s,rows in proof.items():
        g = s.split('-')[0]
        count = result[g]
        count['series']+=1
        score = None
        best = -1
        seen = []
        for i,(item,ref) in enumerate(zip(rows,refs[s],strict=True)):
            v,lo,hi,parent,out,n,m,update = item
            check(v==int(ref['volume']) and parent==best==int(ref['parent']),'parent mismatch')
            b = box(v,lo,hi)
            check(all(lo<=float(ref[k])<=hi for k in ('C','C_pcg')),'reference miss')
            check(out==('wins' if ref['wins']=='True' else 'loses'),'incorrect decision')
            if i:
                check((update is not None)==bool(n),'missing parent update')
                if update is not None:
                    old = refs[s][parent]
                    revised = box(int(old['volume']),*update)
                    check(seen[parent].tighten(revised)==revised,'non-monotonic parent')
                    check(all(update[0]<=float(old[k])<=update[1] for k in ('C','C_pcg')),
                          'refined parent reference miss')
                    seen[parent]=revised
                    score = Score(min(z.lo for z in seen),min(z.hi for z in seen))
                # Compare against the independent envelope of every previous
                # interval, using exact products of volume and binary64 values.
                check(b.against(score)==out,'overlap or wrong comparison')
                count[out]+=1
                count['children']+=1
                count['refined_comparisons']+=int(n+m>0)
                count['parent_calls']+=n
                count['child_calls']+=m
                depth[g][n+m]+=1
                score = Score(min(b.lo,score.lo),min(b.hi,score.hi))
            else:
                check(n==m==0 and out=='wins','invalid initialization')
                score = b
            seen.append(b)
            if out=='wins':
                best=i
        check(all(i==best or seen[best].hi<b.lo for i,b in enumerate(seen)),
              'final optimum not strictly isolated')
        count['strict_final_best']+=1
    return {g:{**stats,'refinements_per_child':dict(sorted(depth[g].items()))}
            for g,stats in result.items()}


def serialize(proof):
    return json.dumps(proof,separators=(',',':'),sort_keys=True).encode()+b'\n'


def run(judge,mode,name,archive,repeats):
    check(repeats>0,'positive repeats required')
    times = defaultdict(list)
    digest0 = None
    for k in range(repeats):
        proof,current = predict(name,judge,archive)
        for g,t in current.items():
            times[g].append(t)
        encoded = serialize(proof)
        if k:
            check(digest0==sha256(encoded).hexdigest(),'changed repeated intervals')
        else:
            digest0 = sha256(encoded).hexdigest()
        print(mode,name,k+1,'CPU seconds',round(sum(c['all'] for c in current.values())/1e9,3),
              file=sys.stderr,flush=True)
    return proof,times,digest0


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--repeats',type=int,default=3)
    parser.add_argument('--suite',choices=tuple(CASES))
    parser.add_argument('--write',type=Path,help='optional new gzip file with final intervals')
    args = parser.parse_args()
    check(args.repeats>0,'positive repeats required')
    os.sched_setaffinity(0,{max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    names = [args.suite] if args.suite else list(CASES)
    runs = {}
    with compiled() as (judge,info):
        for name in names:
            runs['online',name] = run(judge,'online',name,None,args.repeats)
        for name in names:
            _,records = score_sets(name)
            for mode,initial in records.items():
                runs[mode,name] = run(judge,mode,name,initial,1)
    out = dict(solver=info,cpu=max(os.sched_getaffinity(0)),niceness=os.nice(0),
               online_repeats=args.repeats,runs={})
    for (mode,name),(proof,times,sha) in runs.items():
        refs = reference(ROOTS[name])
        stats = reconcile(proof,refs)
        for g,row in stats.items():
            for stage in ('initial','first_child','retry_parent','retry_child','all'):
                values = [t[stage]/(10**6*row['children']) for t in times[g]]
                row[stage+'_ms_per_child']=values
            row['median_ms']=median(row['all_ms_per_child'])
        out['runs'][mode+'_'+name]={'sha256':sha,'results':stats}
    if args.write:
        with args.write.open('xb') as f:
            with gzip.GzipFile(filename='',mode='wb',fileobj=f,mtime=0) as z:
                for (mode,name),(proof,_,_) in runs.items():
                    z.write(serialize([mode,name,proof]))
        out['archive_sha256']=digest(args.write)
    print(json.dumps(out,indent=2))


if __name__=='__main__':
    main()
