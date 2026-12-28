"""Boundary and control-flow tests with synthetic certified intervals.

The finite-element oracle is irrelevant here. The tests cover exact score
multiplication, progress on either side, tie handling and retry exhaustion.
"""
from __future__ import annotations

from dataclasses import dataclass
from fractions import Fraction as F
import json
import math

from .brick_exam import check
from .brick_online import Stream, Undecided


@dataclass
class Stub:
    name: str
    v: int
    boxes: list

    def sum(self):
        return self.v


class Judge:
    def __init__(self):
        self.trace = []

    def __call__(self,cubes,held,force,limit,memory):
        sel = sum(name==cubes.name for name,_ in self.trace)
        self.trace.append((cubes.name,limit))
        lo,hi = cubes.boxes[min(sel,len(cubes.boxes)-1)]
        if math.isfinite(hi) and F(hi)<limit:
            memory['winner']=cubes.name
            return lo,hi,'wins'
        if F(lo)>=limit:
            return lo,hi,'loses'
        return lo,hi,'unresolved'


def compare(first,second):
    judge=Judge()
    s=Stream(judge)
    s.step(0,first,None,None)
    p,x,out,counts=s.step(1,second,None,None)
    check(s.best is (x if out=='wins' else p),'wrong incumbent')
    check(s.best.memory['winner']==s.best.cubes.name,'wrong cached field')
    return out,counts,judge.trace


def cannot_decide(a,b):
    judge=Judge()
    s=Stream(judge)
    s.step(0,a,None,None)
    try:
        s.step(1,b,None,None)
    except Undecided:
        check(s.best.key==0 and len(judge.trace)<=14,'unbounded retries or invalid promotion')
        return len(judge.trace)-2
    raise ValueError('overlap counted as decision')


def run():
    first=Stub('a',3,[(1.,1.)])
    b=Stub('b',5,[(.6,.6)])
    status,_,trace=compare(first,b)
    check(.6*5==3 and 5*F(.6)<3 and status=='wins' and trace[-1][1]==F(3,5),
          'rounded product concealed strict improvement')
    tie,_,_=compare(first,Stub('b',1,[(3.,3.)]))
    check(tie=='loses','strict comparison accepted equality')
    a=Stub('a',1,[(1.,1.04),(1.004,1.006)])
    c=Stub('b',1,[(1.01,1.1)])
    out,retries,_=compare(a,c)
    check(out=='loses' and retries==(1,0),'parent-only tightening')
    x=Stub('a',1,[(1.,1.045),(1.02,1.035)])
    y=Stub('b',1,[(1.01,1.03),(1.012,1.016)])
    out,retries,_=compare(x,y)
    check(out=='wins' and retries==(1,1),'two-sided tightening')
    missing = cannot_decide(first,Stub('b',1,[(0.,math.inf)]))
    stuck = cannot_decide(Stub('a',1,[(1.,1.04)]),Stub('b',1,[(1.,1.04)]))
    # Both compliance values can equal 1.02. The alternately increased
    # floors must never turn this unresolved equality into a strict win.
    a=Stub('a',1,[(1.+.002*k,1.04) for k in range(8)])
    b=Stub('b',1,[(1.001+.002*k,1.04) for k in range(8)])
    cap = cannot_decide(a,b)
    check(cap==12,'retry budget not exercised')
    return dict(synthetic_pairs=7,rounded_score_product=.6*5,exact_score_product=str(F(.6)*5),
                exact_limit=str(trace[-1][1]),strict_verdict=status,exact_tie_verdict=tie,
                retries_before_undecided=dict(no_box=missing,no_progress=stuck,at_limit=cap))


if __name__=='__main__':
    print(json.dumps(run(),indent=2))
