"""Count unique small P1 examples and exact boxes across all diagnostic series.

This reconciles archives only. The independent mechanical assembly, full
rational solves and source hashing are performed in the two group checkers.
"""
from __future__ import annotations

from collections import Counter,defaultdict
from fractions import Fraction as F
from itertools import combinations
import json

from .additional_check import cases,interval
from .field_coverage import signature,merged,raw,contain
from .oracle import require
from .streams import load


def replay_rows():
    for source,extra in [('exact','quick'),('dispersed','ledger')]:
        for primary,other in zip(raw(source),raw(extra+'-180'),strict=True):
            require(primary['i']==other['i'] and signature(primary)==signature(other),
                    'mismatched primary and accelerator rows')
            yield extra,primary,[(source,primary),(extra,other)]
    for r in raw('green'):
        yield 'green',r,[('green/'+k,v) for k,v in r['variants'].items()]+[('green/two_anchors',r)]
    for r in cases('interaction'):
        yield 'interaction',r,[('interaction/'+str(i),v) for i,v in enumerate(r['boxes'],1)]
    for r in cases('fast'):
        yield 'fast',r,[('fast',r)]
    for r in cases('quartic'):
        yield 'quartic',r,[('quartic/'+k,r[k]) for k in ('projected','grouped','gram')]
    for k in ('portcap','mapped'):
        for r in cases(k):
            yield k,r,[('port',r)]


def identity(group,item):
    if group=='mapped':
        # This physical patch load varies at every step before transfer.
        key=('mapped',F(-4097-item['i'],4096))
        return key,key
    dims=(2,2,2) if group=='portcap' else (5,3,2)
    mesh=dict(zip(('nx','ny','nz'),dims,strict=True))
    key=signature(item)
    return (dims,key),(dims,merged(key,mesh))


def main():
    meta=load('diagnostics')['exact_series']
    counts=Counter()
    field_count=Counter()
    unique=defaultdict(set)
    grouped=defaultdict(set)
    truth={}
    reduced={}
    pairs=set()
    by_kind=Counter()
    for group,r,methods in replay_rows():
        field_count[group]+=1
        key,canonical=identity(group,r)
        grouped[group].add(key)
        target=tuple(map(F,r['truth']))
        require(target==truth.setdefault(key,target),'conflicting model references')
        require(target==reduced.setdefault(canonical,target),'clamp equivalence broken')
        if group=='mapped':
            by_kind[r['group']]+=1
        for label,d in methods:
            box=interval(d)
            contain(target,box)
            counts[label]+=1
            unique[label].add((key,box))
            pairs.add((key,box))
    require(counts=={k:y['boxes'] for k,y in meta.items()},'series mismatch')
    common={a+' / '+b:len(grouped[a]&grouped[b]) for a,b in combinations(grouped,2)
            if grouped[a]&grouped[b]}
    duplicate_labels={a+' / '+b:len(unique[a]&unique[b]) for a,b in combinations(unique,2)
                      if unique[a]&unique[b]}
    result=dict(labels=len(counts),field_rows=sum(field_count.values()),
                boxes=sum(counts.values()),distinct_model_inputs=len(truth),
                distinct_after_clamp_equivalence=len(reduced),
                distinct_exact_output_tuples=len(set(reduced.values())),
                distinct_model_box_pairs=len(pairs),group_field_counts=field_count,
                distinct_inputs_per_group={k:len(v) for k,v in grouped.items()},
                shared_model_input_counts=common,repeated_boxes_across_labels=duplicate_labels,
                label_counts=counts,distinct_model_box_pairs_by_label={k:len(v) for k,v in unique.items()},
                mapped_family_counts=by_kind)
    print(json.dumps(result,indent=2))


if __name__=='__main__':
    main()
