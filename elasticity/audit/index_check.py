"""Low-width scalar indices and a replay of the previous NumPy int8 miss.

For the affected 5 by 3 by 2 lattice, legacy narrow arithmetic wrapped the
final array subscript modulo 256. All arithmetic preceding the subscript was
linear after unflattening the small cell index. A view below reproduces that
wrap exactly, without depending on the host's NumPy scalar promotion rules.
"""
from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import replace
from fractions import Fraction as F
from itertools import product
from pathlib import Path
import json
import os
import warnings

import numpy as np
from editbounds.model import Mesh, dofs
from editbounds.patch import PatchAnchor, Ledger
from editbounds.quick import quick_anchor
from editbounds.verified import Uncertified
from flint import ctx

from .general_check import contains, fraction
from .oracle import Oracle, require
from .streams import raw

SHAPE = (5, 3, 2)
WIDTHS = (np.int8, np.uint8, np.int16, np.uint16, np.int32, np.uint32, np.int64, np.uint64)
OUTPUTS = ('compliance', 'tip_z', 'mid_y', 'stress4')


def wrap(value, signed):
    return (value+128) % 256-128 if signed else value % 256


class LegacyView:
    def __init__(self, fields, signed):
        self.fields = fields
        self.signed = signed

    def __getitem__(self, i):
        return self.fields[wrap(i, self.signed)]


def misses(box, truth):
    result = []
    for j, value in enumerate(truth):
        lo, hi = fraction(box.lo[j]), fraction(box.hi[j])
        if j == 3:
            lo, hi = max(0, lo)**4, hi**4 if hi >= 0 else -1
        if value < lo:
            result.append(OUTPUTS[j]+'_lower')
        if value > hi:
            result.append(OUTPUTS[j]+'_upper')
    return result


def legacy_terms(anchor, signed):
    test = replace(anchor, U=LegacyView(anchor.U, signed))
    with ctx.workprec(anchor.bits):
        return {6*j+k: test.term(j, k) for j, k in product(range(anchor.mesh.nc), range(6))}


def legacy_box(anchor, terms, holes):
    # Each intended state is probed independently so an invalid guess in one
    # state cannot propagate into the next replay case.
    candidate = Ledger(anchor)
    for i in holes:
        candidate.total = tuple((a+x, b+y) for (a, b), (x, y)
                                in zip(candidate.total, terms[i], strict=True))
    return candidate.bounds()


def verify_initial(bad, good, truth):
    prior = json.loads(Path('audit/int8_before.json').read_text())
    require(list(map(str, bad.lo)) == prior['lo'] and list(map(str, bad.hi)) == prior['hi'],
            'independent wrapped view disagrees with the observed pre-fix endpoints')
    require(misses(bad, truth) == ['compliance_lower', 'tip_z_upper'], 'changed counterexample')
    return {'truth_linear': list(map(str, truth[:3])),
            'corrected_lo': list(map(str, good.lo)), 'corrected_hi': list(map(str, good.hi))}


def typed_checks(shape):
    mesh = Mesh(*shape)
    for ty in WIDTHS:
        for j in range(mesh.nc):
            target = mesh.cell(j)
            if j <= np.iinfo(ty).max:
                require(mesh.cell(ty(j)) == target, 'typed cell index changed the nodes')
            if all(np.iinfo(ty).min <= x <= np.iinfo(ty).max for x in target):
                require(dofs(map(ty, target)) == dofs(target), 'typed node ID changed the DOFs')
        for p in product(*(range(n+1) for n in shape)):
            require(mesh.node(*map(ty,p)) == mesh.node(*p), 'typed coordinate changed node ID')


def verify():
    typed_checks(SHAPE)
    typed_checks((12, 4, 4))
    oracle = Oracle(*SHAPE)
    mesh = Mesh(*SHAPE)
    regular = PatchAnchor.prepare(mesh)
    quick = quick_anchor(mesh)
    signed = legacy_terms(regular, True)
    unsigned = legacy_terms(regular, False)
    singles, singles_components = defaultdict(list), Counter()
    affected = []
    initial = None
    for i in range(6*mesh.nc):
        j, k = divmod(i, 6)
        model = oracle.build(holes=(i,))
        truth = model.outputs(*model.solve())
        correct = Ledger(regular).set_cell(j, k)
        contains(correct, truth)
        for ty in WIDTHS:
            ledger = Ledger(regular)
            actual = ledger.set_cell(ty(j), ty(k))
            require(actual == correct and ledger.holes() == (i,), 'typed input changed a hole')
            contains(actual, truth)
        contains(Ledger(quick).set_cell(np.int8(j), np.int8(k)), truth)
        require(legacy_box(regular, unsigned, (i,)) == correct, 'unexpected unsigned wrap')
        broken = legacy_box(regular, signed, (i,))
        if broken != correct:
            affected.append(i)
        failed = misses(broken, truth)
        if failed:
            singles[','.join(failed)].append(i)
            singles_components.update(failed)
        if (j, k) == (29, 0):
            initial = verify_initial(broken, correct, truth)

    current = [Ledger(regular), Ledger(quick)]
    multi, multi_components = defaultdict(list), Counter()
    refused, bad_keys = [], []
    changed, rows = 0, 0
    for row in raw('dispersed.jsonl.gz'):
        rows += 1
        i, j, k = row['i'], row['cell'], row['missing']
        holes = tuple(row['holes'])
        truth = tuple(map(F, row['truth']))
        for idx, ledger in enumerate(current):
            fixed = ledger.set_cell(np.int8(j), None if k is None else np.int8(k))
            require(ledger.holes() == holes, 'typed chain changed active holes')
            contains(fixed, truth)
            if idx == 0:
                require(list(map(str, fixed.lo)) == row['lo'] and list(map(str, fixed.hi)) == row['hi'],
                        'fixed int8 replay differed from archived Python-int run')
        if any(wrap(h, True) != h for h in holes):
            bad_keys.append(i)
        try:
            original = legacy_box(regular, signed, holes)
        except Uncertified:
            refused.append(i)
            continue
        if original != current[0].bounds():
            changed += 1
        failed = misses(original, truth)
        if failed:
            multi[','.join(failed)].append(i)
            multi_components.update(failed)
    require(rows == 2048 and initial is not None, 'missing cases')
    return {'mesh': SHAPE, 'case_29_0': initial, 'single_hole_index': '6*cell + missing',
            'miss_direction': 'lower means truth below the reported lower bound, upper above upper',
            'legacy_int8_singles': {'cases': mesh.nc*6, 'changed_box_ids': affected,
                                    'missed_boxes': sum(map(len, singles.values())),
                                    'missed_component_counts': singles_components,
                                    'missed_box_ids_by_components': singles,
                                    'wrong_hole_ids': [i for i in range(6*mesh.nc) if i > 127]},
            'legacy_uint8_singles': {'changed_boxes': 0, 'missed_boxes': 0},
            'legacy_int8_intended_states': {'archive_rows': rows, 'changed_boxes': changed,
                                           'refused_row_ids': refused,
                                           'missed_boxes': sum(map(len, multi.values())),
                                           'missed_component_counts': multi_components,
                                           'missed_row_ids_by_components': multi,
                                           'incorrect_hole_list_row_ids': bad_keys},
            'post_fix': {'signed_unsigned_frontends': [typ.__name__ for typ in WIDTHS],
                         'single_hole_ordinary_typed_boxes': len(WIDTHS)*mesh.nc*6,
                         'single_hole_quick_typed_boxes': mesh.nc*6,
                         'ordinary_archive_rows': rows, 'quick_archive_rows': rows,
                         'all_ordinary_archive_boxes_identical': True, 'misses': 0}}


def main():
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    with warnings.catch_warnings():
        warnings.simplefilter('error')
        result = verify()
    print(json.dumps(result, separators=(',', ':')))


if __name__ == '__main__':
    main()
