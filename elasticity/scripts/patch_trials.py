"""Measure the expanding-patch search in fresh processes. No control files.

Example:
  python -m scripts.patch_trials --folder .work/patch-runs --cpu 2

One archive of the inputs and intermediate bounds is kept. The exact
transcripts of the other runs are required to have the same digest.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import os
import resource
import subprocess
import sys
import time
from collections import Counter
from pathlib import Path

from threadpoolctl import threadpool_limits

from editbounds.expanding import Expanding, _system
from editbounds.model import Mesh, Q
from editbounds.patch_search import screen, select
from editbounds.ranking import Limit

MESH = Mesh(32, 8, 6)
COUNT = 6 * MESH.nc
LIMITS = (Limit(0, Q(256687, 100000)), Limit(1, Q(734288, 100000), absolute=True))
SIDES = (2, 3, 4)
ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = "patch-cuts.jsonl.gz"
RECORD = "patch-runs.json"


def require(x, reason):
    if not x:
        raise ArithmeticError(reason)


def now():
    return time.process_time_ns(), time.perf_counter_ns()


def elapsed(start, finish):
    return dict(cpu_ns=finish[0] - start[0], wall_ns=finish[1] - start[1])


def sha(f):
    with f.open("rb") as inp:
        return hashlib.file_digest(inp, "sha256").hexdigest()


def packbox(box):
    return dict(lo=list(map(str, box.lo)), hi=list(map(str, box.hi)))


def record(r):
    obj = {"cut": r.cut, "side": r.side}
    for k in ("work", "stress", "moment"):
        obj[k] = list(map(str, getattr(r, k)))
    for k in ("radius", "dual", "center", "center_error", "qmax"):
        obj[k] = str(getattr(r, k))
    return obj


def transcript(boxes, out):
    for i, b in boxes.items():
        yield dict(i=i, **packbox(b))
    for v in out.visits:
        yield record(v)


def measure(number, folder):
    with threadpool_limits(limits=1):
        t0 = now()
        p = Expanding.prepare(MESH)
        t1 = now()
        first = screen(p)
        t2 = now()
        out = select(first, SIDES, LIMITS, p.refine)
        t3 = now()
        require(out.unique is not None, "overlap remains")
        info = dict(
            affinity=sorted(os.sched_getaffinity(0)),
            setup=elapsed(t0, t1),
            scan=elapsed(t1, t2),
            selection=elapsed(t2, t3),
            total=elapsed(t0, t3),
            max_rss_kib=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
            ids=len(first),
            winner=out.unique,
            visits=dict(Counter(t.side for t in out.visits)),
            distinct=len({t.cut for t in out.visits}),
            cache=_system.cache_info()._asdict(),
        )
        digest = hashlib.sha256()
        stream = (
            gzip.open(folder / ARCHIVE, "wb", compresslevel=6) if number == 0 else None
        )
        try:
            for row in transcript(first, out):
                raw = (json.dumps(row, separators=(",", ":")) + "\n").encode()
                digest.update(raw)
                if stream:
                    stream.write(raw)
        finally:
            if stream:
                stream.close()
        return dict(**info, trace_sha256=digest.hexdigest())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path, default=ROOT / ".work/patch-runs")
    parser.add_argument("--cpu", type=int, default=min(os.sched_getaffinity(0)))
    parser.add_argument("--repeats", type=int, default=3)
    parser.add_argument("--child", type=int, help=argparse.SUPPRESS)
    args = parser.parse_args()
    target = args.folder.resolve()
    if args.child is not None:
        os.sched_setaffinity(0, {args.cpu})
        print(json.dumps(measure(args.child, target)))
        return
    if args.repeats < 1 or args.cpu not in os.sched_getaffinity(0):
        parser.error("use a positive repeat count and an available logical CPU")
    target.mkdir(parents=True, exist_ok=True)
    runs = []
    env = {
        **os.environ,
        "OMP_NUM_THREADS": "1",
        "OPENBLAS_NUM_THREADS": "1",
        "MKL_NUM_THREADS": "1",
    }
    for i in range(args.repeats):
        raw = subprocess.check_output(
            [
                sys.executable,
                "-m",
                "scripts.patch_trials",
                "--child",
                str(i),
                "--cpu",
                str(args.cpu),
                "--folder",
                str(target),
            ],
            text=True,
            cwd=ROOT,
            env=env,
        )
        run = json.loads(raw)
        runs.append(run)
        require(run["trace_sha256"] == runs[0]["trace_sha256"], "different transcripts")
        print(i, run["winner"], run["visits"], run["total"], flush=True)
    sources = [
        Path(__file__),
        *(
            ROOT / "editbounds" / (f + ".py")
            for f in (
                "expanding",
                "patch_search",
                "taylor",
                "gradient",
                "quick",
                "patch",
                "ranking",
                "model",
                "precision",
                "verified",
                "singular",
                "binary",
            )
        ),
    ]
    summary = dict(
        count=COUNT,
        sides=SIDES,
        work=str(LIMITS[0].cap),
        absolute_tip=str(LIMITS[1].cap),
        runs=runs,
        sha256=sha(target / ARCHIVE),
        sources={str(f.relative_to(ROOT)): sha(f) for f in sources},
    )
    (target / RECORD).write_text(json.dumps(summary, indent=2) + "\n")


if __name__ == "__main__":
    main()
