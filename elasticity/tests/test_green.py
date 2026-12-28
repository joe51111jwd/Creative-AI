"""Adversarial checks for new nodes, dropped nodes, load changes and support."""
from fractions import Fraction
from itertools import product

import pytest
from flint import arb, ctx

from audit.general_check import contains, full
from editbounds import Green, Region, Tet, Uncertified
from editbounds.examples import beam_probes, beam_region, cap_region, with_cap
from editbounds.model import ANCHOR, CAP_FORCE, Q, Mesh, chain
from editbounds.reference import ExactFull, exact_misses


@pytest.fixture(scope="module")
def small():
    mesh = Mesh(2, 2, 2)
    body = beam_region(mesh)
    return mesh, body, ExactFull(mesh), Green.prepare(body, beam_probes(mesh), bins=3)


def test_sites_and_refinement(small):
    mesh, body, ref, g = small
    for holes in [(), (1,), (7, 39), (5, 6, 12, 23, 39)]:
        remaining = sorted(set(range(len(body.cells)))-set(holes))
        narrow = g.evaluate(holes, refine=remaining)
        wide = g.evaluate(holes)
        truth = ref.solve(holes=holes)
        assert not exact_misses(narrow, truth)
        assert not exact_misses(wide, truth)
        assert narrow.hi[-1]-narrow.lo[-1] < Q(1, 10**28)
    sites = [d for d in product(body.cells[1].nodes, range(3)) if d not in body.fixed]
    subset = Green.prepare(body, beam_probes(mesh), sites=sites)
    assert not exact_misses(subset.evaluate((1,)), ref.solve(holes=(1,)))
    assert not exact_misses(subset.evaluate(), ref.solve())
    with pytest.raises(Uncertified):
        subset.evaluate((39,))
    with pytest.raises(ValueError):
        g.evaluate((1, 1))
    with pytest.raises(ValueError):
        g.evaluate((1,), refine=(1,))
    with pytest.raises(IndexError):
        g.evaluate((-1,))


def test_adding_moving_and_dropping_nodes(small):
    mesh, _, ref, g = small
    base = with_cap(mesh, ANCHOR)
    cap = Green.prepare(base, beam_probes(mesh))
    removed = range(6*mesh.nc, len(base.cells))
    for _, d in chain(12, 294):
        expected = ref.solve(d)
        assert not exact_misses(g.evaluate(patch=cap_region(mesh, d)), expected)
        changed = cap_region(mesh, d, include_load=False)
        assert not exact_misses(cap.evaluate(removed, changed), expected)
    # Orphan with a nonzero load is not an absent coordinate.
    with pytest.raises(ValueError):
        cap.evaluate(removed)
    force = {(mesh.n//3, i): -x for i, x in enumerate(CAP_FORCE)}
    box = cap.evaluate(removed, Region({}, [], loads=force))
    assert not exact_misses(box, ref.solve())
    with pytest.raises(ValueError):
        cap.evaluate(removed, Region({}, [], loads=force), extra=[{(mesh.n//3, 0): 1}])
    with pytest.raises(ValueError):
        cap.evaluate((), cap_region(mesh, d, include_load=False))


def test_floating_hinged_and_empty(small):
    mesh, body, _, g = small
    floating = Region({("free", i): p for i, p in enumerate(
        [(10,0,0), (11,0,0), (10,1,0), (10,0,1)])},
        [Tet(tuple(("free", i) for i in range(4)))])
    with pytest.raises(Uncertified):
        g.evaluate((), floating)
    # Whole x=0 slab removed. Remaining piece has no support.
    with pytest.raises(Uncertified):
        g.evaluate(range(24))
    with pytest.raises(ValueError):
        g.evaluate(range(len(body.cells)))
    # Every load and measurement must be defined after retirement.
    bare = Green.prepare(body)
    off = Region({}, [], loads={d: -v for d, v in body.loads.items()})
    box = bare.evaluate(range(len(body.cells)), off)
    assert box.lo[0] <= 0 <= box.hi[0]
    assert box.lo[1] <= Q(1,1000) <= box.hi[1]


def test_material_change_and_extra_row(small):
    mesh, body, _, g = small
    ids = (12, 13, 22, 33)
    cells = [Tet(body.cells[i].nodes, Fraction(5+i,8), Fraction(-i,24)) for i in ids]
    nodes = {n for t in cells for n in t.nodes}
    fixed = {d for d in body.fixed if d[0] in nodes}
    patch = Region(body.coordinates, cells, fixed, {(mesh.loaded,2): Fraction(1, 4)})
    probes = [{(mesh.loaded, 1): -3, (mesh.node(1,2,1), 1): Fraction(2, 3)},
              {(mesh.node(0,0,1), 1): 17}]
    box = g.evaluate(ids, patch, refine=[4,10,29], extra=probes)
    left = Region(body.coordinates, [t for i,t in enumerate(body.cells) if i not in ids],
                  body.fixed, body.loads)
    truth = full([left,patch], [*beam_probes(mesh), *probes])
    contains(box, truth)


def test_generator_and_lifetime():
    xyz = dict(enumerate([(0,0,0), (1,0,0), (0,1,0), (0,0,1)]))
    fixed = set(product(range(3), range(3)))
    cells = (Tet(tuple(xyz)) for _ in range(1))
    region = Region(xyz, cells, fixed, {(3, 2): 1})
    xyz.clear()
    fixed.clear()
    with ctx.workprec(240):
        g = Green.prepare(region, sites=[])
        b = g.evaluate(extra=[{(3, 2): 1}])
        assert b.lo[0] <= 2 <= b.hi[0] and b.lo[1] <= 2 <= b.hi[1]
        assert arb(b.hi[0]-b.lo[0]) < arb("1e-38")
        with pytest.raises(Uncertified):
            g.evaluate(patch=Region({}, (), loads={(3,0):1}))



def test_retired_prescribed_load():
    xyz = dict(enumerate([(0,0,0), (1,0,0), (0,1,0), (0,0,1)]))
    fixed = set(product(range(3), range(3)))
    for f in [0, 2]:
        base = Region(xyz, [Tet(tuple(xyz))], fixed, {(0,0): f})
        cache = Green.prepare(base)
        with pytest.raises(ValueError):
            cache.evaluate([0], Region({}, [], loads={(0,0): 1}))
        result = cache.evaluate([0], Region({}, [], loads={(0,0): -f}))
        assert result.lo[0] <= 0 <= result.hi[0]
