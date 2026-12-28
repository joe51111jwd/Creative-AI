"""Replay an outward rounding issue between two successive square roots."""
from __future__ import annotations

from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path
from types import ModuleType
from unittest.mock import patch
import json
import sys

from flint import arb as Ball, ctx

from editbounds.binary import Uncertified
from editbounds.model import Mesh
from editbounds.taylor import TaylorLedger
from .general_check import contains
from .oracle import Oracle, require


def old_ledger(path):
    code = path.read_bytes()
    require(sha256(code).hexdigest() ==
            '30bbe8997c4117321ff78d3963c313296d437f1ece1811130a29e140b5f4503e',
            'unexpected historical source')
    mod = ModuleType('editbounds._taylor_initial')
    mod.__package__ = 'editbounds'
    with patch.dict(sys.modules, {mod.__name__: mod}):
        exec(compile(code, str(path), 'exec'), vars(mod))
    return mod.TaylorLedger


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--snapshot', action='store_true')
    args = parser.parse_args()
    path = Path('results/snapshot/taylor-before-zero.py.txt' if args.snapshot else
                'editbounds/taylor.py')
    ledger = old_ledger(path) if args.snapshot else TaylorLedger
    led = ledger.prepare(Mesh(2, 2, 2), bits=16)
    missing = (1, 0, 0, 3, 4, 4, 5, 1)
    holes = [6*j+k for j, k in enumerate(missing)]
    reference = Oracle(2, 2, 2).build(holes=holes)
    truth = reference.outputs(*reference.solve())
    with ctx.workprec(16):
        terms = [led.anchor.term(j, k) for j, k in enumerate(missing)]
        total = [tuple(map(sum, zip(*column, strict=True))) for column in zip(*terms, strict=True)]
        variation = Ball(total[9][0]) - Ball(total[3][1]*total[10][1]).sqrt()/2
        raw = led.anchor.base[3] - Ball(total[6][1]) + 4*variation
        clipped = raw.nonnegative_part()
        first = clipped.sqrt()
        second = first.sqrt()
        corrected = first.nonnegative_part().sqrt()
        require(corrected.is_finite(), 'adjusted root is nonfinite')
        cause = dict(raw_lo=str(raw.lower().fmpq()), raw_hi=str(raw.upper().fmpq()),
                     clipped_lo=str(clipped.lower().fmpq()),
                     first_sqrt_lo=str(first.lower().fmpq()),
                     chained_sqrt_finite=bool(second.is_finite()),
                     clipped_sqrt_finite=bool(corrected.is_finite()))
        try:
            box = led._enclose(total)
        except Uncertified as exc:
            outcome = dict(refused=str(exc))
        else:
            contains(box, truth)
            outcome = dict(enclosed=True, stress_lower=str(box.lo[-1]), stress_upper=str(box.hi[-1]))
    require(('refused' in outcome) == args.snapshot, 'unexpected result')
    versions = {'verified.py': sha256(Path('editbounds/verified.py').read_bytes()).hexdigest(),
                'taylor.py': sha256(path.read_bytes()).hexdigest()}
    print(json.dumps(dict(holes=holes, bits=16, rounding=cause, current=outcome,
                          versions_sha256=versions), indent=2))


if __name__ == '__main__':
    main()
