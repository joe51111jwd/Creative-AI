"""Stream file format and integrity checks."""

import csv
import gzip
import hashlib
import io
from pathlib import Path
from typing import NamedTuple

import numpy as np

BENCH = Path(__file__).resolve().parent
DATA = BENCH.parent / "data"
GROUPS = ("small", "large", "nasty", "h12")
BATCH = 100
COUNTS = {"small": (8, 25), "large": (6, 10), "nasty": (10, 10)}


class Case(NamedTuple):
    series: str
    index: int
    cubes: np.ndarray
    held: np.ndarray
    force: np.ndarray
    limit: float


def _files(root, directory, suffix, group):
    if group is not None and group not in GROUPS:
        raise ValueError(f"unknown group {group!r}")
    for g in GROUPS if group is None else (group,):
        extension = suffix + ".gz" if g == "h12" and directory == "truth" else suffix
        yield from sorted((Path(root) / directory).glob(f"{g}-[0-9][0-9].{extension}"))


def series_name(group, serial):
    return f"h12-{serial:05d}" if group == "h12" else f"{group}-{serial:02d}"


def file_name(series):
    group, serial = series.split("-")
    return f"h12-{int(serial) // BATCH:02d}" if group == "h12" else series


def truth_name(name):
    return name + (".csv.gz" if name.startswith("h12-") else ".csv")


def save_csv(path, rows, *, exclusive=True):
    """Write UTF-8 CSV with deterministic gzip framing for .gz files."""
    path = Path(path)
    with path.open("xb" if exclusive else "wb") as raw:
        binary = (
            gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0)
            if path.suffix == ".gz"
            else raw
        )
        with io.TextIOWrapper(binary, encoding="utf-8", newline="") as f:
            writer = csv.DictWriter(f, list(rows[0]), lineterminator="\n")
            writer.writeheader()
            writer.writerows(rows)


def _expand(path, arrays):
    if not path.stem.startswith("h12-"):
        yield path.stem, *arrays
        return
    first = int(path.stem.split("-")[1]) * BATCH
    if not 0 < len(arrays[0]) <= BATCH:
        raise ValueError(f"bad batch size in {path}")
    for i, entry in enumerate(zip(*arrays, strict=True)):
        yield series_name("h12", first + i), *entry


def iter_cases(group=None, root=DATA, include_parent=True):
    """Yield one series at a time in initial, child 1, ..., child k order.

    Each series has independent storage. Index 0 is the initial design,
    with infinite limit. H12 stores 100 independent pairs per input file.
    """
    found = False
    for path in _files(root, "inputs", "npz", group):
        with np.load(path, allow_pickle=False) as z:
            keys = ("cubes", "held", "force", "limit")
            if set(z.files) != set(keys):
                raise ValueError(f"unexpected input format {path}")
            arrays = tuple(z[k] for k in keys)
        for name, designs, held, force, limits in _expand(path, arrays):
            if (
                designs.ndim != 4
                or designs.dtype != np.bool_
                or held.shape != tuple(i + 1 for i in designs.shape[1:])
                or held.dtype != np.bool_
                or force.shape != (*held.shape, 3)
                or force.dtype != np.float64
                or not np.isfinite(force).all()
                or limits.shape != (len(designs),)
                or limits.dtype != np.float64
                or len(designs) == 0
                or limits[0] != np.inf
                or not np.isfinite(limits[1:]).all()
                or np.any(limits <= 0)
            ):
                raise ValueError(f"malformed input arrays {path}")
            for index in range(0 if include_parent else 1, len(designs)):
                found = True
                # Copy to avoid exposing other children through ndarray.base.
                yield Case(
                    name,
                    index,
                    designs[index].copy(),
                    held.copy(),
                    force.copy(),
                    float(limits[index]),
                )
    if not found:
        raise FileNotFoundError(f"no inputs matching {group!r} in {root}")


def truth(root=DATA, group=None):
    """Load separate reference CSV rows, indexed by (series, index)."""
    out = {}
    for path in _files(root, "truth", "csv", group):
        opener = gzip.open if path.suffix == ".gz" else open
        with opener(path, mode="rt", encoding="utf-8", newline="") as f:
            for row in csv.DictReader(f):
                for key in (
                    "index",
                    "volume",
                    "ndof",
                    "parent",
                    "added",
                    "removed",
                    "proposals",
                    "ties",
                    "pcg_steps",
                ):
                    row[key] = int(row[key])
                for key in ("C", "C_pcg", "relres", "relres_pcg", "limit"):
                    row[key] = float(row[key])
                row["wins"] = {"True": True, "False": False}[row["wins"]]
                if row["series"].startswith("h12-"):
                    for k in ("seed", "height", "serial"):
                        row[k] = int(row[k])
                key = (row["series"], row["index"])
                if key in out or truth_name(file_name(row["series"])) != path.name:
                    raise ValueError(f"duplicate or misplaced truth {key}")
                out[key] = row
    if not out:
        raise FileNotFoundError(f"no truth matching {group!r} in {root}")
    return out


def write_series(root, name, series):
    """Publish a complete batch as two distinct files, with inputs last."""
    rows = [row for _, _, refs in series for row in refs]
    arrays = [
        (
            np.stack(designs),
            wish.held,
            wish.force,
            np.asarray([r["limit"] for r in refs], dtype=np.float64),
        )
        for designs, wish, refs in series
    ]
    if name.startswith("h12-"):
        cubes, held, force, limits = map(np.stack, zip(*arrays))
    else:
        ((cubes, held, force, limits),) = arrays
    root = Path(root)
    for subdir in ("inputs", "truth"):
        (root / subdir).mkdir(parents=True, exist_ok=True)
    ref = root / "truth" / truth_name(name)
    inputs = root / "inputs" / f"{name}.npz"
    staging = ref.with_name("tmp-" + ref.name)
    save_csv(staging, rows, exclusive=False)
    with inputs.with_suffix(".tmp").open("wb") as f:
        np.savez_compressed(
            f,
            cubes=cubes,
            held=held,
            force=force,
            limit=limits,
        )
    staging.replace(ref)
    inputs.with_suffix(".tmp").replace(inputs)


def _digests(root):
    root = Path(root)
    paths = {f"bench/{p.name}": p for p in BENCH.iterdir() if p.suffix in {".py", ".sh"}}
    # The native certificate is a dependency of the timed baseline.
    # Candidate proposal sources are recorded separately for each exam.
    for name in (
        "CERTIFICATE.sha256",
        "__init__.py",
        "bridge.cpp",
        "certificate.hpp",
        "certificate.py",
        "checked.py",
        "element.json",
        "element.py",
        "mesh.hpp",
        "native.py",
    ):
        paths[f"solver/{name}"] = BENCH.parent / "solver" / name
    for d in ("inputs", "truth"):
        paths.update(
            {p.relative_to(root).as_posix(): p for p in (root / d).glob("*") if p.is_file()}
        )
    paths["settings.json"] = root / "settings.json"
    return "".join(
        f"{hashlib.sha256(path.read_bytes()).hexdigest()}  {name}\n"
        for name, path in sorted(paths.items())
    )


def verify(root=DATA):
    """Refuse missing, additional or changed executable/input/reference files."""
    if (Path(root) / "FROZEN.txt").read_text() != _digests(root):
        raise ValueError(f"frozen benchmark changed in {root} or {BENCH}")
    return True
