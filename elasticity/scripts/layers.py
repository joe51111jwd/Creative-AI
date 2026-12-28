"""Exact continuous control on a restricted 3D uniaxial problem.

For the model, formulas and scope see continuum.md. Each proposed tip edit
updates a stack of prefix sums. Independent checks use freshly assembled,
fully integrated 3D Q1 solves and analytic integration of the true fields.
Only python-flint is required. No global solves are made by LayerStack.
"""

from __future__ import annotations

import argparse
import gzip
import json
import math
import random
import statistics
import time
from collections import Counter
from dataclasses import dataclass
from fractions import Fraction
from functools import lru_cache
from hashlib import sha256
from itertools import product
from pathlib import Path

import flint
from flint import fmpq as Q
from flint import fmpq_mat as Mat

ROOT = Path(__file__).resolve().parents[1]
SEED = 2026122923
COUNT = 1024
NAMES = ("compliance", "tip", "mean", "smooth")
INITIAL = tuple((16, e) for e in (2, 3, 5, 6, 2, 4, 3, 5))
EPS4 = Q(1, 10**12)
SCALE = 2**160


def require(test, msg):
    if not test:
        raise ArithmeticError(msg)


def roots(x, order):
    """A dyadic outward interval by integer powers, with exact hits retained."""
    require(order in (2, 4) and x >= 0, "root input")
    t = int(x.p) * SCALE**order
    d = int(x.q)
    j = math.isqrt(t // d)
    if order == 4:
        j = math.isqrt(j)
    k = j + int(j**order * d != t)
    require(j**order * d <= t <= k**order * d, "root rounding")
    return Q(j, SCALE), Q(k, SCALE)


@dataclass(frozen=True)
class Prefix:
    length: Q = Q(0)
    work: Q = Q(0)
    tip: Q = Q(0)
    gap: Q = Q(0)
    trial4: Q = EPS4
    center4: Q = EPS4
    bound: Q = Q(0)

    def append(self, cell):
        b, k = cell
        if type(b) is not int or type(k) is not int or b < 1 or k < 1:
            raise ValueError("positive integer width and material codes")
        h, modulus = Q(b, 256), Q(k, 2)
        stress = 2 - self.length - h / 2
        return Prefix(
            self.length + h,
            self.work + h * stress**2 / modulus,
            self.tip + h * stress / modulus,
            self.gap + h**3 / (12 * modulus),
            self.trial4 + 2 * stress**4,
            self.center4 + (stress - h / 8) ** 4 + (stress + h / 8) ** 4,
            max(self.bound, 3 * modulus / h),
        )

    def discrete(self):
        mean = (self.work + (self.length - 2) * self.tip) / self.length
        return self.work, self.tip, mean, self.trial4

    def bounds(self):
        w, p, g, _ = self.discrete()
        lo, hi = roots(self.center4, 4)
        radius = roots(self.bound * self.gap / 4, 2)[1]
        return (
            (w, w + self.gap),
            (p, p),
            (g, g + self.gap / self.length),
            (max(Q(0), lo - radius), hi + radius),
        )


class LayerStack:
    """Push, pop or move the last boundary of a nonempty layered bar."""

    def __init__(self, cells):
        self.prefix = [Prefix()]
        self.cells = []
        for c in cells:
            entry = self.prefix[-1].append(c)
            self.cells.append(tuple(c))
            self.prefix.append(entry)
        if not self.cells:
            raise ValueError("a body is required")

    def apply(self, kind, cell):
        if kind == "add":
            entry = self.prefix[-1].append(cell)
            self.cells.append(tuple(cell))
            self.prefix.append(entry)
        elif kind == "remove":
            if len(self.cells) == 1 or cell is not None:
                raise ValueError("invalid layer removal")
            self.cells.pop()
            self.prefix.pop()
        elif kind == "move":
            if cell[1] != self.cells[-1][1]:
                raise ValueError("a move preserves material")
            entry = self.prefix[-2].append(cell)
            self.cells[-1] = tuple(cell)
            self.prefix[-1] = entry
        else:
            raise ValueError("unknown operation")
        return self.prefix[-1].bounds()


def proposals(count):
    rng = random.Random(SEED)
    cells = list(INITIAL)
    cases = []
    for _ in range(count):
        kind = rng.choice(
            ["move"] + ["add"] * (len(cells) < 16) + ["remove"] * (len(cells) > 5)
        )
        if kind == "remove":
            new = None
            cells.pop()
        elif kind == "move":
            b, k = cells[-1]
            new = (rng.choice([j for j in range(9, 28) if 0 < abs(j - b) <= 3]), k)
            cells[-1] = new
        else:
            new = (rng.randint(9, 27), rng.randint(1, 8))
            cells.append(new)
        cases.append((kind, new, tuple(cells)))
    return cases


def exact_continuum(cells):
    """Integrate u(x), work and the half-cell average stress exactly."""
    length = Q(sum(b for b, _ in cells), 256)
    x = Q(0)
    p = Q(0)
    integral = Q(0)
    fourth = EPS4
    for b, k in cells:
        right = x + Q(b, 256)
        mid = (x + right) / 2
        modulus = Q(k, 2)

        def displacement(s):
            return p + (2 * (s - x) - (s**2 - x**2) / 2) / modulus

        # Simpson is exact here because u_x is piecewise quadratic.
        integral += (right - x) * (p + 4 * displacement(mid) + displacement(right)) / 6
        p = displacement(right)
        for left, end in ((x, mid), (mid, right)):
            average = (2 * (end - left) - (end**2 - left**2) / 2) / (end - left)
            fourth += average**4
        x = right
    return integral + (2 - length) * p, p, integral / length, fourth


CORNERS = tuple(product((0, 1), repeat=3))


@lru_cache(maxsize=152)
def template(cell):
    """Exact products of trilinear shape gradients, integrated on the brick."""
    b, k = cell
    mu = Q(k, 4)
    side = (Q(b, 256), Q(1), Q(1))

    def integral(u, v, i, j):
        val = Q(1)
        for a, h in enumerate(side):
            if i == j == a:
                val *= (2 * u[a] - 1) * (2 * v[a] - 1) / h
            elif i == a:
                val *= Q(2 * u[a] - 1, 2)
            elif j == a:
                val *= Q(2 * v[a] - 1, 2)
            else:
                val *= h / (3 if u[a] == v[a] else 6)
        return val

    entries = []
    for p, u in enumerate(CORNERS):
        for q, v in enumerate(CORNERS):
            grad = [[integral(u, v, i, j) for j in range(3)] for i in range(3)]
            trace = sum(grad[i][i] for i in range(3))
            for a in range(3):
                for c in range(3):
                    z = mu * (grad[c][a] + (trace if a == c else 0))
                    if z:
                        entries.append((3 * p + a, 3 * q + c, z))
    return tuple(entries)


def global_q1(cells):
    """Full vector Q1 solve, independent of the uniaxial reduction."""
    n = 12 * len(cells)
    matrix = Mat(n, n)
    rhs = Mat(n, 1)
    length = Q(0)
    for j, cell in enumerate(cells):
        start = 12 * (j - 1)
        h = Q(cell[0], 256)
        length += h
        for i, k, x in template(cell):
            if i + start >= 0 and k + start >= 0:
                matrix[i + start, k + start] += x
        for i in range(start, start + 24, 3):
            if i >= 0:
                rhs[i, 0] += h / 8
    for i in range(n - 12, n, 3):
        rhs[i, 0] += (2 - length) / 4
    field = matrix.solve(rhs)
    require(matrix * field == rhs, "full residual")
    work = (field.transpose() * rhs)[0, 0]
    p = Q(0)
    average = Q(0)
    fourth = EPS4
    for j, (b, k) in enumerate(cells):
        v = field[12 * j, 0]
        for m in range(12):
            require(
                field[12 * j + m, 0] == (v if m % 3 == 0 else 0), "non-axial full field"
            )
        h = Q(b, 256)
        average += (p + v) * h / 2
        stress = Q(k, 2) * (v - p) / h
        fourth += 2 * stress**4
        p = v
    return work, p, average / length, fourth


def sequence(cases):
    body = LayerStack(INITIAL)
    out = []
    for kind, cell, _ in cases:
        box = body.apply(kind, cell)
        out.append((box, body.prefix[-1].discrete()))
    return out


def rebuild(cases):
    out = []
    for _, _, cells in cases:
        p = LayerStack(cells).prefix[-1]
        out.append((p.bounds(), p.discrete()))
    return out


def time_call(f, *args):
    t = time.monotonic_ns()
    c = time.process_time_ns()
    ans = f(*args)
    return ans, dict(cpu_ns=time.process_time_ns() - c, wall_ns=time.monotonic_ns() - t)


def outward(q, sgn):
    v = Fraction(int(q.p), int(q.q))
    f = float(v)
    if sgn * (Fraction(f) - v) < 0:
        f = math.nextafter(f, sgn * math.inf)
    ff = Fraction(f)
    return Q(ff.numerator, ff.denominator)


def contains(box, y, j):
    a, b = box
    return (0 <= a <= b and a**4 <= y <= b**4) if j == 3 else a <= y <= b


def run(count, repeats):
    cases = proposals(count)
    timings = []
    for i in range(repeats):
        time_set = {}
        for f in (sequence, rebuild) if i % 2 == 0 else (rebuild, sequence):
            current, t = time_call(f, cases)
            if f == sequence:
                local = current
            else:
                fresh = current
            time_set[f.__name__] = t
        require(local == fresh, "prefix mismatch")
        timings.append(time_set)

    template.cache_clear()
    full, t = time_call(lambda: [global_q1(cells) for _, _, cells in cases])
    checks = Counter()
    misses = []
    widths = {k: [] for k in NAMES}
    rows = []
    for i, ((kind, cell, cells), (box, trial), q1) in enumerate(
        zip(cases, local, full, strict=True)
    ):
        truth = exact_continuum(cells)
        require(trial == q1, ("discrete", i))
        for j, (name, y, (a, b)) in enumerate(zip(NAMES, truth, box, strict=True)):
            for method, interval in (
                ("raw", (a, b)),
                ("display", (outward(a, -1), outward(b, 1))),
            ):
                if not contains(interval, y, j):
                    misses.append([i, method, name])
            if trial[j] != y:
                checks[name] += 1
            widths[name].append(float(b - a) / (float(y) ** (0.25 if j == 3 else 1)))
        require(
            truth[0] == box[0][1]
            and truth[1] == box[1][0] == box[1][1]
            and truth[2] == box[2][1],
            ("attainment", i),
        )
        rows.append(
            dict(
                i=i,
                op=kind,
                cell=cell,
                trial=list(map(str, q1)),
                truth=list(map(str, truth)),
                bounds=[[str(a), str(b)] for a, b in box],
            )
        )

    def stats(v):
        return dict(
            median=statistics.median(v),
            p95=sorted(v)[math.ceil(0.95 * len(v)) - 1],
            maximum=max(v),
        )

    summary = dict(
        seed=SEED,
        rows=len(rows),
        distinct=len(set(c[2] for c in cases)),
        operations=dict(Counter(c[0] for c in cases)),
        equations=sum(12 * len(c[2]) for c in cases),
        minimum_dofs=min(12 * len(c[2]) for c in cases),
        maximum_dofs=max(12 * len(c[2]) for c in cases),
        q1_mismatches=0,
        continuous_misses=misses,
        q1_differs_from_continuum={k: checks[k] for k in NAMES},
        bounds_per_format=4 * count,
        root_bits=160,
        relative_width={k: stats(v) for k, v in widths.items()},
    )
    timing = dict(
        pairs=timings,
        exact_q1=t,
        ratios={
            key: statistics.median(
                t["rebuild"][key] / t["sequence"][key] for t in timings
            )
            for key in ("wall_ns", "cpu_ns")
        },
    )
    return rows, summary, timing


def main():
    p = argparse.ArgumentParser(description=__doc__)
    mode = p.add_mutually_exclusive_group()
    mode.add_argument("--pilot", type=int)
    mode.add_argument("--record", action="store_true")
    p.add_argument("--folder", type=Path, default=ROOT / "results")
    args = p.parse_args()
    archive = args.folder / "layers.jsonl.gz"
    manifest = args.folder / "layers.json"
    if args.record:
        args.folder.mkdir(parents=True, exist_ok=True)
        require(
            not archive.exists() and not manifest.exists(), "choose a fresh directory"
        )
    old = flint.ctx.threads
    flint.ctx.threads = 1
    try:
        rows, summary, timing = run(args.pilot or COUNT, 5 if args.record else 1)
    finally:
        flint.ctx.threads = old
    raw = "".join(json.dumps(x, separators=(",", ":")) + "\n" for x in rows).encode()
    info = dict(
        summary=summary,
        raw_sha256=sha256(raw).hexdigest(),
        generator_sha256=sha256(Path(__file__).read_bytes()).hexdigest(),
    )
    if args.record:
        archive.write_bytes(gzip.compress(raw, mtime=0))
        manifest.write_text(
            json.dumps(dict(**info, timing=timing, flint=flint.__version__), indent=2)
            + "\n"
        )
    elif args.pilot is None:
        saved = json.loads(manifest.read_text())
        require(
            all(saved[k] == v for k, v in info.items())
            and gzip.decompress(archive.read_bytes()) == raw,
            "archive mismatch",
        )
    print(json.dumps(summary, indent=2), flush=True)
    print("Timing", timing, flush=True)
    require(not summary["continuous_misses"], "continuous failure")


if __name__ == "__main__":
    main()
