"""Convert the beam benchmark into Regions for the general APIs."""

from itertools import product

from .general import Region, Tet
from .model import CAP_FORCE, TETS, Design, Mesh


def beam_region(mesh: Mesh):
    coords = {
        mesh.node(x, y, z): (x, y, z)
        for x, y, z in product(
            range(mesh.nx + 1), range(mesh.ny + 1), range(mesh.nz + 1)
        )
    }
    fixed = frozenset((i, c) for i in coords if i < 0 for c in range(3))
    cells = [
        Tet(tuple(mesh.cell(j)[i] for i in t)) for j in range(mesh.nc) for t in TETS
    ]
    return Region(
        coords, cells, fixed, {divmod(k, 3): v for k, v in mesh.loads().items()}
    )


def cap_region(mesh: Mesh, design: Design, *, include_load=True):
    nodes = (*mesh.trace, *range(mesh.n // 3, (mesh.n + design.private) // 3))
    pts, cells = design.geometry()
    xyz = {
        i: (x + mesh.nx, y + mesh.ny // 2, z + mesh.nz // 2)
        for i, (x, y, z) in zip(nodes, pts, strict=True)
    }
    force = {(nodes[4], j): v for j, v in enumerate(CAP_FORCE)} if include_load else {}
    return Region(
        xyz, [Tet(tuple(nodes[i] for i in t), mu, mu) for t, mu in cells], loads=force
    )


def with_cap(mesh: Mesh, design: Design):
    beam = beam_region(mesh)
    cap = cap_region(mesh, design)
    return Region(
        {**beam.coordinates, **cap.coordinates},
        [*beam.cells, *cap.cells],
        beam.fixed,
        {**beam.loads, **cap.loads},
    )


def beam_probes(mesh):
    return tuple({divmod(j, 3): 1} for j in mesh.observations)
