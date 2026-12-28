# Independent check of two interior displacement probes

**All 10,240 archived values matched exact full solves.** Each output interval enclosed its independently computed value. All 10,240 outward binary64 pairs were minimal. Both probes were strictly interior in all 1,024 designs, and every active stiffness matrix was nonsingular.

The [campaign](../results/points.json) follows 1,024 local edits of a clamped $3\times2\times2$ beam with a variable cap. One probe lies in the fixed body at $P=(11/4,1/2,1/4)$. The second lies in the changed material at $R=(13/4,5/3,4/3)$. Both sets of coordinates are fixed while the cap tip moves. The [archive](../results/points.jsonl.gz) stores work, six signed displacement components, two squared lengths and the regularized fourth stress moment as exact rational reference values. Its intervals are for the physical outputs, including the lengths and the fourth root.

## Findings

[The recorded audit](point_audit.json) covers 851 distinct designs. The sequence has 354 additions, 354 removals and 316 tip moves. All 1,024 occurrence-level solves had zero integer residual and a nonzero determinant modulo 1,000,000,007. No exact-determinant fallback was necessary.

| Active scalar unknowns | 84 | 87 | 90 | 93 | 96 |
|---|---:|---:|---:|---:|---:|
| Occurrences | 155 | 266 | 219 | 233 | 151 |

Across 155,566 point-versus-tetrahedron tests, each point had exactly one containing element per occurrence. Numbering the beam first and starting at zero, $P$ was always in element 48 with four weights of $1/4$. Point $R$ was always in element 72, the first permanent cap tetrahedron. Its weights changed through 60 distinct vectors, with individual entries from $17/123$ to $16/41$. Both squared-length and exact grid checks passed 2,048 times. Every reported width statistic matched the independent recomputation, including its displayed binary rounding.

## Independent model

[The audit](point_audit.py) reproduces the random edit sequence using seed 2026123007, checks the complete design on every row and recomputes the state for every occurrence, including repeat designs. It imports neither `editbounds` nor `scripts`. It uses [the signed-face oracle](oracle.py), the Python standard library and FLINT integer matrices. The audits and original calculations share the FLINT dependency.

- All physical vertices and probes have integer coordinates on the $1/768$ lattice. For every active tetrahedron, replace each vertex in turn by the probe and compute the four oriented subvolumes. Their ratios to the original oriented volume give the four barycentric weights. Check that they sum to one and reproduce all three physical coordinates. Search every element, requiring one containing tetrahedron and four strictly positive weights.
- Use signed face normals for the gradients of the affine shape functions. Apply each unit nodal displacement, compute its stress and contract the resulting traction with the test gradients. Assemble integer-scaled stiffness and loads in component-major, reversed spatial order for the fixed body. The cap uses its own ordering. The $x=0$ face has zero displacement. The loads are $(1/5,1/10,-1/4)$ at $(3,2,2)$ and $(-1/2,1/10,-1)$ at the cap tip.
- Check symmetry of the active assembly and compute the determinant of the scaled integer matrix modulo 1,000,000,007. A nonzero residue rules out a zero integer determinant and proves uniqueness. Check the resulting solution against every original integer equation after clearing its denominator.
- Compute compliance as total load work and recover the six readings by barycentric interpolation. Compute each squared length both from the components and from $\sum_{ij} w_i w_j\,u_i\cdot u_j$. For stress, use $q_e=(3\,\sigma_e:\sigma_e-(\operatorname{tr}\sigma_e)^2)/2$ and $10^{-12}+\sum_e q_e^2$.

## Interval checks

For work and signed components, compare the archived endpoints directly to the independently solved rational value. For each magnitude or stress, require nonnegative ordered endpoints and compare their second or fourth powers. No floating tolerance enters these checks.

The norm audit also verifies both edges of the entire three-component interval box. Minimize and maximize each squared component over its signed interval and add the results to give $s_-$ and $s_+$. For spacing $h=2^{-160}$ check that the recorded endpoints $L,H$ are on the grid and satisfy

$$
 L^2\le s_-<(L+h)^2,\qquad (H-h)^2<s_+\le H^2
$$

with the separate case $H=s_+=0$. These tests verify outward rounding to the tightest grid endpoints for the box. Correlations between components can make the actual attainable range smaller.

To check the display, first convert each rational endpoint to the nearest finite binary64 number. Compare back to the exact rational and move by one representable step if necessary. Repeat exact containment on the resulting dyadics. Test adjacency by `nextafter` and strict containment between neighbors. Check the edit histogram, reported timing sums, digest, minimal-interval counts and displayed width statistics separately. Any slack in decimal display statistics is unrelated to the exact physical checks.

## Connection to Lean

[The independent reconstruction](point_fields_audit.py) builds the complete UTF-8 text of each generated Lean batch in memory. Its inputs are the seeded design sequence, the signed-face model, the two physical points and the archived intervals. It uses the archived truths only to cross-check new exact solutions. It reads no generated vectors, equations, stress data, probe weights or proof digests to generate those inputs.

The audit converts the independent DOF order to the displayed node-major order at the serialization boundary. Integer content cancellation supplies the common scales of the equations and stress maps. The generated input includes every nodal field value, each sparse equation, all six rows of every stress map, the two four-vertex point descriptions, ten rational endpoint pairs and ten dyadic gaps per design.

[The audit manifest](point_fields_audit.json) records SHA-256 digests for 64 batches of 16. The reconstructed inputs cover 92,037 active scalar equations, 77,783 element stress maps and 2,048 point records. The two-case pilot was independently rebuilt and matched its generated file, summary and axiom log.

The [Lean theorem](../LocalEdit/Pointwise.lean) proves equilibrium, geometric weight checks, output enclosures and minimality given the serialized data. Cell identification, injective indexing, active-set completeness, nondegeneracy and nonsingularity are checked separately here. The reconstruction links the independently assembled physical model to the generated text through hashes. The physical assembly remains an external calculation. Lean kernel checking is a separate step.

The independent manifest was written while the full Lean campaign was running. Its SHA-256 digest is `dda5531879758a547a30fec112c47ba8565463f25b6fa5d3e53b44a860d2ee14`. All 64 reconstructed source hashes agreed with both the local generated files and the [finished Lean report](../results/points-fields.json). Across 64 logs, every one of the 1,024 `allTen` lines listed exactly `propext`, `Classical.choice` and `Quot.sound`.

## Reproduce

Run from the repository root with Python 3.12 and python-flint 0.9.0. The recorded runs used CPU 0, niceness 15 and one FLINT thread. On Linux substitute an available CPU if needed.

```bash
taskset -c 0 nice -n 15 .venv/bin/python -m audit.point_audit
taskset -c 0 nice -n 15 .venv/bin/python -m audit.point_fields_audit
```

The first command solves every system again and checks the resulting audit record. The second rebuilds all Lean inputs, compares the saved independent hashes and checks the full Lean report. The initial runs used `--save` to create the two records. Existing records are protected against accidental overwrite.

To check the completed Lean report against the precomputed hashes and verify the local generated sources and axiom logs as well, run

```bash
taskset -c 0 nice -n 15 .venv/bin/python -m audit.point_fields_audit --quick --sources
```

Omit `--sources` when the temporary `.work/point-fields` directory is unavailable. The report comparison still checks every source digest, corpus identifier, equation, element and check count, and the list of allowed axioms. It ignores the reported run durations. The comparison does not run Lean again.

| Independent pass | CPU seconds | Elapsed seconds | Peak resident MiB |
|---|---:|---:|---:|
| Physical and interval checks | 17.329 | 191.782 | 29.4 |
| Rebuilding the Lean inputs | 23.767 | 192.344 | 28.7 |

The two passes each performed a fresh exact solve for every design. Elapsed times reflect low-priority scheduling under concurrent load. Lean checking and the original experiment were timed separately.

