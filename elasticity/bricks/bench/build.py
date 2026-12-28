"""Generate streams sequentially. The accepted parent follows the reference solves."""

import json
import platform
from importlib.metadata import version
from pathlib import Path

import numpy as np
from threadpoolctl import threadpool_limits

from .geometry import connected, initial, make_wish, mutate, rasterize
from .io import BATCH, COUNTS, GROUPS, file_name, series_name, truth_name, write_series
from .nasty import adverse_initial, adverse_mutate, adverse_rasterize
from .reference import solve_reference

SEED = 20261228
MARGIN = 1e-4


def _design_seed(seed, group, serial):
    h = {"small": 24, "large": 48, "h12": 12, "nasty": (12 if serial % 2 == 0 else 18)}[group]
    rng = np.random.default_rng([seed, h, serial])
    wish = make_wish(rng, h)
    if group == "nasty":
        state = adverse_initial(rng, wish, serial)
        return rng, wish, state, adverse_rasterize, adverse_mutate
    for _ in range(1000):
        state = initial(rng, wish)
        if connected(rasterize(wish, state)):
            return rng, wish, state, rasterize, mutate
    raise RuntimeError(f"could not make initial design for {group}-{serial:02d}")


def generate_series(seed, group, serial, count):
    """Record exactly count nonduplicate, nontied, face-connected children."""
    rng, wish, state, draw, change = _design_seed(seed, group, serial)
    name = series_name(group, serial)
    designs, rows, seen = [], [], set()
    parent, best = -1, np.inf
    for index in range(count + 1):
        ties = 0
        for proposals in range(1, 5001):
            op, candidate = change(rng, wish, state) if index else ("initial", state)
            cubes = draw(wish, candidate)
            key = np.packbits(cubes).tobytes()
            if key in seen or not connected(cubes):
                continue
            seen.add(key)
            volume = int(cubes.sum())
            limit = best / volume
            ref = solve_reference(cubes, wish.held, wish.force)
            if abs(ref["C"] / limit - 1) < MARGIN:
                ties += 1
                continue
            break
        else:
            raise RuntimeError(f"too many retries for {name} at child {index}")
        delta = np.logical_xor(cubes, designs[parent]) if index else cubes
        score = ref["C"] * volume
        wins = score < best
        if wins != (ref["C"] < limit):
            raise ArithmeticError("inconsistent verdict at rounding boundary")
        rows.append(
            dict(
                series=name,
                index=index,
                parent=parent,
                volume=volume,
                limit=limit,
                wins=wins,
                added=int((delta & cubes).sum()),
                removed=int((delta & ~cubes).sum()),
                proposals=proposals,
                ties=ties,
                mutation=op,
                family=getattr(candidate, "family", "members"),
                **ref,
            )
        )
        if group == "h12":
            rows[-1].update(seed=seed, height=wish.shape[1], serial=serial)
        designs.append(cubes)
        if wins:
            best, state, parent = score, candidate, index
    return designs, wish, rows


def settings(seed, counts):
    return {
        "version": 1,
        "seed": seed,
        "counts": {k: list(v) for k, v in counts.items()},
        "margin": MARGIN,
        "python": platform.python_version(),
        "packages": {
            p: version(p) for p in ("numpy", "scipy", "numba", "pyamg", "threadpoolctl")
        },
        "longdouble_fraction_bits": np.finfo(np.longdouble).nmant,
    }


def build(root, seed=SEED, counts=COUNTS, *, group=None, resume=False):
    root = Path(root)
    if (root / "FROZEN.txt").exists():
        raise FileExistsError("refusing to change a frozen benchmark")
    if seed < 0:
        raise ValueError("seed must be nonnegative")
    for g, (n, m) in counts.items():
        if g not in GROUPS or not 0 < n <= (BATCH * 100 if g == "h12" else 100) or m < 1:
            raise ValueError("invalid stream counts")
        if g == "h12" and m != 1:
            raise ValueError("the fresh H12 set uses one child per wish")
    root.mkdir(exist_ok=True, parents=True)
    meta = root / "settings.json"
    requested = settings(seed, counts)
    if meta.exists():
        if not resume or json.loads(meta.read_text()) != requested:
            raise FileExistsError("use a fresh directory, or --resume with identical settings")
    else:
        meta.write_text(json.dumps(requested, indent=2, sort_keys=True) + "\n")
    with threadpool_limits(limits=1):
        for g in GROUPS:
            if g not in counts or (group is not None and g != group):
                continue
            series, count = counts[g]
            chunk = BATCH if g == "h12" else 1
            for start in range(0, series, chunk):
                name = file_name(series_name(g, start))
                if (
                    resume
                    and (root / "inputs" / f"{name}.npz").exists()
                    and (root / "truth" / truth_name(name)).exists()
                ):
                    continue
                print(f"Solving {name} from scratch", flush=True)
                batch = [
                    generate_series(seed, g, serial, count)
                    for serial in range(start, min(series, start + chunk))
                ]
                write_series(root, name, batch)
                rows = [r for _, _, refs in batch for r in refs]
                print(
                    f"{name}  {len(rows) - len(batch)} children, "
                    f"{sum(r['wins'] for r in rows if r['index'])} wins, "
                    f"max residual {max(max(r['relres'], r['relres_pcg']) for r in rows):.3g}",
                    flush=True,
                )
