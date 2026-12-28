"""Opt in to exact fourth-moment contractions for selected Green columns.

Start with Green.prepare(base, sites=...) and pass that cache to with_quartic.
All methods of Green remain available. Only the per-bucket stress data change.
This is an exact polynomial identity evaluated with outward-rounded Arb balls.
The default Green implementation uses much less storage.
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass, replace
from math import comb
from operator import index

from flint import arb as Ball
from flint import arb_mat as Mat

from .general import Dof
from .green import Green, _column, _dot, _nonnegative
from .model import select
from .precision import workprec
from .verified import Uncertified


def gram_entries(s: int, bins: int = 1) -> int:
    """Number of Arb entries in the retained Grams for s eligible free DOFs."""
    s, bins = index(s), index(bins)
    if s < 0 or bins < 1:
        raise ValueError("need a nonnegative site count and at least one bucket")
    p = (s + 1) * (s + 2) // 2
    return bins * p * p


def grouped_entries(s: int, bins: int = 1) -> int:
    """Number of Arb coefficients after grouping identical quartic monomials."""
    s, bins = index(s), index(bins)
    if s < 0 or bins < 1:
        raise ValueError("need a nonnegative site count and at least one bucket")
    return bins * comb(s + 4, 4)


def _slot(i, j):
    """Rank an unordered pair of augmented column labels, including label 0."""
    if j < i:
        i, j = j, i
    return j * (j + 1) // 2 + i


@dataclass(slots=True)
class _Fourth:
    count: int
    moment: Ball

    def exclude(self, sample, delta):
        """Remove this tetrahedron at its updated displacement and return vm²."""
        q = sample.a + 2 * _dot(sample.Hu, delta) + _dot(delta, sample.H * delta)
        self.moment -= q * q
        self.count -= 1
        return q

    def enclose(self, project=False):
        # There is no uncomputed remainder to project.
        if self.count < 0:
            raise Uncertified("bad sample count")
        value = Ball(0) if not self.count else _nonnegative(self.moment)
        return value, value


@dataclass(frozen=True, slots=True)
class _Bucket:
    count: int
    gram: Mat

    @classmethod
    def prepare(cls, samples, responses):
        n = len(responses[0])
        pairs = [(i, j) for j in range(n) for i in range(j + 1)]
        coefficients = Mat(len(samples), len(pairs))
        zero = [0] * n
        for e, sample in enumerate(samples):
            # R_e consists of the anchor field and all selected local responses.
            # For t = (1, w), vm_e² = t' B_e t = c_e' pack(t t').
            R = Mat([zero if i is None else responses[i] for i in sample.ids])
            B = R.transpose() * (sample.H * R)
            for slot, (i, j) in enumerate(pairs):
                coefficients[e, slot] = B[i, j] if i == j else B[i, j] + B[j, i]
        return cls(len(samples), coefficients.transpose() * coefficients)

    def grouped(self, s):
        """Merge terms with the same sorted four labels, as in Quartic.lean."""
        pairs = [(i, j) for j in range(s + 1) for i in range(j + 1)]
        coeff = [Ball(0)] * grouped_entries(s)
        for a, (x, last) in enumerate(pairs):
            offset = comb(last + 3, 4)
            for b in range(a + 1):
                # The largest label in pairs[b] is <= last.
                i, j, k = sorted((x, *pairs[b]))
                slot = offset + comb(k + 2, 3) + comb(j + 1, 2) + i
                value = self.gram[a, b]
                if b != a:
                    value += self.gram[b, a]
                coeff[slot] = coeff[slot] + value
        return _Grouped(self.count, tuple(coeff))

    def restrict(self, columns, w):
        # The order of touched sites is independent of the preparation order.
        # No length-s vector or scan of the full Gram is needed here.
        labels = [0, *(j + 1 for j in columns)]
        values = [Ball(1), *w.entries()]
        slots, monomials = [], []
        for j, label in enumerate(labels):
            for i in range(j + 1):
                slots.append(_slot(labels[i], label))
                monomials.append(values[i] * values[j])
        z = _column(monomials)
        block = select(self.gram, slots, slots)
        return _Fourth(self.count, _dot(z, block * z))


@dataclass(frozen=True, slots=True)
class _Grouped:
    count: int
    coefficients: tuple

    def restrict(self, columns, w):
        # Increasing labels are needed only among the k touched coordinates.
        terms = sorted(zip(columns, w.entries(), strict=True))
        labels = [0, *(c + 1 for c, _ in terms)]
        values = [Ball(1), *(v for _, v in terms)]
        second = [comb(j + 1, 2) for j in labels]
        third = [comb(k + 2, 3) for k in labels]
        # For i <= j <= k <= l the zero-based rank in colexicographic order
        # is i + C(j+1,2) + C(k+2,3) + C(l+3,4). Factor out common products.
        coeff = self.coefficients
        total = Ball(0)
        for last, label in enumerate(labels):
            fourth = comb(label + 3, 4)
            cubic = Ball(0)
            for k in range(last + 1):
                offset = fourth + third[k]
                quadratic = Ball(0)
                for j in range(k + 1):
                    start = offset + second[j]
                    linear = Ball(0)
                    for i in range(j + 1):
                        linear += coeff[start + labels[i]] * values[i]
                    quadratic += linear * values[j]
                cubic += quadratic * values[k]
            total += cubic * values[last]
        return _Fourth(self.count, total)


def with_quartic(
    green: Green,
    *,
    sites: Iterable[Dof] | None = None,
    grouped: bool = True,
    max_entries: int | None = 2_000_000,
) -> Green:
    """Replace Green's projected stress data with exact quartic contractions.

    Both caches share element data and are to be treated as read-only. By
    default all prepared sites and response arrays are reused. Passing sites
    restricts the new cache to a chosen subset of old free DOFs and copies
    just those response columns without another equilibrium solve.

    For s selected sites put p = (s+1)(s+2)/2. Preparation computes an
    intermediate Gram containing p² Arb entries for each bucket.
    Grouping retains C(s+4,4) coefficients per bucket. Pass grouped=False to
    retain and contract the full Gram. For a query touching k old free DOFs,
    replace s by k in these entry counts to get its per-bucket reads.
    Removed and new elements still use individual stress evaluations.

    Use gram_entries before preparing a large cache. The optional allocation
    guard counts the full Grams even when grouping, excluding scratch space.
    Set max_entries=None to waive it or pass a different limit explicitly.
    """
    if sites is not None:
        sites = tuple(sites)
        if len(set(sites)) != len(sites) or any(d not in green.columns for d in sites):
            raise ValueError("select distinct prepared free DOFs")
    s = len(green.columns) if sites is None else len(sites)
    size = gram_entries(s, len(green.buckets))
    if max_entries is not None and size > index(max_entries):
        raise ValueError(f"quartic Grams require {size} entries, exceeding max_entries")
    with workprec(green.bits):
        if sites is not None:
            selected = [green.columns[d] for d in sites]
            green = replace(
                green,
                columns={d: j for j, d in enumerate(sites)},
                G=select(green.G, range(green.G.nrows()), selected),
                rows=select(green.rows, range(green.rows.nrows()), selected),
            )
        responses = [
            [u, *row] for u, row in zip(green.u, green.G.tolist(), strict=True)
        ]
        groups = [[] for _ in green.buckets]
        for sample in green.samples:
            groups[sample.bucket].append(sample)
        buckets = []
        for samples in groups:
            bucket = _Bucket.prepare(samples, responses)
            buckets.append(bucket.grouped(s) if grouped else bucket)
            del bucket
        return replace(green, buckets=tuple(buckets))
