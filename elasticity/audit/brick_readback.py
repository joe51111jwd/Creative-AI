"""Independently verify archived score comparisons without solver or NumPy.

Checks the exact algebra applied to the archived binary64 boxes. The finite
element certificate producing a box remains a separate precondition.
"""
from __future__ import annotations

from collections import Counter
from fractions import Fraction as F
from hashlib import sha256
from pathlib import Path
from statistics import median
import gzip
import json

from .brick_exam import CASES, ROOTS, check, digest, reference, score_sets

ROOT = Path(__file__).parent
SUMMARY = ROOT/'brick_refine.json'
ARCHIVE = ROOT/'brick_refined.jsonl.gz'


def bracket(lo,hi,v):
    def score(value):
        a,b = value.as_integer_ratio()
        return F(v*a,b)
    check(0<lo<=hi and type(v) is int and v>0,'bad published bound')
    return score(lo),score(hi)


def verify(proof,original,refs,stored):
    check(proof.keys()==refs.keys(),'missing series')
    stats = Counter()
    stages = {g:Counter() for g in stored}
    minimum = None
    for s,seq in proof.items():
        group = s.split('-')[0]
        part = stages[group]
        part['series']+=1
        winner = -1
        lower,upper = [],[]
        for j,(record,r) in enumerate(zip(seq,refs[s],strict=True)):
            v,lo,hi,p,label,n,m,replacement = record
            check(int(r['volume'])==v and int(r['index'])==j,'design mismatch')
            check(winner==p==int(r['parent']),'unexpected parent')
            check(all(lo<=float(r[k])<=hi for k in ('C','C_pcg')),'numerical child miss')
            check(type(n) is type(m) is int and min(n,m)>=0 and n+m<=12,'retry cap')
            x,y = bracket(lo,hi,v)
            if original is not None:
                b = original[s][j]
                check(b.lo<=x<=y<=b.hi,'archived child enlarged')
                check(m or (x,y)==tuple(b),'unrecorded child change')
                if j:
                    previous = original[s][:j]
                    overlap = b.hi>=min(a.lo for a in previous) and b.lo<min(a.hi for a in previous)
                    stats['original_overlap']+=overlap
                    stats['earlier_tightening_sufficient']+=int(overlap and not n+m)
                    check(overlap or not n+m,'unnecessary retry')
            if j==0:
                check(p==-1 and label=='wins' and n+m==0 and replacement is None,'seed')
                check(20*y<=21*x,'seed too wide')
                stats['series']+=1
            else:
                if n:
                    check(len(replacement)==2,'missing refined parent')
                    old = refs[s][p]
                    a,b = bracket(*replacement,int(old['volume']))
                    check(lower[p]<=a<=b<=upper[p],'enlarged incumbent')
                    check(all(replacement[0]<=float(old[k])<=replacement[1]
                              for k in ('C','C_pcg')),'numerical parent miss')
                    lower[p],upper[p]=a,b
                else:
                    check(replacement is None,'unrecorded parent change')
                prior_lo,prior_hi = min(lower),min(upper)
                if y<prior_lo:
                    gap = (prior_lo-y)/prior_lo
                    check(label=='wins','incorrect win')
                elif x>=prior_hi:
                    gap = (x-prior_hi)/prior_hi
                    check(label=='loses','incorrect loss')
                else:
                    raise ValueError(f'unresolved score {s} step {j}')
                point = (gap,s,j)
                minimum = point if minimum is None else min(minimum,point)
                for bucket in (stats,part):
                    bucket[label]+=1
                    bucket['children']+=1
                    bucket['refined_comparisons']+=int(bool(n+m))
                    bucket['parent_calls']+=n
                    bucket['child_calls']+=m
                stats['maximum_retries']=max(stats['maximum_retries'],n+m)
                stats['weak_only_losses']+=int(gap==0)
            check((label=='wins')==(r['wins']=='True'),'reference outcome disagreement')
            if label=='wins':
                winner=j
            lower.append(x)
            upper.append(y)
        check(all(i==winner or upper[winner]<x for i,x in enumerate(lower)),'unisolated winner')
        stages[group]['strict_final_best']+=1
    for g,v in stages.items():
        target = stored[g]
        for k,num in v.items():
            check(target[k]==num,'wrong count')
        totals = target['all_ms_per_child']
        check(median(totals)==target['median_ms'],'median arithmetic')
        parts = [target[k+'_ms_per_child'] for k in ('initial','first_child','retry_parent','retry_child')]
        for total,*sub in zip(totals,*parts,strict=True):
            check(sum(sub)<=total,'inconsistent CPU accounting')
            check((not sub[0] and not sub[1]) if original else min(sub[:2])>0,'uncounted initial call')
    if original:
        check(stats['original_overlap']==stats['refined_comparisons']+
              stats['earlier_tightening_sufficient'],'lost unresolved cases')
    stats['judge_calls']=(0 if original else stats['series']+stats['children'])+stats['parent_calls']+stats['child_calls']
    return {**stats,'smallest_relative_separation':str(minimum[0]),
            'approximate_separation':float(minimum[0]),'closest_decision':minimum[1:]}


def main():
    info = json.loads(SUMMARY.read_text())
    check(info['archive_sha256']==digest(ARCHIVE),'archive changed')
    check(info['solver']['manifest_sha256']==digest(Path('bricks/solver/SOURCES.sha256')),
          'source manifest changed')
    outcomes = {}
    with gzip.open(ARCHIVE,'rt') as f:
        for line in f:
            mode,name,proof = json.loads(line)
            key = mode+'_'+name
            check(key not in outcomes,'duplicate stream')
            meta = info['runs'][key]
            data = json.dumps(proof,separators=(',',':'),sort_keys=True)+'\n'
            check(sha256(data.encode()).hexdigest()==meta['sha256'],'altered stream')
            initial = None if mode=='online' else score_sets(name)[1][mode]
            outcomes[key]=verify(proof,initial,reference(ROOTS[name]),meta['results'])
    expected = {mode+'_'+name for name in CASES for mode in ('online','judge','baseline')
                if name!='h12' or mode!='baseline'}
    check(outcomes.keys()==expected,'unexpected stream list')
    print(json.dumps(outcomes,indent=2))


if __name__=='__main__':
    main()
