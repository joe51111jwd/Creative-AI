"""Count distinct inputs and labelled intervals across the P1 field replays.

Standard library only. This counts and reconciles the archived data. The
independent system solves and regenerated Lean inputs live in witness_check
and group_check. Distinct inputs are compared on the fixed beam by occupied
tetrahedra and parameters of the five possible cap cells.
"""
from collections import Counter, defaultdict
from fractions import Fraction as F
from itertools import combinations
import gzip
import json
from pathlib import Path

ROOT = Path('results')


def require(ok):
    if not ok:
        raise AssertionError('inconsistent archive')


def raw(dataset):
    with gzip.open(ROOT/(dataset+'.jsonl.gz'),'rt') as stream:
        for i,line in enumerate(stream):
            r = json.loads(line)
            require(i==r['i'])
            yield r


def signature(row):
    return (tuple(sorted(row.get('holes',()))),json.dumps(row.get('design'),sort_keys=True))


def merged(signature,mesh):
    """The two clamp-face tetrahedra restrict to the same free map."""
    holes,design=signature
    stop=mesh['ny']*mesh['nz']*6
    return (tuple(i-2 if i<stop and i%6==5 else i for i in holes),design)


def bounds(row):
    low = tuple(map(F,row['lo']))
    high = tuple(map(F,row['hi']))
    require(len(low)==len(high)==4 and all(a<=b for a,b in zip(low,high,strict=True)))
    return low,high


def contain(truth,interval):
    lo,hi=interval
    require(all(a<=v<=b for a,v,b in zip(lo[:3],truth[:3],hi[:3],strict=True)))
    require(hi[3]>=0 and max(0,lo[3])**4<=truth[3]<=hi[3]**4)


def main():
    models=defaultdict(set)
    typed=defaultdict(set)
    occs=Counter()
    truth={}
    first_seen={}
    pairs=set()
    n_fast=n_fast_agree=0
    mesh=None
    for name,accelerate in (('exact','quick-180'),('dispersed','ledger-180'),('green',None)):
        meta=json.loads((ROOT/(name+'.json')).read_text())
        if mesh is None:
            mesh=meta['mesh']
        require(meta['mesh']==mesh)
        second=raw(accelerate) if accelerate else None
        fast=raw('fast-180') if name=='exact' else None
        for item in raw(name):
            key=signature(item)
            models[name].add(key)
            first_seen.setdefault(key,dict(dataset=name,row=item['i'],holes=key[0]))
            target=tuple(map(F,item['truth']))
            require(target==truth.setdefault(key,target))
            label='two_anchors' if name=='green' else name
            group={label:bounds(item)}
            if second:
                variant=next(second)
                require(variant['i']==item['i'] and signature(variant)==key)
                group[accelerate]=bounds(variant)
            else:
                require(set(item['variants'])=={'one','four','four_near','projected'})
                group.update((k,bounds(v)) for k,v in item['variants'].items())
            if fast:
                candidate=next(fast)
                require(candidate['i']==item['i'] and signature(candidate)==key)
                box=bounds(candidate)
                contain(target,box)
                n_fast+=1
                n_fast_agree+=box==group['quick-180']
            # The separate full-field replay checked exact and dispersed
            # primaries. The grouped replay includes those same rows again.
            for k,box in group.items():
                contain(target,box)
                occs[k]+=1
                typed[k].add((key,box))
                pairs.add((key,box))
        require(occs[label]==meta['count'])
        require(second is None or next(second,None) is None)
        require(fast is None or next(fast,None) is None)
    pairwise={a+' + '+b:len(models[a]&models[b]) for a,b in combinations(models,2)}
    equivalent=defaultdict(list)
    for k in truth:
        equivalent[merged(k,mesh)].append(k)
    require(all(len({truth[k] for k in keys})==1 for keys in equivalent.values()))
    require(len(equivalent)==len(set(truth.values())))
    ties=[[first_seen[k] for k in keys] for keys in equivalent.values() if len(keys)>1]
    single=occs['exact']+occs['dispersed']
    data=dict(mesh=mesh,distinct_model_inputs={k:len(v) for k,v in models.items()},
              common_inputs=pairwise,union_model_inputs=len(truth),
              distinct_exact_output_tuples=len(set(truth.values())),
              first_occurrences_of_equivalent_clamp_inputs=ties,
              grouped_label_counts=occs,unique_model_boxes_per_label={k:len(v) for k,v in typed.items()},
              original_boxes=single,grouped_boxes=sum(occs.values()),
              repeated_original_boxes=single,distinct_model_box_pairs=len(pairs),
              fast_additional_boxes_checked=n_fast,fast_identical_to_quick=n_fast_agree)
    print(json.dumps(data,indent=2))


if __name__=='__main__':
    main()
