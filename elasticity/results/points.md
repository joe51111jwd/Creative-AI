# A probe in the old body and another inside the edit

**All 10,240 component intervals enclosed the exact answers.** This test uses two fixed physical points in the interiors of tetrahedra. It treats all three displacement components and both displacement magnitudes separately, together with compliance and regularized global stress. The 1,024 random changes gave 851 distinct designs. Every change received a new full rational solve, including returns to old designs.

* [Summary and timing](points.json) · [Per-edit inputs, intervals and exact references](points.jsonl.gz) · [Test code](../scripts/point_test.py)
* [Independent geometry, field and rank audit](../audit/POINTS.md) · [Lean proofs](../LocalEdit/Pointwise.lean) · [1,024 proof checks](points-fields.json)

## Locations

A $3\times2\times2$ clamped beam has 81 free scalar coordinates before the cap is attached. Its attached variants have 84 to 96. The walk used seed 2026123007 with 354 fin additions, 354 removals and 316 tip moves.

* $P=(11/4,1/2,1/4)$ lies at the centroid of an exterior tetrahedron. Its three displacement rows are prepared once.
* $R=(13/4,5/3,4/3)$ stays inside the changed cap. Its interpolation weights change when the apex moves. The check uses 60 distinct weight vectors. These three rows are recomputed on the current cap.

[Interpolation](../editbounds/points.py) takes an active tetrahedron as a hint, solves for the barycentric weights exactly and checks nonnegativity. The independent audit searched all active tetrahedra, performing 155,566 membership tests. Each point was strictly inside exactly one cell in every case. Locating arbitrary new query points is outside the advertised interpolation cost. If the point has been cut away, a material displacement there is undefined.

For each component interval $[l,h]$ the minimum squared value is zero if the interval crosses zero and $\min(l^2,h^2)$ otherwise. The maximum is $\max(l^2,h^2)$. Add the three lower and three upper contributions and round the square roots outward on the dyadic grid. Correlations can make this conservative. The reference retains exact squared lengths and an exact fourth power for stress. All containment checks are rational.

## Precision

Every one of the 10,240 output intervals rounded outward to the smallest closed interval with binary64 endpoints. This claim concerns the finite-element value. The raw widths before format conversion are below. Each relative width is the full gap divided by the absolute reference value. The [machine-readable tables](points.json) also give absolute percentiles.

| Reading | Median absolute width | Median relative width | Relative p95 | Relative max |
|---|---:|---:|---:|---:|
| Compliance | 2.46e−43 | 3.11e−44 | 3.41e−44 | 3.57e−44 |
| P x | 5.20e−44 | 7.19e−44 | 7.28e−44 | 7.35e−44 |
| P y | 1.67e−43 | 3.86e−43 | 3.96e−43 | 4.01e−43 |
| P z | 1.37e−43 | 5.23e−44 | 5.26e−44 | 5.28e−44 |
| R x | 4.82e−44 | 5.81e−43 | 2.62e−42 | 5.92e−40 |
| R y | 1.24e−43 | 1.15e−43 | 1.19e−43 | 1.22e−43 |
| R z | 1.28e−43 | 2.84e−44 | 2.96e−44 | 3.04e−44 |
| Length at P | 1.71e−43 | 6.19e−44 | 6.24e−44 | 6.26e−44 |
| Length at R | 1.54e−43 | 3.32e−44 | 3.46e−44 | 3.55e−44 |
| Smooth stress | 1.25e−40 | 2.15e−41 | 3.92e−41 | 4.68e−41 |

The numerical Lean replay checked 92,037 equilibrium equations and 77,783 element stress samples. The axiom reports on all 64 generated proof batches and the source hashes matched the independent reconstruction. Kernel proofs are about the supplied equations, positions, interpolation weights, samples and enclosures. Independent nonzero determinants modulo 1,000,000,007 establish full rank computationally.

## Measured cost

These are one-pass timings on a shared host. Query time includes current interpolation and the vector-length bounds. Display conversion, validation and logging are outside the timers. The full reference factors the entire rational system using the tensor assembly of the unchanged beam and the current cap. It returns exact squared lengths and the fourth moment. The [main repeated timing study](timing.md) compares other methods with ordinary double precision.

| Time | Local setup | Local calls | Full setup | Full calls | Online ratio | Including setup |
|---|---:|---:|---:|---:|---:|---:|
| Process CPU | 0.0412 s | 4.411 s | 0.0239 s | 22.024 s | 4.99× | 4.95× |
| Elapsed | 0.1309 s | 13.764 s | 0.0559 s | 61.737 s | 4.49× | 4.45× |
