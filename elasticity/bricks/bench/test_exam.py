"""Scoring edge cases and integration with the optional native certificate."""

import csv
import gzip
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import pytest

from .audit import freeze
from .baseline import decision
from .build import build
from .exam import check_results, exam
from .io import DATA
from .stats import score_rows, timing_stats


def test_boundaries():
    assert decision(1.0, 1.2, 1.0) == "loses"
    assert decision(0.9, 1.0, 1.0) == "unresolved"
    assert decision(0.9, np.nextafter(1.0, 0.0), 1.0) == "wins"
    assert decision(0.0, 1.0, np.inf) == "unresolved"
    assert decision(20.0, 21.0, np.inf) == "wins"
    assert decision(1.0, 1.05, np.inf) == "unresolved"  # rounded above 21/20
    assert decision(1.0, 1.051, np.inf) == "unresolved"


def _score(lo, hi, verdict):
    ref = {
        "C": 1.0,
        "wins": False,
        "limit": 0.9,
        "ndof": 12,
        "volume": 2,
        "added": 1,
        "removed": 0,
        "parent": 0,
        "mutation": "add",
    }
    case = {"series": "small-00", "index": 1, "lo": lo, "hi": hi, "verdict": verdict}
    return score_rows([case], {("small-00", 1): ref})[0]


def test_decisive_enclosure_needed():
    assert _score(0.95, np.inf, "loses")["passed"]
    assert _score(1 + 1e-8, 1.2, "loses")["passed"]
    assert not _score(1 + 2e-7, 1.2, "loses")["passed"]
    assert not _score(0.8, 1.2, "loses")["passed"]
    assert not _score(0.95, np.inf, "wins")["passed"]
    assert not _score(np.nan, np.inf, "loses")["passed"]
    assert not _score(1.0, 0.9, "loses")["passed"]


def test_timings_include_initial_solve():
    rows = []
    for rep, scale in enumerate((1, 4, 3), 1):
        for i, cost in enumerate((10, 3, 5)):
            rows.append(
                {
                    "series": "small-00",
                    "index": i,
                    "method": "baseline",
                    "repeat": rep,
                    "cpu_ns": scale * cost * 1_000_000,
                    "passed": True,
                    "violation": 0,
                    "correct": True,
                    "ratio": 1,
                }
            )
    (row,) = timing_stats(rows)
    assert row["charged_ms"] == 27
    assert row["child_ms"] == 12
    assert row["seed_ms"] == 30
    assert row["all_per_call_ms"] == 18
    assert row["speedup"] == 1.0


def test_blind_baseline_smoke():
    DATA.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=DATA) as tmp:
        root = Path(tmp)
        build(root, counts={"nasty": (1, 1)})
        freeze(root)
        (report,) = exam("baseline", root=root, repeats=1)
        assert report["calls"] == 2 and report["failures"] == 0
        with (root / "baseline.csv").open() as f:
            rows = list(csv.DictReader(f))
        assert len(rows) == 2 and all(int(row["steps"]) > 0 for row in rows)
        assert all(float(row["ratio"]) >= 1 for row in rows)
        assert all(row["verdict"] in ("wins", "loses") for row in rows)
        inputs = root / "inputs/nasty-00.npz"
        inputs.write_bytes(inputs.read_bytes() + b"changed")
        with pytest.raises(ValueError, match="frozen benchmark"):
            exam("baseline", root=root, repeats=1, output=root / "second.csv")


def test_compressed_endpoints_and_fresh_seed():
    DATA.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=DATA) as tmp:
        root = Path(tmp)
        build(root, seed=13, counts={"h12": (1, 1)})
        freeze(root)
        (report,) = exam("baseline", root=root, repeats=1)
        assert report["calls"] == 2 and not report["failures"]
        assert check_results(root, root / "baseline.csv.gz") == [report]
        with gzip.open(root / "baseline.csv.gz", "rt") as f:
            rows = list(csv.DictReader(f))
        assert len(rows) == 2
        for row in rows:
            assert (int(row["seed"]), int(row["height"]), int(row["serial"])) == (13, 12, 0)
            assert float(row["lo"]) <= float(row["C"]) * (1 + 1e-7)
            assert float(row["hi"]) >= float(row["C"]) * (1 - 1e-7)

        with (root / "baseline.csv.gz").open("ab") as f:
            f.write(b"bad")
        with pytest.raises(ValueError, match="digest"):
            check_results(root, root / "baseline.csv.gz")
