"""Check the complete stream independently of the timed solver."""

import json
from pathlib import Path

import numpy as np
from scipy.ndimage import label
from threadpoolctl import threadpool_limits

from .build import MARGIN, _design_seed
from .geometry import connected
from .io import (
    DATA,
    GROUPS,
    _digests,
    file_name,
    iter_cases,
    series_name,
    truth,
    truth_name,
)
from .reference import solve_reference


def _check(condition, context):
    if not condition:
        raise ValueError(f"invalid benchmark: {context}")


def _check_wish(c):
    length, h, width = c.cubes.shape
    s = h // 6
    _check((length, width) == (2 * h, h) and h % 6 == 0, c.series)
    labels, count = label(c.held[0])
    _check(count == 2 and not c.held[1:].any(), f"{c.series} wall")
    for j in (1, 2):
        points = np.argwhere(labels == j)
        y, z = points.min(axis=0)
        _check(
            points.shape == ((s + 1) ** 2, 2)
            and np.all(points.max(axis=0) == (y + s, z + s))
            and (y + s <= h // 3 if j == 1 else y >= h // 2)
            and c.cubes[0, y : y + s, z : z + s].all(),
            f"{c.series} foot {j}",
        )
    _check(not c.force[:-1].any(), f"{c.series} load face")
    pad = c.force[-1]
    direction = pad.sum(axis=(0, 1))
    _check(abs(np.linalg.norm(direction) - 1) < 2e-14, f"{c.series} load magnitude")
    points = np.argwhere(pad.any(axis=-1))
    y, z = points.min(axis=0)
    _check(
        points.shape == ((s + 1) ** 2, 2)
        and np.all(points.max(axis=0) == (y + s, z + s))
        and c.cubes[-1, y : y + s, z : z + s].all(),
        f"{c.series} pad",
    )
    expected = np.zeros_like(pad)
    for dy in (0, 1):
        for dz in (0, 1):
            expected[y + dy : y + dy + s, z + dz : z + dz + s] += direction / (4 * s * s)
    _check(np.max(np.abs(expected - pad)) < 1e-15, f"{c.series} patch weights")


def audit(root=DATA):
    """Replay accepted and rejected proposals, checking limits and metadata."""
    root = Path(root)
    settings = json.loads((root / "settings.json").read_text())
    counts = settings["counts"]
    _check(counts and set(counts) <= set(GROUPS) and settings["margin"] == MARGIN, "settings")
    expected = {
        (series_name(g, s), i)
        for g, (n, m) in counts.items()
        for s in range(n)
        for i in range(m + 1)
    }
    refs = truth(root)
    _check(set(refs) == expected, "reference keys")
    files = {file_name(s) for s, i in expected if i == 0}
    _check(
        set((root / "truth").iterdir()) == {root / "truth" / truth_name(s) for s in files},
        "reference file list",
    )
    _check(
        set((root / "inputs").iterdir()) == {root / "inputs" / f"{s}.npz" for s in files},
        "input file list",
    )
    for case in iter_cases(root=root):
        series, index, cubes, held, force, limit = case
        key = series, index
        _check(key in expected, key)
        expected.remove(key)
        row = refs[key]
        if index == 0:
            group, serial = series.split("-")
            rng, wish, state, draw, change = _design_seed(settings["seed"], group, int(serial))
            parent, best, previous = -1, np.inf, np.zeros_like(cubes)
            seen = set()
            _check_wish(case)
        if group == "h12":
            _check(
                (row["seed"], row["height"], row["serial"])
                == (settings["seed"], 12, int(serial)),
                key,
            )
        _check(np.array_equal(held, wish.held) and np.array_equal(force, wish.force), key)
        _check(cubes[wish.fixed_cubes].all() and connected(cubes), key)
        _check(0 < row["proposals"] <= 5000, key)
        ties = 0
        for j in range(1, row["proposals"] + 1):
            op, proposal = change(rng, wish, state) if index else ("initial", state)
            proposed = draw(wish, proposal)
            packed = np.packbits(proposed).tobytes()
            valid = packed not in seen and connected(proposed)
            if valid:
                seen.add(packed)
                if j < row["proposals"]:
                    with threadpool_limits(limits=1):
                        excluded = solve_reference(proposed, held, force)
                    _check(
                        abs(excluded["C"] / (best / int(proposed.sum())) - 1) < MARGIN,
                        f"excluded nontie at {key}",
                    )
                    ties += 1
        _check(
            valid
            and np.array_equal(cubes, proposed)
            and ties == row["ties"]
            and op == row["mutation"]
            and row["family"] == getattr(proposal, "family", "members"),
            key,
        )

        active = np.zeros_like(held)
        for dx, dy, dz in np.ndindex(2, 2, 2):
            x, y, z = cubes.shape
            active[dx : dx + x, dy : dy + y, dz : dz + z] |= cubes
        _check(held[~active].sum() == 0 and not force[(~active) | held].any(), key)
        _check(row["ndof"] == 3 * np.count_nonzero(active & ~held), key)
        _check(
            row["added"] == np.count_nonzero(cubes & ~previous)
            and row["removed"] == np.count_nonzero(previous & ~cubes),
            key,
        )
        volume = int(cubes.sum())
        _check(row["volume"] == volume and row["parent"] == parent, key)
        _check(row["limit"] == limit == best / volume, key)
        C, other = row["C"], row["C_pcg"]
        _check(0 < C < np.inf and abs(other / C - 1) <= 1e-8 and row["pcg_steps"] > 0, key)
        _check(0 <= row["relres"] <= 1e-10 and 0 <= row["relres_pcg"] <= 1e-10, key)
        _check(
            abs(C / limit - 1) >= MARGIN and (C < limit) == row["wins"] == (other < limit), key
        )
        if C * volume < best:
            best, parent, previous, state = C * volume, index, cubes, proposal
    _check(not expected, "missing input rows")
    return len(refs)


def freeze(root=DATA):
    """Write digests exactly once, only after the integrity checks pass."""
    root = Path(root)
    count = audit(root)
    digest = _digests(root)
    with (root / "FROZEN.txt").open("x") as f:
        f.write(digest)
    return count
