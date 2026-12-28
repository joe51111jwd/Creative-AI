"""Compare full score intervals, with no supplied objective or target threshold.

This driver is independent of any benchmark format. Pass it a function with
signature judge(cubes, held, force, limit, memory). The incumbent must stay
alive until a child wins by a strict certified score comparison.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from fractions import Fraction as F
from math import inf, isfinite

from .brick_exam import Score, check


class Undecided(ArithmeticError):
    """The available bounds could not order the competing designs."""


@dataclass
class Design:
    key: int
    cubes: object
    held: object
    force: object
    volume: int
    score: Score | None = None
    memory: dict = field(default_factory=dict)

    @classmethod
    def make(cls,key,cubes,held,force,score=None):
        n = int(cubes.sum())
        if n<=0:
            raise Undecided('empty design')
        return cls(key,cubes,held,force,n,score)

    def query(self,judge,threshold,cache=None):
        trial = dict(self.memory or cache or {})
        limit = threshold/self.volume if threshold!=inf else inf
        lo,hi,verdict = judge(self.cubes,self.held,self.force,limit,trial)
        if not (0<=lo<=hi and isfinite(lo)):
            raise Undecided('invalid endpoint')
        b = Score(F(lo)*self.volume,F(hi)*self.volume if isfinite(hi) else inf)
        if verdict=='wins':
            check(b.hi<threshold,'unexpected certified win')
            self.memory = trial
        elif verdict=='loses':
            check(b.lo>=threshold,'unexpected certified loss')
        elif verdict!='unresolved' or (lo==0 and hi==inf):
            raise Undecided('no usable decision interval')
        self.score = self.score.tighten(b) if self.score else b
        return verdict


def separate(parent,child,judge,max_refinements=12):
    """Refine whichever design currently has the smaller score lower bound.

    If either lower bound is equal to the other interval's upper bound, only
    a weak loss is proved in the appropriate direction. A strict child win
    requires a strict separation of closed intervals.
    """
    counts = [0,0]
    status = child.score.against(parent.score)
    previous = set()
    while status=='overlap' and sum(counts)<max_refinements:
        where = int(child.score.lo<parent.score.lo)
        a,b = (child,parent) if where else (parent,child)
        target = b.score.lo
        if (a.key,target) in previous:
            # If both queries landed at the same lower endpoint, probe the
            # other side or an interior target. This is only a heuristic.
            if (b.key,a.score.lo) not in previous:
                where = 1-where
                a,b = b,a
                target = b.score.lo
            else:
                target = (a.score.lo+a.score.hi)/2 if a.score.hi!=inf else inf
                if (a.key,target) in previous:
                    break
        previous.add((a.key,target))
        a.query(judge,target,parent.memory if where else None)
        counts[where]+=1
        status = child.score.against(parent.score)
    if status=='overlap':
        raise Undecided(f'overlapping scores at child {child.key} and parent {parent.key}')
    return status,tuple(counts)


class Stream:
    """Sequential minimization by certified intervals. No references are read.

    Inputs must remain unchanged for the lifetime of the current incumbent.
    The optional archived parameter assumes an already certified score.
    After Undecided, handle the unresolved comparison before advancing again.
    """
    def __init__(self,judge):
        self.judge = judge
        self.best = None

    def step(self,key,cubes,held,force,*,archived=None):
        child = Design.make(key,cubes,held,force,archived)
        parent = self.best
        if archived is None:
            if parent is None:
                child.query(self.judge,inf)
                if child.score.hi==inf:
                    raise Undecided('infinite initial upper bound')
            else:
                child.query(self.judge,parent.score.lo,parent.memory)
        if parent is None:
            verdict,counts = 'wins',(0,0)
        else:
            verdict,counts = separate(parent,child,self.judge)
        if verdict=='wins':
            self.best = child
        return parent,child,verdict,counts
