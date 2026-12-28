"""Reconstruct the supplemental Lean full-field sources independently.

No solver or generator modules from editbounds or scripts are imported.
All element matrices, observation maps and fields come from the audit
assembly. Compare the emitted source hashes and optionally each axiom log.
"""
from __future__ import annotations

from argparse import ArgumentParser
from collections import Counter
from fractions import Fraction as F
from hashlib import sha256
from pathlib import Path
from random import Random
import gzip
import json
import os
import sys

from .group_check import AXIOMS, batch_path, grouped
from .oracle import Oracle, require, support_check
from .streams import load, raw

SETS={'mapped':(24,1024,('port',)), 'portcap':(16,1024,('port',)),
      'quartic':(12,1024,('projected','grouped','gram')),
      'interaction':(12,2048,('step1','step2','step3')), 'fast':(12,2048,('fast',))}
SEED=202612281047


def port_provenance():
    metadata=load('port')
    records={}
    for key,path in {'archive':'results/port.jsonl.gz','runner':'scripts/port_test.py',
                     'checker':'results/snapshot/input-v1/port.py.txt'}.items():
        digest=sha256(Path(path).read_bytes()).hexdigest()
        require(metadata[key+'_sha256']==digest,'port provenance mismatch '+path)
        records[path]=digest
    require(metadata['radius_bits']==160 and metadata['root_bits']==128,'trial precision')
    return records


def read_port():
    meta=load('port')
    require(meta['seed']==SEED and meta['cases_per_family']==1024,'unexpected port metadata')
    archive=Path('results/port.jsonl.gz')
    with gzip.open(archive,'rt') as f:
        rows=[json.loads(s) for s in f]
    require(len(rows)==2048 and all(r['index']==j%1024 for j,r in enumerate(rows)),
            'invalid port row order')
    return rows


def generated_caps():
    rng=Random(SEED+1)
    seen=set()
    for _ in range(4096):
        m=rng.randrange(5)
        active=rng.sample(range(4),m)
        cap=[None]*4
        for j in sorted(active):
            cap[j]=dict(depth=rng.randint(38,174),offset=rng.randint(24,108),shear=rng.randint(50,424))
        design=dict(height=rng.randint(84,410),fins=cap)
        key=json.dumps(design,sort_keys=True)
        if key not in seen:
            seen.add(key)
            yield design
            if len(seen)==1024:
                return
    raise AssertionError('cap stream incomplete')


def cases(group):
    if group=='mapped':
        for r in read_port()[:1024]:
            yield dict(**r,i=r['index'])
    elif group=='portcap':
        for r,d in zip(read_port()[1024:],generated_caps(),strict=True):
            count=sum(v is not None for v in d['fins'])
            require(r['group']=='cap' and (r['trace'],r['local'],r['cells'])==(12,15+3*count,count+2),
                    'wrong beam cap')
            yield dict(**r,i=r['index'],design=d)
    elif group=='quartic':
        yield from raw('quartic.jsonl.gz')
    else:
        primary,secondary=('dispersed','interactions') if group=='interaction' else ('exact','fast-180')
        for r,t in zip(raw(primary+'.jsonl.gz'),raw(secondary+'.jsonl.gz'),strict=True):
            for key,default in [('i',None),('design',None),('holes',[])]:
                require(r.get(key,default)==t.get(key,default),'different systems')
            yield dict(**t,truth=r['truth'])


def interval(record):
    lo,hi=map(lambda s:tuple(map(F,record[s])),('lo','hi'))
    require(len(lo)==len(hi)==4 and all(a<=b for a,b in zip(lo,hi,strict=True)),
            'malformed endpoints')
    return lo,hi


def record_data(name,r,source,stats):
    labels=SETS[name][2]
    if name=='mapped':
        from .mapped_check import mapped_source
        return mapped_source(r,source,interval(r),stats)
    if name=='portcap':
        from .mapped_check import trial
        system=source.build(r['design'])
        x,h=system.solve()
        require(system.outputs(x,h)==tuple(map(F,r['truth'])),'unmatched cap system')
        keep=[3*j+k for j in source.trace for k in range(3)]+list(range(source.n,len(x)))
        rows=[{i:1} for i in system.observations]
        trial(r,system,x,h,keep,rows,stats)
        stats['fin_count_'+str(r['cells']-2)]+=1
    if name=='interaction':
        bounds=list(map(interval,r['boxes']))
    elif name=='quartic':
        bounds=[interval(r[k]) for k in labels]
    else:
        bounds=[interval(r)]
    require(len(bounds)==len(labels),'wrong number of boxes')
    return grouped(source,r,bounds)


def regenerate(name,local,limit=None):
    size,count,labels=SETS[name]
    if name=='mapped':
        from .mapped_check import HEADER
        source=Random(SEED)
        header=HEADER
    else:
        support_check()
        source=Oracle(2,2,2) if name=='portcap' else Oracle(5,3,2)
        header=b'import LocalEdit.Batch\n'
    archive=list(cases(name))
    require(len(archive)==count and [r['i'] for r in archive]==list(range(count)),'wrong stream length')
    stats=Counter()
    batches=[]
    for j in range(0,min(count,limit or count),size):
        batch=archive[j:j+size]
        ids=[r['i'] for r in batch]
        digest=sha256(header)
        eqs=cells=0
        for r in batch:
            data,n,m=record_data(name,r,source,stats)
            digest.update(data)
            eqs+=n
            cells+=m
        if local:
            path=batch_path(local,name,ids)
            if path.exists():
                require(sha256(path.read_bytes()).hexdigest()==digest.hexdigest(),
                        f'different serialized source {path}')
        batches.append(dict(ids=ids,boxes=len(labels)*len(ids),equations=eqs,elements=cells,
                            sha256=digest.hexdigest()))
        if len(batches)%20==0 or j+size>=count:
            print(name,ids[-1]+1,'fields reconstructed',file=sys.stderr,flush=True)
    return dict(dataset=name,labels=list(labels),batches=batches,statistics=stats)


def reconcile(name,data,local):
    count,labels=SETS[name][1:]
    official=load(name+'-fields')
    require(name==official['dataset']==data['dataset'] and
            list(labels)==official['labels']==data['labels'] and
            official['axioms']==AXIOMS,'unexpected metadata')
    ids=[j for b in data['batches'] for j in b['ids']]
    require(ids==list(range(count)) and count==official['fields'],'incomplete manifest')
    for b,t in zip(data['batches'],official['batches'],strict=True):
        require(b=={k:t[k] for k in b},'source SHA, ID or coverage mismatch')
        if local:
            path=batch_path(local,name,b['ids'])
            require(sha256(path.read_bytes()).hexdigest()==b['sha256'],'different current source')
            lines=[]
            for j in b['ids']:
                thm=f'Mapped{j}.fullCheck' if name=='mapped' else f'Case{j}.allVerified'
                lines.append(f"'{thm}' depends on axioms: ["+', '.join(AXIOMS)+']')
            require(path.with_suffix('.log').read_text().splitlines()==lines,'unexpected axiom output')
    totals={k:sum(e[k] for e in data['batches']) for k in ('equations','elements','boxes')}
    require(all(official[k]==v for k,v in totals.items()),'wrong totals')
    if name in ('mapped','portcap'):
        totals['port_sources_sha256']=port_provenance()
    return dict(dataset=name,fields=count,matching_batches=len(data['batches']),
                **totals,**data['statistics'])


def main():
    p=ArgumentParser(description=__doc__)
    p.add_argument('dataset',choices=tuple(SETS))
    p.add_argument('--local',type=Path)
    g=p.add_mutually_exclusive_group()
    g.add_argument('--store',type=Path)
    g.add_argument('--compare',type=Path)
    g.add_argument('--pilot',action='store_true')
    args=p.parse_args()
    os.sched_setaffinity(0,{max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    name=args.dataset
    if args.compare:
        data=json.loads(args.compare.read_text())
    else:
        data=regenerate(name,args.local,1 if args.pilot else None)
    if args.pilot:
        print(json.dumps(data,indent=2))
        return
    if args.store:
        args.store.write_text(json.dumps(data,separators=(',',':'))+'\n')
    if not args.store or Path('results',name+'-fields.json').exists():
        print(json.dumps(reconcile(name,data,args.local),indent=2))


if __name__=='__main__':
    main()
