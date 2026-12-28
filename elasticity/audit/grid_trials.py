"""Replay the 9,216 signed trial summaries or regenerate and scatter all fields.

Default mode needs only the standard library and checks the compact audit log.
Use --run for independent evaluation on newly regenerated trial vectors.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import ctypes as ct
import gzip
import hashlib
import itertools
import json
import os
import platform
import re
import subprocess
import sys
import tempfile
import time
from collections import Counter, defaultdict
from fractions import Fraction
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRATCH = ROOT / ".work/grid-trials"
SOURCE = ROOT / "results/one-hole-full.jsonl.gz"
MARGINS = ROOT / "results/patch-margins.json"
CPP = ROOT / "audit/grid_trials.cpp"
LOG = ROOT / "audit/grid_trials.jsonl.gz"
REPORT = ROOT / "audit/grid_trials.json"
BITS = 288
D = 1 << BITS
COUNT = 32 * 8 * 6 * 6
N = 32 * 9 * 7 * 3
WIDTH = 40
NAMES = ("residual", "work", "tip", "mid", "moment")
DENOM = (60 * D, 20 * D, D, D, 4 * D**4 * 1000**4)
MATCH = (1 << len(NAMES)) - 1
SOURCES = (
    "audit/grid_trials.py",
    "audit/grid_trials.cpp",
    "editbounds/refine.py",
    "editbounds/model.py",
    "editbounds/reference.py",
    "scripts/one_hole.py",
    "certificates/CutResult.lean",
    "certificates/LargeBeam.lean",
    "certificates/BeamGrid.lean",
    "certificates/BeamRecords.lean",
    "LocalEdit/CubeIdentity.lean",
    "LocalEdit/CubeData.lean",
    "LocalEdit/Stress.lean",
    "LocalEdit/ResidualField.lean",
    "results/one-hole-full.json",
    "results/one-hole-full.jsonl.gz",
    "results/patch-margins.json",
)


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(buf):
    return hashlib.sha256(buf).hexdigest()


def sources():
    return {s: digest((ROOT / s).read_bytes()) for s in SOURCES}


def measurements(row):
    return tuple(map(Fraction, (row["residual"], *row["center"], row["moment"])))


def integers(row):
    out = []
    for z, d in zip(measurements(row), DENOM, strict=True):
        a, r = divmod(z.numerator * d, z.denominator)
        require(r == 0, ("off grid", row["i"]))
        out.append(a)
    require(out[0] >= 0 and out[4] >= 4 * D**4, ("invalid residual/moment", row["i"]))
    return out


def fingerprint(i, nums):
    return digest(" ".join(map(str, (i, *nums))).encode("ascii"))


def check_paths():
    """Cross-check the edge table against all lexicographic permutations."""
    cubes = (ROOT / "LocalEdit/CubeData.lean").read_text()
    low, high = [], []
    for path in itertools.permutations(range(3)):
        next_vertex = 0
        tail, head = [0] * 3, [0] * 3
        for axis in path:
            tail[axis] = next_vertex
            next_vertex += 4 >> axis
            head[axis] = next_vertex
        low.extend(tail)
        high.extend(head)
    for name, want in (("low", low), ("high", high)):
        body = cubes.split(f"def {name} :", 1)[1].split("!![", 1)[1].split("]", 1)[0]
        require(list(map(int, re.findall(r"-?[0-9]+", body))) == want, name)


def archived(hashes):
    check_paths()
    name = str(SOURCE.relative_to(ROOT))
    full = json.loads((ROOT / "results/one-hole-full.json").read_text())
    ranking = json.loads(MARGINS.read_text())
    require(full["count"] == ranking["rows"] == COUNT, "coverage")
    require(full["bits"] == BITS and full["mesh"] == [32, 8, 6], "mesh")
    require(full["sha256"] == hashes[name] == ranking["sources"][name], "archive hash")
    with gzip.open(SOURCE, "rt") as f:
        rows = [json.loads(line) for line in f]
    require(len(rows) == COUNT, len(rows))
    for i, row in enumerate(rows):
        require(row["i"] == i and row["bits"] == BITS and len(row["center"]) == 3, i)
    return rows


def receipts(path, rows):
    """Read the constructor literals themselves in hash-checked Lean sources."""
    expected = json.loads(MARGINS.read_text())["batches"]
    require(len(expected) == 72, "expected 72 batches")
    n = 0
    for batch in expected:
        require(batch["first"] == n and batch["module"] == f"PatchData{n}", n)
        raw = (path / (batch["module"] + ".lean")).read_bytes()
        require(digest(raw) == batch["sha256"], batch["module"])
        for line in raw.decode().splitlines():
            if not line.startswith("⟨⟨"):
                continue
            # The generator uses only int literals, list syntax and constructor
            # brackets on these lines. Parsing as JSON avoids evaluating code.
            a, b = json.loads(line.rstrip(",").replace("⟨", "[").replace("⟩", "]"))
            c, load, rho, core, _, _ = b
            require(a[0] == n and c == 122305904640 and load == [11, 20], n)
            saved = (rho, *(part[1] for part in core))
            require(all(q > 0 for _, q in saved), n)
            require(tuple(Fraction(p, q) for p, q in saved) == measurements(rows[n]), n)
            n += 1
        require(n == batch["past"], n)
    require(n == COUNT, n)
    print("Lean source rows matched", n, flush=True)
    return n


def bind(lib):
    fn = ct.CDLL(str(lib)).check_trial
    fn.argtypes = [ct.c_char_p, ct.c_size_t, ct.c_int, ct.c_char_p, ct.c_size_t]
    fn.restype = ct.c_int
    out = ct.create_string_buffer(4096)

    def scatter(raw, cut):
        status = fn(raw, len(raw), cut, out, len(out))
        require(status == 0, ("GMP evaluator", cut, status))
        nums = list(map(int, out.value.split()))
        require(len(nums) == 5, cut)
        return nums

    return scatter


def worker(cpu, subset, lib):
    if cpu is not None:
        os.sched_setaffinity(0, {cpu})
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(ROOT))
    from threadpoolctl import threadpool_info, threadpool_limits

    from editbounds.refine import Mesh, Refiner

    class Capture(Refiner):
        def exact_moment(self, v, scale, omitted, physical, cap):
            require(omitted == (self.cut,) and not physical and not cap, self.cut)
            require(len(v) == N and scale == D and self.raw is None, self.cut)
            self.raw = b"".join(x.to_bytes(WIDTH, "little", signed=True) for x in v)
            # The original moment routine is deliberately skipped. The object
            # returned by solve is used only to check the refinement step count.
            return 0

    scatter = bind(lib)
    zero = scatter(bytes(N * WIDTH), 0)
    require(zero == [33 * D, 0, 0, 0, 4 * D**4], "zero test")
    # A signed unit z displacement at the loaded corner excites just six paths.
    # Their last steps give two normal (q^2=16) and four shear (q^2=9) terms.
    corner = bytes((N - 1) * WIDTH) + (-D).to_bytes(WIDTH, "little", signed=True)
    for cut, fourth in ((0, 68), (COUNT - 1, 59), (COUNT - 6, 52)):
        p = scatter(corner, cut)
        require(
            p[1:] == [5 * D, 0, 0, 4 * D**4 * (fourth * 1000**4 + 1)],
            ("corner test", cut),
        )
    entries = []
    gen_ns = gmp_ns = 0
    with threadpool_limits(limits=1):
        threads = threadpool_info()
        require(all(t["num_threads"] == 1 for t in threads), "thread limit")
        solver = Capture(Mesh(32, 8, 6))
        for row in subset:
            i = row["i"]
            solver.raw, solver.cut = None, i
            begin = time.process_time_ns()
            ref = solver.solve(holes=(i,), bits=BITS)
            mid = time.process_time_ns()
            raw = solver.raw
            nums = scatter(raw, i)
            end = time.process_time_ns()
            gen_ns += mid - begin
            gmp_ns += end - mid
            require(
                ref.steps == row["steps"], ("step count", i, ref.steps, row["steps"])
            )
            good = sum(
                (a == b) << j
                for j, (a, b) in enumerate(zip(nums, integers(row), strict=True))
            )
            if good != MATCH:
                bad = [name for j, name in enumerate(NAMES) if not (good >> j) & 1]
                raise ArithmeticError((i, bad, digest(raw), nums, integers(row)))
            entries.append(
                {
                    "i": i,
                    "steps": ref.steps,
                    "field": digest(raw),
                    "five": fingerprint(i, nums),
                    "matched": good,
                }
            )
            if len(entries) % 384 == 0:
                print("cpu", cpu, "cases", len(entries), "of", len(subset), flush=True)
    return entries, {
        "cpu": cpu,
        "cases": len(entries),
        "generation_cpu_ns": gen_ns,
        "gmp_cpu_ns": gmp_ns,
        "threads": [
            {
                k: t.get(k)
                for k in ("internal_api", "num_threads", "version", "architecture")
            }
            for t in threads
        ],
    }


def compute(subset, cpus):
    for env in (
        "OPENBLAS_NUM_THREADS",
        "OMP_NUM_THREADS",
        "MKL_NUM_THREADS",
        "BLIS_NUM_THREADS",
        "VECLIB_MAXIMUM_THREADS",
        "NUMEXPR_NUM_THREADS",
    ):
        os.environ[env] = "1"
    SCRATCH.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(dir=SCRATCH) as temp:
        lib = Path(temp) / "grid.so"
        command = [
            "g++",
            "-std=c++17",
            "-O3",
            "-Wall",
            "-Wextra",
            "-fPIC",
            "-shared",
            str(CPP),
            "-lgmpxx",
            "-lgmp",
            "-o",
            str(lib),
        ]
        subprocess.run(command, check=True)
        start = time.perf_counter_ns()
        if len(cpus) == 1:
            outputs = [worker(cpus[0], subset, lib)]
        else:
            with concurrent.futures.ProcessPoolExecutor(max_workers=len(cpus)) as pool:
                jobs = [
                    pool.submit(worker, c, subset[j :: len(cpus)], lib)
                    for j, c in enumerate(cpus)
                ]
                outputs = [job.result() for job in jobs]
        elapsed = time.perf_counter_ns() - start
    rows = sorted((item for part, _ in outputs for item in part), key=lambda r: r["i"])
    return rows, {"wall_ns": elapsed, "workers": [w for _, w in outputs]}


def validate(records, archive):
    require(len(records) == COUNT, len(records))
    by_field, steps = defaultdict(list), Counter()
    field_hashes = bytearray()
    for i, item in enumerate(records):
        require(item["i"] == i and item["matched"] == MATCH, ("coverage", i))
        require(item["steps"] == archive[i]["steps"], ("steps", i))
        h = item["field"]
        require(re.fullmatch("[0-9a-f]{64}", h), ("hash", i))
        require(item["five"] == fingerprint(i, integers(archive[i])), ("premises", i))
        by_field[h].append(i)
        field_hashes.extend(bytes.fromhex(h))
        steps[item["steps"]] += 1
    groups = [v for v in by_field.values() if len(v) > 1]
    return {
        "rows": COUNT,
        "identities": COUNT * 5,
        "matches": {k: COUNT for k in NAMES},
        "field_chain_sha256": digest(field_hashes),
        "distinct_fields": len(by_field),
        "duplicated_groups": groups,
        "step_counts": {str(k): n for k, n in steps.items()},
    }


def read_stored(hashes, archive):
    report = json.loads(REPORT.read_text())
    require(report["sources"] == hashes, "source drift")
    data = LOG.read_bytes()
    require(digest(data) == report["log_sha256"], "stored log digest")
    records = [json.loads(x) for x in gzip.decompress(data).splitlines()]
    result = validate(records, archive)
    require(result == report["audit"], "audit summary")
    require(
        report["bits"] == BITS and report["free_coordinates"] == N, "field dimensions"
    )
    require(
        report["bytes_per_integer"] == WIDTH
        and report["lean_source_rows_compared"] == COUNT,
        "audit dimensions",
    )
    require(report["denominators"] == list(map(str, DENOM)), "measurement scales")
    print(
        "Stored log matched",
        result["identities"],
        "archived values across",
        result["rows"],
        "cuts. Field vectors require --run.",
        flush=True,
    )
    return records


def record(rows, hashes, archive, timing, mapped):
    from importlib.metadata import version

    result = validate(rows, archive)
    data = "".join(json.dumps(row, separators=(",", ":")) + "\n" for row in rows)
    packed = gzip.compress(data.encode(), compresslevel=9, mtime=0)
    report = {
        "sources": hashes,
        "bits": BITS,
        "free_coordinates": N,
        "bytes_per_integer": WIDTH,
        "denominators": list(map(str, DENOM)),
        "log_sha256": digest(packed),
        "audit": result,
        "lean_source_rows_compared": mapped,
        "run": timing,
        "python": platform.python_version(),
        "packages": {
            k: version(k) for k in ("numpy", "scipy", "python-flint", "threadpoolctl")
        },
        "compiler": subprocess.check_output(
            ["g++", "--version"], text=True
        ).splitlines()[0],
    }
    LOG.write_bytes(packed)
    REPORT.write_text(json.dumps(report, indent=2) + "\n")
    print("Archived field chain", result["field_chain_sha256"], flush=True)
    read_stored(hashes, archive)


def numbers(spec):
    a = [int(x) for x in spec.split(",")]
    require(a and len(set(a)) == len(a), "use distinct entries")
    return sorted(a)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "--check", action="store_true", help="check stored summaries only (default)"
    )
    p.add_argument(
        "--run", action="store_true", help="regenerate and check all trial fields"
    )
    p.add_argument(
        "--ids", type=numbers, help="regenerate only these comma-separated cut ids"
    )
    p.add_argument("--cpus", type=numbers, help="one pinned worker per listed CPU")
    p.add_argument(
        "--receipts", type=Path, help="also parse all generated PatchData*.lean files"
    )
    p.add_argument(
        "--record", action="store_true", help="first publication of the full log"
    )
    args = p.parse_args()
    if args.check:
        require(
            not (args.run or args.ids or args.cpus or args.record),
            "choose --check or regeneration",
        )
    if args.record:
        require(
            args.run and not args.ids and args.receipts,
            "full run with --receipts required",
        )
        require(
            not LOG.exists() and not REPORT.exists(), "published logs are read-only"
        )
    hashes = sources()
    archive = archived(hashes)
    mapped = receipts(args.receipts, archive) if args.receipts else 0
    stored = None
    if not args.record and (REPORT.exists() or not (args.run or args.ids)):
        stored = read_stored(hashes, archive)
    if not (args.run or args.ids):
        return
    cpus = args.cpus or [None]
    if args.cpus:
        require(set(args.cpus) <= os.sched_getaffinity(0), "requested CPUs unavailable")
    ids = args.ids or list(range(COUNT))
    require(
        0 <= min(ids) <= max(ids) < COUNT and len(cpus) <= len(ids), "cut/CPU range"
    )
    rows, timing = compute([archive[i] for i in ids], cpus)
    require([row["i"] for row in rows] == ids, "case coverage")
    require(hashes == sources(), "source changed during run")
    if stored:
        for row in rows:
            require(
                row == stored[row["i"]], ("regenerated field digest drift", row["i"])
            )
    print(
        "Passed",
        len(rows) * 5,
        "fresh exact comparisons on",
        len(rows),
        "fields",
        "in",
        round(timing["wall_ns"] / 1e9, 3),
        "wall seconds",
        flush=True,
    )
    if len(rows) <= 16:
        for row in rows:
            print(json.dumps(row))
    if args.record:
        record(rows, hashes, archive, timing, mapped)


if __name__ == "__main__":
    main()
