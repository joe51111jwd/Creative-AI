"""Regressions for direct scalar API calls involving narrow NumPy types.

The observations before the correction were recorded on the preserved
snapshots with the same script. Import the installed modules only.
"""
from hashlib import sha256
import json
from pathlib import Path
import warnings

import numpy as np

from editbounds.decision import Policy
from editbounds.model import COORDS, TETS, p1
from editbounds.verified import Bounds


def measurements():
    xyz = [COORDS[i] for i in TETS[0]]
    examples = (
        (np.int8(100), np.int8(-60)),
        (1, np.uint8(0)),
        (np.int16(30000), np.int16(-15000)),
    )
    rows = []
    with warnings.catch_warnings(record=True) as log:
        warnings.simplefilter("always")
        for m, l in examples:
            observed = p1(xyz, m, l)
            expected = p1(xyz, int(m), int(l))
            rows.append(
                dict(
                    mu=int(m), lam=int(l), dtype=l.dtype.name,
                    K00=str(observed.K[0, 0]), expected_K00=str(expected.K[0, 0]),
                    mismatch=observed.K != expected.K,
                )
            )
        signs = Bounds(
            (np.int8(1), np.int8(-100), np.int8(1)),
            (np.int8(1), np.int8(100), np.int8(1)),
        )
        wide = Policy((0, 0, 0)).action(signs)
        a = np.float64(2**53)
        b = 2**53 + 1
        left = Bounds((a, 1), (a, 1))
        right = Bounds((b, 1), (b, 1))
        discard = bool(left.discard(right))
    sources = {
        name: sha256(Path("editbounds", name + ".py").read_bytes()).hexdigest()
        for name in ["model", "binary", "decision", "verified"]
    }
    return dict(
        sources=sources,
        numpy=np.__version__,
        moduli=rows,
        width_200_policy=wide,
        expected_policy="resolve",
        false_prune_of_2to53_vs_next_integer=discard,
        warnings=[str(w.message) for w in log],
    )


if __name__ == "__main__":
    print(json.dumps(measurements(), indent=2))
