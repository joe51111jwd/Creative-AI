"""Check the finite beam ranking, dyadic cover and obstruction to one direction.

No model construction or exact fields from the solver are imported. The inputs
are the emitted Lean numerals and the independently checked family record.
"""
from __future__ import annotations

from collections import Counter
from fractions import Fraction as F
from hashlib import sha256
from itertools import product
from math import floor
from pathlib import Path
import gzip
import json
import os
import re

from .discovery import propose
from .oracle import Oracle, System, require, support_check

SHAPE = (5,3,2)
CELLS = (0,5,12,29)
FIRST,OTHER,NEXT = (3,0,4,2), (5,0,4,2), (4,0,4,2)
BAD = ((3,0,4,1),(3,1,4,2))
SCALE,THRESHOLD = 1<<20,F(6769,10000)


def answers():
    expected = json.loads(Path('audit/family.json').read_text())['independent_output_digest']
    digest, values = sha256(), {}
    with gzip.open('results/family.jsonl.gz','rt') as f:
        for expected_choice,line in zip(product(range(6),repeat=4),f,strict=True):
            row = json.loads(line)
            y = tuple(map(F,row['truth']))
            p = tuple(row['choice'])
            require(p == expected_choice,'wrong choice')
            digest.update((' '.join(map(str,y))+'\n').encode())
            values[p] = y[0]
    require(digest.hexdigest() == expected, 'unverified family record')
    return values


def model(oracle,d):
    return oracle.build(holes=tuple(c*6+k for c,k in zip(CELLS,d,strict=True)))


def check_layout(oracle):
    src = Path('LocalEdit/Beam.lean').read_text()
    region = src.split('def common : Tree :=')[1].split('abbrev Choice')[0]
    blocks = re.findall(r'block (\d+) (\d+) (\d+) (\d+)',region)
    fixed = [int(v) for row in blocks for v in row]
    fixed += list(map(int,re.findall(r'cube (\d+) 6',region)))
    require(sorted(fixed) == sorted(set(range(30))-set(CELLS)), 'wrong nonvariable cubes')
    varying = src.split('def model (d : Choice) : Tree :=')[1].split('def load')[0]
    require(tuple(map(int,re.findall(r'cube (\d+) d\.',varying))) == CELLS,
            'wrong variable cubes')
    text = src.split('def load : Sparse :=')[1].splitlines()[0]
    force = {int(i):int(v) for i,v in re.findall(r'\((\d+),\s*(-?\d+)\)',text)}
    require(force == oracle.build().f == {177:12,178:6,179:-15}, 'load mismatch')
    for c in range(30):
        for v in range(8):
            x,y,z = c//6+v//4,(c//2)%3+(v//2)%2,c%2+v%2
            expected = oracle.node[x,y,z]
            require((expected < 0 and x == 0) or
                    (x > 0 and 3*expected == 36*(x-1)+9*y+3*z),'index mismatch')


def exact_data(src):
    fields = {}
    pattern = r'def (best|third|paired) : FieldData := ⟨nodal% "([^"]+)",\s*(\d+)⟩'
    for name,row,d in re.findall(pattern,src):
        x = list(map(int,row.split()))
        require(name not in fields and len(x)==180 and int(d)>0,'bad exact field')
        fields[name] = x,int(d)
    require(len(fields) == 3,'missing exact field')
    return fields


def trials(src,i):
    row = re.search(r'def x'+str(i)+r' : Nat → Int := nodal% "([^"]+)"',src)[1]
    z = list(map(int,row.split()))
    t = re.search(r'def data'+str(i)+r' : Table := ⟨(.*?)⟩',src,re.DOTALL)[1]
    data = list(map(int,re.findall(r'-?\d+',t)))
    require(len(z) == 180 and len(data) == 25,'wrong profile length')
    return z,data[0],[data[1+6*j:7+6*j] for j in range(4)]


def mixed(ref):
    left,right = map(lambda p: model(ref,p),BAD)
    require(left.f == right.f and left.denominator == right.denominator == 60,'load or scale')
    K = [{i:a.get(i,0)+b.get(i,0) for i in a.keys()|b.keys()}
         for a,b in zip(left.K,right.K,strict=True)]
    return System(K,120,{i:2*v for i,v in left.f.items()},(),[])


def dual_fields(src):
    den = int(re.search(r'def dualDen : ℤ := (\d+)',src)[1])
    fields = []
    for name in ('commonNum','aNum','bNum','cNum','dNum'):
        pattern = r'def '+name+r' : Nat → Int := nodal% "([^"]+)"'
        x = list(map(int,re.search(pattern,src)[1].split()))
        require(len(x) == 180 and den > 0,'bad dual field')
        fields.append(x)
    return den,fields


def dual(oracle,den,blocks,choice,singletons):
    base = oracle.build()
    load = [base.f.get(i,0) for i in range(oracle.n)]
    common = blocks[0]
    expected = [v*den*SCALE for v in load]
    work = 0
    total = [0]*oracle.n
    lo = 2*den*sum(a*b for a,b in zip(load,common,strict=True))
    radius = 0
    lifted = 0
    for c in range(30):
        drop,proposal = None,None
        field = common
        if c in CELLS:
            j = CELLS.index(c)
            drop = choice[j]
            field = blocks[j+1]
            proposal = [floor(x*SCALE+F(1,2)) for x in singletons[c,drop]]
        gap = [0]*oracle.n
        for k,t in enumerate(oracle.beam[6*c:6*c+6]):
            for i,j,w in t.stiffness:
                if k == drop:
                    expected[i] += 10*w*proposal[j]*den
                    gap[i] -= 10*w*(SCALE*common[j]-proposal[j]*den)
                    continue
                total[i] += 10*w*field[j]
                work += 10*w*field[i]*field[j]
                lo -= 10*w*common[i]*common[j]
                gap[i] += 10*w*(field[j]-common[j])*SCALE
                radius += 10*w*(field[i]-common[i])*(field[j]-common[j])
            lifted += int(k != drop)
        require(not any(gap),'per-cube residual balance failed')
    require(all(sum(w*common[j] for j,w in row.items())*SCALE == expected[i]
                for i,row in enumerate(base.K)),'modified intact load')
    require(total == [v*den for v in load],'broken field is not equilibrated')
    require(work == lo+radius and radius >= 0,'complementary energy identity')
    return F(lo,60*den*den),F(work,60*den*den),lifted


def check_energy(ref,z,offset,costs):
    energy = []
    for t in ref.beam:
        require(t.kden == 6,'wrong scale in a unit-cell stiffness')
        energy.append(10*sum(w*z[i]*z[j] for i,j,w in t.stiffness))
    fixed = sum(v for j,v in enumerate(energy) if j//6 not in CELLS)
    load = ref.build().f
    require(2*SCALE*sum(v*z[i] for i,v in load.items())-fixed == offset,'bad offset')
    for c,row in zip(CELLS,costs,strict=True):
        group = energy[6*c:6*c+6]
        require([sum(group)-v for v in group] == row,'incorrect retained cube scores')


def score_by_matrix(sys,z):
    require(sys.denominator==60,'unexpected physical scale')
    rhs = sum(v*z[i] for i,v in sys.f.items())
    form = sum(z[i]*sum(v*z[j] for j,v in row.items()) for i,row in enumerate(sys.K))
    return 2*SCALE*rhs-form


def main():
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    support_check()
    oracle = Oracle(*SHAPE)
    check_layout(oracle)
    truth = answers()
    info = json.loads(Path('results/rank.json').read_text())
    src = Path('LocalEdit/RankData.lean').read_text()
    data = exact_data(src)
    for d,key in ((FIRST,'best'),(OTHER,'best'),(NEXT,'third')):
        sys = model(oracle,d)
        require(sys.solve() == data[key] and sys.outputs(*data[key])[0] == truth[d],
                'wrong exact field')
    require(F(676709040779505,10**15) < truth[FIRST] < F(676709040779507,10**15),
            'best endpoints')
    require(F(676783469665113,10**15) < truth[NEXT] < F(676783469665115,10**15),
            'third endpoints')
    gap = truth[NEXT]-truth[FIRST]
    require(gap > F(7,100000) and truth[NEXT] < THRESHOLD, 'insufficient gap')
    mean = mixed(oracle)
    require(mean.solve() == data['paired'],'wrong mixed witness')
    cap = mean.outputs(*data['paired'])[0]
    require(cap < F(676,1000) < truth[FIRST],'obstruction failed')
    require(F(info['best_value']) == truth[FIRST] == truth[OTHER] and
            F(info['next_value']) == truth[NEXT] and F(info['gap']) == gap and
            F(info['mean_upper']) == cap,'published rational mismatch')

    proposed,_,direct,singletons = propose(oracle)
    short_info = json.loads(Path('results/short.json').read_text())
    short = Path('LocalEdit/ShortData.lean').read_text()
    require([proposed['singleton_orders'][c] for c in CELLS] == short_info['singleton_order'],
            'different individual order')
    require(proposed['uncovered_by_quarter_step'] == short_info['uncovered_at_threshold'],
            'different quarter-step search')
    require(proposed['first_choices'] == short_info['primary'] and
            proposed['worst_first'] == short_info['chaser'],'selection mismatch')
    den,blocks = dual_fields(short)
    low,upper,lifted = dual(oracle,den,blocks,FIRST,singletons)
    require(dual(oracle,den,blocks,OTHER,singletons) == (low,upper,lifted),'different tied dual')
    require(F(short_info['lower_checked']) == low <= truth[FIRST] <= upper ==
            F(short_info['upper_checked']) < F(67673,100000),'upper witness or bracket')
    fields = []
    for i,reference in enumerate(direct):
        z,offset,cost = trials(short,i)
        require((z,offset,cost) == reference[:3],'trial or table differs from direct solves')
        check_energy(oracle,z,offset,cost)
        fields.append((z,offset,cost))
    groups = Counter()
    survivors = []
    min_floor, cover, nohit = {}, {}, []
    for d,c in truth.items():
        sys = model(oracle,d)
        scores = []
        for z,offset,cost in fields:
            raw = offset-sum(row[k] for row,k in zip(cost,d,strict=True))
            require(raw == score_by_matrix(sys,z),'matrix and table energies differ')
            value = F(raw,60*SCALE**2)
            require(value <= c,'variational floor exceeds actual compliance')
            scores.append(value)
        hit = tuple(i for i,v in enumerate(scores) if v > THRESHOLD)
        if max(scores) <= upper:
            survivors.append(d)
        if not hit:
            nohit.append(d)
        else:
            groups[str(hit)] += 1
            first = hit[0]
            min_floor[first] = min(min_floor.get(first,scores[first]),scores[first])
            cover[d] = max(scores)
    require(set(nohit) == {FIRST,OTHER,NEXT},'wrong cut cover')
    require(all(truth[d] > THRESHOLD for d in cover),'incorrect survivor')
    require(len(cover) == 1293 and all(d in cover for d in BAD),'pair does not obstruct')
    require(survivors == [FIRST,OTHER] and list(map(list,survivors)) == short_info['survivors'],
            'wrong survivors under complementary bound')
    for i,entry in enumerate(short_info['trials']):
        require(entry['extra_covered'] == (groups['(0,)']+groups['(0, 1)'] if i==0
                                             else groups['(1,)']),'coverage count')
        require(float(min_floor[i]) == entry['min_floor_in_new_cases'], 'publication mismatch')
    out = {'rankdata_sha256':sha256(src.encode()).hexdigest(),
           'shortdata_sha256':sha256(short.encode()).hexdigest(),
           'dual_blocks':len(blocks),'dual_denominator_digits':len(str(den)),
           'dual_equations_each_winner':oracle.n,'dual_elements_each_winner':lifted,
           'incumbent_lower':float(low),'incumbent_upper':float(upper),
           'survivors_under_dual_upper':survivors,
           'designs':len(truth),'exact_stored_fields':len(data),'field_length':180,
           'trial_fields':len(fields),'integer_energy_checks':len(fields)*len(truth),
           'profiles_entries':len(fields)*25,'coverage_by_matching_trials':groups,
           'covered':len(cover),'uncovered':nohit,
           'lowest_covering_floor':str(min(cover.values())),
           'smallest_exact_loser_value':float(min(truth[p] for p in cover)),
           'gap_to_third':float(gap),'mean_pair':BAD,'mean_work':float(cap),
           'strict_margin_to_best':float(truth[FIRST]-cap)}
    print(json.dumps(out,indent=2))


if __name__ == '__main__':
    main()
