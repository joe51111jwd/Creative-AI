"""A self-checking example. Run with python -m scripts.demo at repository root.

Only python-flint is required. Output numbers in square brackets are outward
rounded binary64 endpoints, printed with round-trip precision. All decisions
and the comparison with the reference use unrounded rational endpoints.
"""

from editbounds import Exterior, Green, Region, Tet
from editbounds.decision import Policy
from editbounds.examples import beam_probes, beam_region, cap_region
from editbounds.model import ANCHOR, OUT, Design, Fin, Mesh, Q
from editbounds.patch import Ledger, PatchAnchor
from editbounds.singular import NoEquilibrium, RationalExterior


def show(label, b):
    print("\n" + label)
    lo, hi = b.binary64()
    # These endpoints enclose the fourth root of the stress moment.
    labels = (*OUT[:-1], "smooth_VM")
    for name, left, right in zip(labels, lo, hi, strict=True):
        print(f"  {name:>10}  [{left!r}, {right!r}]")


def verify(b, result):
    """Linear outputs are rational. Compare fourth powers for the stress."""
    actual = (result.compliance, *result.points)
    for lo, value, hi in zip(b.lo[:-1], actual, b.hi[:-1], strict=True):
        if not lo <= value <= hi:
            raise AssertionError((lo, value, hi))
    if not 0 <= b.lo[-1] ** 4 <= result.moment <= b.hi[-1] ** 4 or b.lo[-1] < 0:
        raise AssertionError((b.lo[-1], result.moment, b.hi[-1]))


def run():
    mesh = Mesh(2, 2, 2)
    base, probes = beam_region(mesh), beam_probes(mesh)
    cache = Exterior.prepare(base, mesh.trace, probes)
    # An empty exterior makes this second call a full exact re-solve, used
    # strictly for testing. The local solver has no access to its result.
    ref = RationalExterior.prepare(Region({}, []), [])
    base_only = cache.evaluate(Region({}, []))
    verify(base_only, ref.evaluate(base, probes))
    policy = Policy((Q(1, 10**8),) * 4)
    caps = {
        "Anchor": ANCHOR,
        "Remove two fins": Design(192, (None,) * 4),
        "Add four fins": Design(192, (Fin(92, 64, 420),) * 4),
        "Move the apex": Design(195, (Fin(92, 64, 420),) * 4),
    }
    best = None
    for label, design in caps.items():
        cap = cap_region(mesh, design)
        verdict, box = policy.inspect(cache.evaluate, cap, incumbent=best)
        if box is None:
            raise RuntimeError("local solve refused, run a verified full solve")
        show(f"{label}  |  {verdict}", box)
        if verdict == "update":
            best = box
        full = Region(
            {**base.coordinates, **cap.coordinates},
            [*base.cells, *cap.cells],
            base.fixed,
            {**base.loads, **cap.loads},
        )
        verify(box, ref.evaluate(full, probes))

    # A second example supports a cut far from the cap. The two certificates
    # have different setup costs and different stress widths.
    ledger = Ledger(PatchAnchor.prepare(mesh))
    intact = ledger.bounds()
    coarse = ledger.set_cell(2, 3)
    show("Remove element 15 using a local equilibrium correction", coarse)
    cut = (15,)
    green = Green.prepare(base, probes)
    tight = green.evaluate(remove=cut, project=True)
    show("The same cut using prepared response columns", tight)
    result = ref.evaluate(
        Region(
            base.coordinates,
            [t for i, t in enumerate(base.cells) if i not in cut],
            base.fixed,
            base.loads,
        ),
        probes,
    )
    verify(coarse, result)
    verify(tight, result)
    if ledger.set_cell(2, None) != intact:
        raise AssertionError("restoration did not recover the original box")

    # Deleting the last support may leave a floating body. A balanced pair
    # of forces has definite work, even though absolute motion is unbounded.
    xyz = dict(enumerate(((0, 0, 0), (1, 0, 0), (0, 1, 0), (0, 0, 1))))
    tet = [Tet((0, 1, 2, 3))]
    force = {(1, 0): 1, (0, 0): -1}
    out = ref.evaluate(Region(xyz, tet, loads=force), [{(1, 0): 1}, force])
    if out.nullity != 6 or out.points != (None, Q(12, 5)):
        raise AssertionError(out)
    print("\nFloating tetrahedron  |  six free modes")
    print(f"  Work {out.compliance}, axial extension {out.points[1]}, absolute motion unbounded")
    try:
        ref.evaluate(Region(xyz, tet, loads={(1, 0): 1}))
    except NoEquilibrium as exc:
        print(f"  Unbalanced force refused with nonzero mode work {exc.defect}")
    else:
        raise AssertionError("failed to reject an incompatible load")
    print("\nAll example checks passed.")


if __name__ == "__main__":
    run()
