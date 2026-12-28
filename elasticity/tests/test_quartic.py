"""Exact sparse-submatrix, grouping and changed-geometry tests."""

from dataclasses import replace
from fractions import Fraction
from itertools import combinations, product

import pytest
from flint import arb, arb_mat, ctx

from audit.general_check import contains, full
from editbounds import Green, Region, Tet, Uncertified
from editbounds.examples import beam_probes, beam_region, cap_region, with_cap
from editbounds.experiments import binary_box
from editbounds.model import ANCHOR, CAP_FORCE, Design, Mesh, Q
from editbounds.quartic import _Bucket, gram_entries, grouped_entries, with_quartic
from editbounds.reference import ExactFull, exact_misses


class TracedMatrix(arb_mat):
    """A copied submatrix has no trace attribute."""

    def __getitem__(self, key):
        if hasattr(self, "trace_reads"):
            self.trace_reads.append(key)
        return super().__getitem__(key)


class TracedCoefficients:
    def __init__(self, values):
        self.values = values
        self.trace_reads = []

    def __getitem__(self, key):
        self.trace_reads.append(key)
        return self.values[key]


def test_all_sparse_supports_and_read_counts():
    # Check every support of a synthetic integer polynomial. Include unsorted
    # supports, nonzero cross terms and negative multipliers. All sums fit in
    # 160 bits, so equality is required here, not just overlap.
    s = 6
    pairs = [(i, j) for j in range(s + 1) for i in range(j + 1)]
    quads = [
        (i, j, k, last)
        for last in range(s + 1)
        for k in range(last + 1)
        for j in range(k + 1)
        for i in range(j + 1)
    ]
    rows = [[(a * 23 + b * 13 + 5) % 19 - 9 for b in range(len(pairs))] for a in range(4)]
    gram = TracedMatrix(arb_mat(rows).transpose() * arb_mat(rows))
    direct = _Bucket(len(rows), gram)
    grouped = direct.grouped(s)
    spy = TracedCoefficients(grouped.coefficients)
    grouped = replace(grouped, coefficients=spy)
    with ctx.workprec(160):
        for k in range(s + 1):
            for cols in combinations(reversed(range(s)), k):
                labels = {0: 1, **{j + 1: (-1) ** j * (j + 2) for j in cols}}
                w = arb_mat(k, 1, [labels[j + 1] for j in cols])
                z = [labels.get(i, 0) * labels.get(j, 0) for i, j in pairs]
                truth = sum(
                    sum(c * t for c, t in zip(row, z, strict=True)) ** 2 for row in rows
                )
                gram.trace_reads = []
                spy.trace_reads = []
                assert direct.restrict(cols, w).moment == arb(truth)
                assert grouped.restrict(cols, w).moment == arb(truth)
                slots = [p for p, pair in enumerate(pairs) if all(j in labels for j in pair)]
                assert set(gram.trace_reads) == set(product(slots, repeat=2))
                assert len(gram.trace_reads) == gram_entries(k)
                assert spy.trace_reads == [
                    p for p, q in enumerate(quads) if all(j in labels for j in q)
                ]
                assert len(spy.trace_reads) == grouped_entries(k)


def test_sizes_and_allocation_guard():
    assert gram_entries(33) == 354025
    assert grouped_entries(33) == 66045
    assert grouped_entries(0, bins=4) == gram_entries(0, bins=4) == 4
    for f in (gram_entries, grouped_entries):
        with pytest.raises(ValueError):
            f(-1)
        with pytest.raises(ValueError):
            f(5, 0)
        with pytest.raises(TypeError):
            f(3.1)
    mesh = Mesh(2, 2, 2)
    g = Green.prepare(beam_region(mesh), sites=[], bins=3)
    with pytest.raises(ValueError, match="3 entries"):
        with_quartic(g, max_entries=2)
    cache = with_quartic(g, max_entries=3)
    assert cache.G is g.G and cache.samples is g.samples
    assert cache.buckets is not g.buckets
    assert cache.evaluate() == with_quartic(g, grouped=False, max_entries=None).evaluate()
    with pytest.raises(Uncertified, match="not prepared"):
        cache.evaluate([3])


def chosen(base, cell_ids):
    nodes = dict.fromkeys(v for j in cell_ids for v in base.cells[j].nodes)
    return [d for d in product(reversed(nodes), [1, 2, 0]) if d not in base.fixed]


def check(box, truth):
    assert not exact_misses(box, truth)
    assert not exact_misses(binary_box(box), truth)
    assert box.hi[-1] - box.lo[-1] < Q(1, 10**28)


@pytest.mark.parametrize("grouped", (True, False))
def test_new_nodes_and_refinement(grouped):
    mesh = Mesh(2, 2, 2)
    body = beam_region(mesh)
    holes = (3, 9)
    sites = [*chosen(body, holes), *product(mesh.trace, range(3))]
    green = Green.prepare(body, beam_probes(mesh), sites=sites, bins=3)
    q = with_quartic(green, grouped=grouped)
    ref = ExactFull(mesh)
    check(q.evaluate(), ref.solve())
    patch = cap_region(mesh, ANCHOR)
    truth = ref.solve(ANCHOR, holes)
    remaining = [i for i in range(len(body.cells)) if i not in holes]
    for near in ((), (2, 10, 21, 34), remaining):
        b = q.evaluate(holes, patch, refine=near)
        check(b, truth)
        assert q.evaluate(holes, patch, refine=near, project=True) == b
    check(q.evaluate(), ref.solve())
    with pytest.raises(ValueError):
        q.evaluate(holes, patch, refine=holes)


@pytest.mark.parametrize("grouped", (True, False))
def test_motion_and_retirement(grouped):
    mesh = Mesh(2, 2, 2)
    ref = ExactFull(mesh)
    base = with_cap(mesh, Design(157, (None,) * 4))
    holes = (3, 9)
    remove = (*holes, 6 * mesh.nc, 6 * mesh.nc + 1)
    g = Green.prepare(base, beam_probes(mesh), sites=chosen(base, remove), bins=2)
    cache = with_quartic(g, grouped=grouped)
    changed = cap_region(mesh, ANCHOR, include_load=False)
    check(cache.evaluate(remove, changed), ref.solve(ANCHOR, holes))
    with pytest.raises(ValueError, match="entire star"):
        cache.evaluate(holes, changed)
    with pytest.raises(ValueError, match="absent"):
        cache.evaluate(remove)
    loads = {(mesh.n // 3, i): -x for i, x in enumerate(CAP_FORCE)}
    dropped = cache.evaluate(remove, Region({}, (), loads=loads), refine=(0, 20, 47))
    check(dropped, ref.solve(None, holes))


def test_heterogeneous_material_and_load_increment():
    mesh = Mesh(2, 2, 2)
    body = beam_region(mesh)
    ids = (15, 29)
    cells = [Tet(body.cells[i].nodes, Fraction(5 + i, 8), Fraction(-i, 24)) for i in ids]
    nodes = {n for t in cells for n in t.nodes}
    fixed = {d for d in body.fixed if d[0] in nodes}
    load = {(mesh.loaded, 2): Fraction(1, 4)}
    patch = Region(body.coordinates, cells, fixed, load)
    sites = list(dict.fromkeys([*load, *chosen(body, ids)]))
    cache = with_quartic(Green.prepare(body, beam_probes(mesh), sites=sites))
    probes = [{(mesh.loaded, 1): -3, (mesh.node(1, 2, 1), 1): Fraction(2, 3)}]
    box = cache.evaluate(ids, patch, refine=[4, 10], extra=probes)
    left = Region(
        body.coordinates,
        [t for i, t in enumerate(body.cells) if i not in ids],
        body.fixed,
        body.loads,
    )
    contains(box, full([left, patch], [*beam_probes(mesh), *probes]))


def test_empty_and_singular():
    xyz = dict(enumerate([(0, 0, 0), (1, 0, 0), (0, 1, 0), (0, 0, 1)]))
    fixed = frozenset(product(range(3), range(3)))
    base = Region(xyz, [Tet(tuple(xyz))], fixed, {(3, 2): 1})
    cache = with_quartic(Green.prepare(base))
    empty = cache.evaluate([0], Region({}, [], loads={(3, 2): -1}))
    assert empty.lo[0] <= 0 <= empty.hi[0]
    assert empty.lo[1] <= Q(1, 1000) <= empty.hi[1]
    floating = Region(
        {("free", i): x for i, x in xyz.items()}, [Tet(tuple(("free", i) for i in xyz))]
    )
    with pytest.raises(Uncertified):
        cache.evaluate(patch=floating)


def test_subset_of_an_existing_cache():
    mesh = Mesh(2, 2, 2)
    body = beam_region(mesh)
    g = Green.prepare(body, beam_probes(mesh))
    sites = chosen(body, [3, 9])
    cache = with_quartic(g, sites=iter(sites))
    assert list(cache.columns) == sites
    assert len(g.columns) == mesh.n and cache.G.ncols() == len(sites)
    assert cache.G is not g.G and cache.samples is g.samples
    truth = ExactFull(mesh).solve(holes=[9, 3])
    check(cache.evaluate([9, 3]), truth)
    with pytest.raises(Uncertified, match="not prepared"):
        cache.evaluate([39])
    with pytest.raises(ValueError):
        with_quartic(cache, sites=[*sites, sites[0]])
    with pytest.raises(ValueError):
        with_quartic(cache, sites=[(mesh.loaded, 0)])
    check(with_quartic(g, sites=[]).evaluate(), ExactFull(mesh).solve())


@pytest.mark.parametrize("grouped", (False, True))
def test_scalar_supports_load_only_edits_and_exact_cancellation(grouped):
    # Six independent scalar restraints remove the rigid modes. A thin
    # tetrahedron with large bulk modulus exercises subtractive cancellation.
    xyz = {0: (0, 0, 0), 1: (1, 0, 0), 2: (0, 1, 0), 3: (0, 0, Fraction(1, 32))}
    fixed = {(0, 0), (0, 1), (0, 2), (1, 1), (1, 2), (2, 2)}
    force = {(3, 0): Fraction(2, 3), (1, 0): Fraction(-1, 4)}
    base = Region(xyz, [Tet(tuple(xyz), 1, 512)], fixed, force)
    rows = [{(2, 1): 1}, {(3, 2): -2, (0, 1): 1}]
    g = Green.prepare(base, rows, sites=reversed(force))
    cache = with_quartic(g, grouped=grouped)
    for delta in ({(3, 0): Fraction(1, 7)}, {d: -f for d, f in force.items()}):
        patch = Region({}, (), loads=delta)
        box = cache.evaluate(patch=patch)
        contains(box, full([base, patch], rows))
    assert box.lo[0] <= 0 <= box.hi[0]
    assert box.lo[-1] <= Q(1, 1000) <= box.hi[-1]
    assert box.hi[-1] - box.lo[-1] < Q(1, 10**20)


def test_benchmark_patterns_and_the_omitted_clamped_alias():
    from editbounds.experiments import EXACT_MESH
    from editbounds.model import TETS, UNIT, select
    from scripts.quartic_test import SEED, cases, catalog

    # Tets 3 and 5 have just the same final vertex free on the clamp.
    for i in (3, 5):
        assert TETS[i][-1] == 7 and max(TETS[i][:-1]) < 4
    free = range(9, 12)
    assert select(UNIT[3].K, free, free) == select(UNIT[5].K, free, free)
    assert select(UNIT[3].stress, range(6), free) == select(UNIT[5].stress, range(6), free)
    pool, eligible = catalog(EXACT_MESH)
    assert len(set(pool)) == len(pool) == 1146 and len(set(eligible)) == 33
    assert all(j % 6 != 5 for holes in pool for j in holes)
    sites, rows = cases(EXACT_MESH, 1024, SEED)
    assert (sites, rows) == cases(EXACT_MESH, 1024, SEED)
    assert set(sites) == set(eligible) and sites != eligible
    assert len({holes for _, holes, _ in rows}) == 256
    assert len({(holes, design) for _, holes, design in rows}) == 1024
    for invalid in (0, 5, 4 * len(pool) + 4):
        with pytest.raises(ValueError):
            cases(EXACT_MESH, invalid, SEED)


def test_independent_replay_counts_strict_pairs_and_checks_containment():
    from editbounds import Bounds
    from scripts.quartic_test import NAMES, encode, independent_replay

    rows = []
    for i, (target, left, right) in enumerate(((1, 1, 1), (2, 2, 3), (3, 3, 4), (3, 2, 3))):
        box = Bounds((Q(0), Q(0), Q(0), Q(left)), (Q(0), Q(0), Q(0), Q(right)))
        row = {"i": i, "truth": ["0", "0", "0", str(target**4)]}
        for name in NAMES:
            row[name] = encode(box, box.binary64(), {})
        rows.append(row)
    audit = independent_replay(rows)
    assert audit["pairs"] == 6 and audit["equal_stresses"] == 1
    for name in NAMES:
        assert audit[name]["strict_binary64_stress_orders"] == 3
        assert audit[name]["unresolved_unequal_pairs"] == 2
    rows[1]["truth"][-1] = "15"
    with pytest.raises(AssertionError, match="missed stress"):
        independent_replay(rows)
