from dataclasses import replace

import pytest

from editbounds.binary import Uncertified
from editbounds.examples import beam_region, cap_region
from editbounds.general import Region, Tet
from editbounds.model import ANCHOR, Mesh, Q, chain
from editbounds.support import Foundation, support_walk


def test_thin_and_negative_bulk_parameter():
    x = {0: (0, 0, 0), 1: (1, 0, 0), 2: (0, 1, 0), 3: (0, 0, Q(1, 2**600))}
    base = frozenset((v, j) for v in range(3) for j in range(3))
    model = Region(x, [Tet((0, 1, 2, 3), 1, Q(-1, 2))], base)
    assert support_walk(model).steps == ((0, 3),)
    assert support_walk(model).proved
    with pytest.raises(ValueError):
        support_walk(replace(model, coordinates={**x, 3: (1, 1, 0)}))
    with pytest.raises(ValueError):
        support_walk(replace(model, cells=[Tet((0, 1, 2, 3), 1, Q(-2, 3))]))


def test_sufficient_not_necessary():
    # Six scalar conditions can kill every rigid motion but cannot seed
    # the three-held-vertices test.
    x = {0: (0, 0, 0), 1: (1, 0, 0), 2: (0, 1, 0), 3: (0, 0, 1)}
    base = {(0, 0), (0, 1), (0, 2), (1, 1), (1, 2), (2, 2)}
    model = Region(x, [Tet((0, 1, 2, 3))], frozenset(base))
    assert support_walk(model).unmarked == {1, 2, 3}
    with pytest.raises(Uncertified):
        Foundation.prepare(model)


def test_all_one_loss_masks_and_replay():
    mesh = Mesh(2, 2, 2)
    anchor = beam_region(mesh)
    for missing in range(6):
        patch = replace(
            anchor,
            cells=tuple(
                t for i, t in enumerate(anchor.cells) if (i // 6 + missing) % 6 != i % 6
            ),
        )
        result = support_walk(patch)
        assert result.proved
        held = {i for i in anchor.coordinates if i < 0}
        for t, k in result.steps:
            nodes = patch.cells[t].nodes
            assert [j for j, v in enumerate(nodes) if v not in held] == [k]
            held.add(nodes[k])
        assert held == set(anchor.coordinates)
    base = Foundation.prepare(anchor)
    for _, design in chain(30, 20261228):
        cap = cap_region(mesh, design)
        proof = base.attach(cap)
        assert proof.proved and len(proof.steps) == design.private // 3
    bad = dict(cap.coordinates)
    bad[mesh.trace[0]] = (2, 2, 2)
    with pytest.raises(ValueError):
        base.attach(replace(cap, coordinates=bad))


def test_empty_and_detached_patch():
    mesh = Mesh(2, 2, 2)
    base = Foundation.prepare(beam_region(mesh))
    assert base.attach(Region({}, ())).proved
    assert not support_walk(cap_region(mesh, ANCHOR)).proved
    assert (
        not Foundation.prepare(Region({}, ())).attach(cap_region(mesh, ANCHOR)).proved
    )


def test_rank_fallback_for_every_restraint_mask_of_one_tet():
    from editbounds.model import QM
    from editbounds.support import nullity

    xyz = {0: (0, 0, 0), 1: (2, 0, 0), 2: (0, 3, 0), 3: (1, 1, 4)}
    rigid = []
    for x, y, z in xyz.values():
        rigid.extend([[1, 0, 0, 0, z, -y], [0, 1, 0, -z, 0, x], [0, 0, 1, y, -x, 0]])
    cell = Tet(tuple(xyz))
    for mask in range(1 << 12):
        held = [i for i in range(12) if (mask >> i) & 1]
        r = QM([rigid[i] for i in held]) if held else QM(0, 6)
        fixed = frozenset(divmod(i, 3) for i in held)
        region = Region(xyz, [cell], fixed)
        assert nullity(region) == 6 - r.rref()[1]


def test_rank_after_hinge_or_point_attachment():
    from editbounds.support import nullity

    a = Region(
        {0: (0, 0, 0), 1: (1, 0, 0), 2: (0, 1, 0), 3: (0, 0, 1)},
        [Tet((0, 1, 2, 3))],
        frozenset((v, j) for v in range(3) for j in range(3)),
    )
    exterior = Foundation.prepare(a)
    for i in range(4):
        # Split zero to three vertices into fresh names for the new cell.
        new = tuple(k if k < i else k + 10 for k in range(4))
        pts = tuple(a.coordinates[j] for j in range(3)) + ((0, 0, -1),)
        local = Region(dict(zip(new, pts, strict=True)), [Tet(new)])
        all_cells = Region(
            {**a.coordinates, **local.coordinates}, [*a.cells, *local.cells], a.fixed
        )
        assert exterior.nullity(local) == nullity(all_cells) == (6, 3, 1, 0)[i]
