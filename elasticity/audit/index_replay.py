"""Cross-check the portable index-wrap emulation against both pre-fix modules.

This optional historical check runs only when each old source matches the
recorded SHA-256 and the NumPy version agrees. It reads the saved input-v1
snapshots, drops the index guards in memory and leaves the workspace intact.
Use audit.index_check for the portable regression independent of old sources.
"""
from __future__ import annotations

from hashlib import sha256
from pathlib import Path
from types import ModuleType
from unittest.mock import patch
import json
import os
import sys
import warnings

import numpy as np

from editbounds.patch import PatchAnchor
from editbounds.model import Mesh
from .index_check import SHAPE, legacy_box, legacy_terms, raw, require, wrap

SNAPSHOT = Path('results/snapshot/input-v1')
SNAPSHOT_HASHES = {
    'model.py': '210b4c61b89aebfb49d27a13e23074dd734db4966d6a07744eccbd7b97376a9f',
    'patch.py': 'da3fb6ac6d07d2faf170ce021eb83fda2de410f2b7aa65e35c1b1a22f2851f55',
}

REMOVE = {'model.py': {'x, y, z = index(x), index(y), index(z)', 'j = index(j)'},
          'patch.py': {'from operator import index', 'cell, k = index(cell), index(k)',
                       'cell = index(cell)', 'missing = None if missing is None else index(missing)',
                       'count, limit = index(count), index(limit)'}}


def modules():
    record = json.loads(Path('audit/int8_before.json').read_text())
    require(np.__version__ == record['numpy'], 'NumPy scalar semantics may differ')
    previous = {}
    for name, guards in REMOVE.items():
        saved = (SNAPSHOT/(name+'.txt')).read_bytes()
        require(sha256(saved).hexdigest()==SNAPSHOT_HASHES[name],
                f'snapshot digest mismatch for {name}')
        src = saved.decode().splitlines(True)
        old = ''.join(row for row in src if row.strip() not in guards)
        old = old.replace('for i in map(index, nodes)', 'for i in nodes')
        require(sha256(old.encode()).hexdigest() == record['sources'][name],
                f'unable to match historical version of {name}')
        previous[name] = old
    loaded = {name:ModuleType('editbounds.'+Path(name).stem) for name in previous}
    with patch.dict(sys.modules, {v.__name__:v for v in loaded.values()}):
        for name, body in previous.items():
            mod = loaded[name]
            mod.__package__ = 'editbounds'
            exec(compile(body, 'prior_to_normalization/'+name, 'exec'), vars(mod))
    return loaded['model.py'], loaded['patch.py']


def replay():
    model, original = modules()
    old = original.PatchAnchor.prepare(model.Mesh(*SHAPE))
    fixed = PatchAnchor.prepare(Mesh(*SHAPE))
    result = {}
    for typ in (np.int8, np.uint8):
        signed = typ == np.int8
        terms = legacy_terms(fixed, signed)
        digest = sha256()
        checks = keys = 0

        def check(ledger, holes, box):
            nonlocal checks, keys
            expected = tuple(sorted(wrap(i, signed) for i in holes))
            actual = tuple(map(int, ledger.holes()))
            require(actual == expected, 'index emulation differs from old hole list')
            require(legacy_box(fixed, terms, holes) == box, 'emulation differs from old bounds')
            for value in (*box.lo, *box.hi):
                digest.update((str(value)+'\n').encode('ascii'))
            checks += 1
            keys += int(actual != holes)

        for i in range(6*fixed.mesh.nc):
            ledger = original.Ledger(old)
            check(ledger, (i,), ledger.set_cell(typ(i//6), typ(i % 6)))
        ledger = original.Ledger(old)
        for row in raw('dispersed.jsonl.gz'):
            missing = None if row['missing'] is None else typ(row['missing'])
            check(ledger, tuple(row['holes']), ledger.set_cell(typ(row['cell']), missing))
        result[typ.__name__] = {'old_boxes_exactly_reproduced':checks,
                                'incorrect_old_hole_lists':keys,
                                'endpoint_digest_sha256':digest.hexdigest()}
    return result


if __name__ == '__main__':
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    with warnings.catch_warnings():
        warnings.filterwarnings('ignore',category=RuntimeWarning,message='overflow encountered.*')
        print(json.dumps(replay(), indent=2))
