"""Rescore archived brick calls and compare scores without a numerical limit.

The standard-library replay checks source and data digests, stream transitions,
endpoint decisions, median setup-inclusive times and same-pass score intervals.
It never treats an approximate reference value as a certified true compliance.
"""
from __future__ import annotations

from collections import Counter, defaultdict
from fractions import Fraction as F
from hashlib import sha256
from pathlib import Path
from statistics import median
from typing import NamedTuple
import csv
import gzip
import json
import math

BRICKS = Path('bricks')
CASES = {'fixed':('','timings'), 'fresh':('fresh.ANq5WoT6','both'), 'h12':('h12','judge')}
ROOTS = {name:BRICKS/'data'/d for name,(d,_) in CASES.items()}


def check(ok,msg):
    if not ok:
        raise ValueError(msg)


def rows(path):
    with (gzip.open if path.suffix=='.gz' else open)(path,'rt',newline='') as f:
        yield from csv.DictReader(f)


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def paths(name):
    root = ROOTS[name]
    stem = root / CASES[name][1]
    raw = stem.with_suffix('.csv.gz' if name=='h12' else '.csv')
    summary = root / (stem.name+'-summary.csv')
    meta = json.loads(stem.with_suffix('.json').read_text())
    for path,key in [(root/'FROZEN.txt','frozen'),(raw,'raw'),(summary,'summary')]:
        check(digest(path)==meta[key+'_sha256'],'changed '+str(path))
    manifest = {}
    for line in (root/'FROZEN.txt').read_text().splitlines():
        sha,s = line.split()
        fp = (BRICKS if s.startswith(('bench/','solver/')) else root)/s
        check(s not in manifest and sha==digest(fp),f'bad file {s}')
        manifest[s]=sha
    for family in ('inputs','truth'):
        check({s for s in manifest if s.startswith(family+'/')}==
              {str(p.relative_to(root)) for p in (root/family).iterdir()},'extra data')
    for s,sha in meta['solver_sha256'].items():
        check(digest(BRICKS/'solver'/s)==sha,'changed solver '+s)
    check(meta['repeats']==3 and meta['clock']=='time.process_time_ns' and
          all(p['num_threads']==1 for p in meta['threadpools']),'unexpected timing conditions')
    return root,raw,summary,len(manifest),meta


class Score(NamedTuple):
    """Closed interval for volume times compliance, with exact dyadic endpoints."""
    lo: F
    hi: F

    def against(self,other):
        if self.hi<other.lo:
            return 'wins'
        if self.lo>=other.hi:
            return 'loses'
        return 'overlap'

    def tighten(self,new):
        out = Score(max(self.lo,new.lo),min(self.hi,new.hi))
        check(out.lo<=out.hi,'disjoint certificates')
        return out


def box(volume,lo,hi):
    check(0<=lo<=hi and math.isfinite(hi),'nonfinite or unordered benchmark endpoints')
    return Score(F(lo)*volume,F(hi)*volume)


def reference(root):
    refs = {}
    settings = json.loads((root/'settings.json').read_text())
    counts = settings['counts']
    for path in sorted((root/'truth').iterdir()):
        for row in rows(path):
            s,i = row['series'],int(row['index'])
            group = s.split('-')[0]
            seq = refs.setdefault(s,[])
            check(i==len(seq) and i<=counts[group][1],'broken sequence')
            if i==0:
                best,parent = math.inf,-1
            v,L,C,C2 = int(row['volume']),float(row['limit']),float(row['C']),float(row['C_pcg'])
            win = row['wins']=='True'
            check(parent==int(row['parent']) and best/v==L,'incorrect incumbent threshold')
            check((C<L)==win==(C2<L) and win==(C*v<best),'inconsistent reference')
            check(C>0 and C2>0 and abs(C/L-1)>=settings['margin'],'forbidden near tie')
            if i:
                expected = int(seq[parent]['volume'])+int(row['added'])-int(row['removed'])
                check(v==expected,'wrong volume change')
            if win:
                parent,best = i,C*v
            seq.append(row)
    check(Counter(k.split('-')[0] for k in refs)==Counter({g:n for g,(n,_) in counts.items()}),
          'missing series')
    check(all(len(r)==counts[s.split('-')[0]][1]+1 for s,r in refs.items()),'missing child')
    return refs


def score_sets(name):
    """Consume the first archived pass, returning only endpoints and volume scores."""
    root,raw,_,_,_ = paths(name)
    out = defaultdict(dict)
    for r in rows(raw):
        if int(r['repeat'])==1:
            series = out[r['method']].setdefault(r['series'],[])
            check(len(series)==int(r['index']),'misordered child')
            series.append(box(int(r['volume']),float(r['lo']),float(r['hi'])))
    return root,out


def interval_stats(scores):
    """Each previous design may be optimal until ruled out by a score interval."""
    stats = Counter()
    for series in scores:
        low,high = series[0]
        for b in series[1:]:
            stats[b.against(Score(low,high))]+=1
            low,high = min(low,b.lo),min(high,b.hi)
        stats['series']+=1
        if sum(b.lo<=high for b in series)==1:
            stats['isolated_last_best']+=1
    return {k:stats[k] for k in ('wins','loses','overlap','series','isolated_last_best')}


def analyze(name):
    root,raw,summary,frozen,meta = paths(name)
    refs = reference(root)
    cost = Counter()
    scores = defaultdict(dict)
    index = Counter()
    expected_methods = ('judge',) if name=='h12' else ('judge','baseline')
    total = 0
    second = 0
    for r in rows(raw):
        total += 1
        s,i = r['series'],int(r['index'])
        method,n = r['method'],int(r['repeat'])
        g = s.split('-')[0]
        key = method,n,s
        check(n in (1,2,3) and method in expected_methods and index[key]==i,'missing repeat')
        index[key]+=1
        ref = refs[s][i]
        for a in ('parent','volume','limit','C','ndof','added','removed','wins'):
            check(r[a]==ref[a],f'inconsistent {s} {i} {a}')
        check(r['error']=='' and r['passed']==r['correct']==r['decisive']=='True','reported failure')
        lo,hi,L = float(r['lo']),float(r['hi']),float(r['limit'])
        check(lo<=float(ref['C'])<=hi,'outside first numerical reference')
        second += int(lo<=float(ref['C_pcg'])<=hi)
        check((r['verdict']=='wins' and hi<L and ref['wins']=='True') or
              (r['verdict']=='loses' and lo>=L and ref['wins']=='False'),'invalid threshold decision')
        bound = box(int(r['volume']),lo,hi)
        if i==0:
            check(bound.lo>0 and 20*bound.hi<=21*bound.lo,'wide initial interval')
        seq = scores[method].setdefault(s,[])
        if n==1:
            seq.append(bound)
        else:
            check(seq[i]==bound,'different endpoint on repeat')
        cpu,teardown = int(r['cpu_ns']),int(r['teardown_ns'])
        check(cpu>0 and 0<=teardown<=cpu and (not teardown or i==len(refs[s])-1),
              'bad accounting')
        cost[method,g,n,bool(i)] += cpu
    check(all(index[k,n,s]==len(seq) for k in expected_methods for n in (1,2,3)
              for s,seq in refs.items()),'coverage gap')
    timings = {}
    seen = set()
    for r in rows(summary):
        method,g = r['method'],r['group']
        check((method,g) not in seen,'duplicate timing')
        seen.add((method,g))
        group = [v for s,v in scores[method].items() if s.startswith(g+'-')]
        kids = sum(len(v)-1 for v in group)
        check(kids==int(r['children']) and len(group)==int(r['parents']),'wrong counts')
        charge = [(cost[method,g,i,True]+cost[method,g,i,False])/(10**6*kids)
                  for i in (1,2,3)]
        child = [cost[method,g,i,True]/(10**6*kids) for i in (1,2,3)]
        check(all(float(r[f'charged_repeat_{i+1}_ms'])==x for i,x in enumerate(charge)),
              'changed repeat mean')
        check(float(r['charged_ms'])==median(charge) and float(r['child_ms'])==median(child),
              'changed median')
        timings.setdefault(g,{})[method] = {'inclusive_ms':median(charge),
                                             'child_ms':median(child),**interval_stats(group)}
    check(len(seen)*2*3==len(cost),'missing timing')
    return dict(frozen_files=frozen,solver_files=len(meta['solver_sha256']),calls=total,
                numerical_reference_1_enclosed=total,numerical_reference_2_enclosed=second,
                repeated_endpoints_identical=True,groups=timings)


if __name__=='__main__':
    print(json.dumps({k:analyze(k) for k in CASES},indent=2))
