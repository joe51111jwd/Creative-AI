"""Standard-library integer readback of materialized grouped Lean data.

Run this after generating the actual .lean batches, from the repository root.
The checker handles exactly the emitted data grammar. It does not evaluate
Lean terms or trust the supplied outputs for equilibrium or enclosure.
"""
from __future__ import annotations

from argparse import ArgumentParser
from collections import Counter
from fractions import Fraction as F
from hashlib import sha256
from math import gcd
from pathlib import Path
import gzip
import json
import os

REFERENCE={'green':'green','quick':'exact','ledger':'dispersed','interaction':'dispersed',
           'fast':'exact','quartic':'quartic','mapped':'port','portcap':'port'}


def require(ok,message):
    if not ok:
        raise ValueError(message)


def archive(name):
    with gzip.open('results/'+REFERENCE[name]+'.jsonl.gz','rt') as f:
        source=[json.loads(line) for line in f]
    if name=='mapped':
        source=source[:1024]
    elif name=='portcap':
        source=source[1024:]
    values=[]
    for i,r in enumerate(source):
        require(i==r.get('i',r.get('index')),'invalid reference order')
        values.append(tuple(map(F,r['truth'])))
    return values


def numeric_data(line):
    # Only contiguous numeral pairs, triples of pairs and lists of products
    # are accepted in the generated row and probe declarations.
    text=line.split(' := ',1)[1].removesuffix(',')
    for c,d in [('⟨','['),('⟩',']'),('(','['),(')',']')]:
        text=text.replace(c,d)
    return json.loads(text)


def box(line,truth):
    data=numeric_data('row := '+line)
    require(len(data)==4,'wrong endpoint count')
    intervals=[]
    for i,(a,tag,b) in enumerate(data):
        require(tag==[0,1] and a[1]>0 and b[1]>0,'bad reference tag or denominator')
        lo,hi=F(*a),F(*b)
        require(lo<=hi,'inverted box')
        if i==3:
            require(hi>=0 and max(lo,0)**4<=truth[i]<=hi**4,'stress miss')
        else:
            require(lo<=truth[i]<=hi,'linear miss')
        intervals.append((lo,hi))
    return intervals


def sparse(line,n):
    r={}
    for pair in line.split():
        i,v=map(int,pair.split(','))
        require(0<=i<n and i not in r and v,'bad sparse coefficient')
        r[i]=v
    return r


def dot(r,x):
    return sum(v*x[i] for i,v in r.items())


def solve_check(line,x,h,K,stats):
    n=len(x)
    A=[]
    w=0
    for i,e in enumerate(line.split(';')):
        j,f,row=e.split('|')
        r=sparse(row,n)
        require(i==int(j) and r.get(i,0)>0,'equation numbering or principal diagonal')
        load=int(f)
        require(dot(r,x)==load*h,'unbalanced right-hand side')
        w+=load*x[i]
        stats['nonzero_loads']+=int(load!=0)
        stats['nonzero_stiffness_entries']+=len(r)
        A.append(r)
    require(len(A)==n,'not all nodal scalars have equations')
    for i,r in enumerate(A):
        require(all(A[j].get(i)==v for j,v in r.items()),'nonsymmetric stiffness')
    stats['equations']+=n
    return F(w,K*h)


def moment(line,x,h,S,stats):
    total=0
    n=len(x)
    for e in line.split(';'):
        maps=[sparse(r,n) for r in e.split('|')]
        a,b,c,d,g,k=(dot(r,x) for r in maps)
        trace=a+b+c
        frob=a*a+b*b+c*c+2*(d*d+g*g+k*k)
        t=3*frob-trace*trace
        require(t>=0,'negative squared von Mises stress')
        total+=t*t
        stats['elements']+=1
        stats['nonzero_stress_entries']+=sum(map(len,maps))
    return F(total,4*(h*S)**4)+F(1,1000**4)


def one(lines,idx,labels,record,mapped,stats):
    namespace=('Mapped' if mapped else 'Case')+str(idx)
    require(next(lines)=='namespace '+namespace,'unexpected namespace')
    if not mapped:
        require(next(lines)=='open LocalEdit.Witness LocalEdit.Replay','unexpected imports')
        for _ in range(2):
            require(next(lines).startswith('set_option '),'missing options')
    a,data,b=next(lines).split('"')
    require(a=='noncomputable def values : Nat → Int := nodal% ' and not b,'unexpected field')
    x=list(map(int,data.split()))
    lead,eq,join,sig,end=next(lines).split('"')
    require(lead.startswith('noncomputable def model : Field := ⟨values,') and
            lead.endswith(',equations% ') and join==',stresses% ','unexpected model')
    h,ks,ss=map(int,lead.split(',')[1:4])
    require(min(h,ks,ss)>0 and gcd(h,*x)==1,'invalid field scale')
    i,j=map(int,end.removesuffix('⟩').split(',')[1:])
    C=solve_check(eq,x,h,ks,stats)
    M=moment(sig,x,h,ss,stats)
    if mapped:
        forms=numeric_data(next(lines))
        require((i,j)==(0,0) and len(forms)==3 and forms[2]==ks,'unexpected probe scale')
        r=[]
        for form in forms[:2]:
            require(len(form)==len(dict(form)) and
                    all(0<=u<len(x) and v for u,v in form),'invalid signed probe')
            r.append(F(dot(dict(form),x),h*ks))
            stats['probe_terms']+=len(form)
        truth=(C,*r,M)
    else:
        require(0<=i<len(x) and 0<=j<len(x),'invalid point index')
        truth=(C,F(x[i],h),F(x[j],h),M)
    require(truth==record,'different solution from the exact archive')
    stats['negative_signed_readings']+=int(truth[1]<0)+int(truth[2]<0)
    first=box(next(lines).split(' := ',1)[1],truth)
    if mapped:
        require(next(lines)=='theorem fullCheck : Confirmed model probes box := sound (by decide +kernel)'
                and next(lines)=='#print axioms fullCheck','unexpected mapped statement')
    else:
        require(next(lines)=='theorem verified : Certified model bounds :=' and
                next(lines)=='  verify_sound (by decide +kernel)' and
                next(lines)=='noncomputable def others : List Row := [','unexpected inner proof')
        boxes=[box(next(lines),truth) for _ in labels]
        for j,(lo,hi) in enumerate(first):
            require(max(b[j][0] for b in boxes)==lo and min(b[j][1] for b in boxes)==hi,
                    'inner box differs from intersection')
        require(next(lines)==']' and
                next(lines)=='theorem allVerified : ∀ b ∈ others, Certified model b :=' and
                next(lines)=='  many verified (by decide +kernel)' and
                next(lines)=='#print axioms allVerified','unexpected outer proof')
    require(next(lines)=='end '+namespace,'unterminated field')
    stats['fields']+=1
    stats['boxes']+=len(labels)


def read_source(batch,raw,report,references,seen):
    """Check one entire batch against independent digests and output archive."""
    mapped=report['dataset']=='mapped'
    ids=batch['ids']
    require(sha256(raw).hexdigest()==batch['sha256'],'source differs from independent regeneration')
    lines=iter(raw.decode().splitlines())
    if mapped:
        require(next(lines)=='import LocalEdit.Observations','mapped import')
        require(next(lines)=='open LocalEdit.Witness LocalEdit.Replay LocalEdit.Observed',
                'mapped namespace')
        for _ in range(2):
            require(next(lines).startswith('set_option '),'missing options')
    else:
        require(next(lines)=='import LocalEdit.Batch','batch import')
    stats=Counter()
    for i in ids:
        require(i==seen['fields']+stats['fields'],'unexpected field ID')
        one(lines,i,report['labels'],references[i],mapped,stats)
    require(next(lines,None) is None,'extra file content')
    for key in ('boxes','equations','elements'):
        require(batch[key]==stats[key],'wrong count '+key)
    seen.update(stats)
    seen['batches']+=1


def readback(dataset,folder,limit=None):
    report=json.loads(Path('audit/'+dataset+'_batches.json').read_text())
    references=archive(dataset)
    seen=Counter()
    for batch in report['batches'][:limit]:
        ids=batch['ids']
        path=folder/f'{dataset}_{ids[0]}_{ids[-1]}.lean'
        raw=path.read_bytes()
        read_source(batch,raw,report,references,seen)
    if limit is None:
        require(seen['fields']==len(references),'missing fields')
    return seen


def main():
    p=ArgumentParser(description=__doc__)
    p.add_argument('dataset',choices=[*REFERENCE,'all'])
    p.add_argument('--pilot',action='store_true')
    p.add_argument('--work',type=Path,default=Path('.work/groups'))
    args=p.parse_args()
    os.sched_setaffinity(0,{max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    names=tuple(REFERENCE) if args.dataset=='all' else (args.dataset,)
    data={k:readback(k,args.work,1 if args.pilot else None) for k in names}
    print(json.dumps(data,indent=2))


if __name__=='__main__':
    main()
