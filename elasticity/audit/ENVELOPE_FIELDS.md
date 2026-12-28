# Independent field audit of the one-solution envelopes

**All 4,608 physical reference values and all 18,488 finite endpoints passed exact checks.** Both old beams and all 1,152 edited beams were supported. In two cases a larger patch narrowed the stress interval while raising its upper endpoint. Taking the intersection of bounds from different patch sizes retained the stronger endpoint.

The [archive](../results/envelope.jsonl.gz) contains 384 removals, 384 additions and 384 material changes. There are 1,150 distinct edit records. Every occurrence received a fresh solve. The [field audit](envelope_fields_audit.py) checks the edited systems and the optional bounds. The [second calculation](envelope_witness.py) reconstructs the reported endpoints with a full-space relaxation. Both scripts use the [signed-face assembler](oracle.py), the exact solver in [point_audit.py](point_audit.py), Python fractions and FLINT. Neither imports `editbounds` or `scripts`. The audit and original computations share FLINT. These are offline checks using full system data.

## Physical model and support

The scripts reproduce the random edits with seed 2026123101. A $3\times2\times2$ beam consists of unit cubes divided into the six ordered coordinate paths from the lower to the upper corner. The nodes on $x=0$ are fixed. The other 27 nodes supply 81 free scalar unknowns. Removals and material changes start from an intact beam. Additions start with tetrahedron $6j+(j\bmod 6)$ missing from each cube $j$, numbered from zero. A material numerator $a$ sets both Lamé moduli to $a/256$. The other retained tetrahedra have both moduli equal to one.

The force at $(3,2,2)$ is $(1/5,1/10,-1/4)$. In each edit the final oriented edge of the selected geometric tetrahedron defines an axis and a load pair $(-b,b)/4096$ along that axis, including for removals. The audit obtains the axis by subtracting the last two physical vertices. The axis counts were 379 along $x$, 377 along $y$ and 396 along $z$. One dipole vanished. Among nonzero dipoles, 121 included a clamped endpoint and 96 required adding a component to the existing corner force. The two signed readings are $u_z(3,1,1)$ and $u_y(1,1,1)$ at scalar addresses 68 and 13 in the serialized order.

The audit integrates stress against signed face gradients using volume $1/6$. It assembles $61440K$ and $61440F$ as integers. Every edited matrix was symmetric and had nonzero determinant modulo $1\,000\,000\,007$. The intact and gapped old matrices gave residues 962676146 and 345945600. The [record](envelope_fields_audit.json) includes all residues in edit order. A nonzero modular determinant proves exact full rank. Positive material energies then give positive definiteness. A separate geometric check covers every possible one-hole cube and the intact cube. The retained tetrahedra propagate rigid motion through triples of shared vertices, cover every cube corner and agree with the clamp across the connected beam.

Every sparse equation held exactly after clearing solution denominators. The audit recovered load work, both signed readings and

$$
 M = 10^{-12} + \sum_t q_t^2,\qquad
 q_t = \tfrac12[3\,\sigma_t:\sigma_t-(\operatorname{tr}\sigma_t)^2].
$$

It compared each finite work or displacement bound to its rational value. Each finite stress bound had to be nonnegative and was tested by raising it to the fourth power against $M$. Missing endpoints were kept absent. The audit also reproduced all [reported](../results/envelope.json) patch dimensions, outside-load flags, query time sums, missing endpoint counts and displayed width statistics. The timing checks add the recorded CPU and elapsed times for queries only.

## Which bounds are finite?

The entries count two-sided finite intervals among 1,152 edits per patch. For the one-tetrahedron patch, each of the other 384 work intervals and 384 stress intervals retained a lower endpoint only. Every signed interval omitted from the finite counts below lacked both endpoints.

| Patch | Work | Tip $z$ | Near $y$ | Stress |
|---|---:|---:|---:|---:|
| Edited tetrahedron | 768 | 0 | 18 | 768 |
| Its cube | 1,152 | 0 | 394 | 1,152 |
| Longitudinal strip | 1,152 | 1,152 | 1,152 | 1,152 |

Across the 3,456 four-output boxes there were 8,860 finite intervals, 768 lower-only intervals and 4,196 intervals with neither endpoint. Support of the physical systems was checked separately from finiteness of their relaxed predictions.

## Independent endpoint calculation

Use the notation of the [completion audit](ENVELOPE.md). Let $v$ be the old solution, $F$ the edited load, $Q$ the edited patch stiffness and $E$ the unchanged exterior stiffness, all expressed in full global coordinates. Let $K=Q+E$ and $Kz=F$. Define

$$
 w=Ev,\quad d=v^\top w,\quad H=Q+ww^\top/d,\qquad
 \beta=v^\top K v,\quad s=v^\top F/\beta,\quad \gamma=(v^\top F)^2/\beta .
$$

All $d$ and $\beta$ were strictly positive. The Rayleigh lower bound $\gamma$ reproduced all 3,456 work lower endpoints. Cauchy–Schwarz gives $H\preceq K$, and $Hv=Kv$. The audit uses the entire exterior action $Ev$ computed directly. It applies the same global calculation whether or not the old corner load lies inside the patch.

For the work load and both probe vectors, the second calculation solves the saddle equations

$$
 \begin{bmatrix}Q&w\\ w^\top&-d\end{bmatrix}
 \begin{bmatrix}y\\ t\end{bmatrix}
 =\begin{bmatrix}b\\0\end{bmatrix}.
$$

Eliminating $t$ gives $Hy=b$. The script clears all scales, drops identically zero equations with zero right-hand sides, performs joint row reduction, and checks explicit solutions or obstructing null vectors against the original integer matrix. In 384 tetrahedron removals $Hy=F$ was inconsistent. For each of their two signed probes the audit found independent load and probe pairings on the kernel. These cases account for the one-sided work intervals. The physical solves themselves had zero residual.

For the other 3,072 boxes take $Hy=F$ and put

$$
 U=F^\top y,\quad m=\tfrac12(sv+y),\quad \eta=w^\top m/d .
$$

The relaxed work upper bound $U$ matched in every case. A probe $g$ admitting a solution $Hj=g$ has center $g^\top m$ and squared radius

$$
 \frac{U-\gamma}{4}
 \left(g^\top j-\frac{(g^\top v)^2}{\beta}\right).
$$

Indeed, $v^\top H(z-m)=0$ and $\|z-m\|_H^2\le (U-\gamma)/4$ by the identity below. Subtract the projection of $j$ onto $v$ before applying Cauchy–Schwarz. All 2,716 finite signed readings passed the exact squared test before rounding. All 3,428 other signed probes among these finite-work cases had nonzero action on a null vector. Full details on attainability and abstract completions are in the [separate audit](ENVELOPE.md).

### Why a larger patch raised two upper bounds

For stress the approximate field uses $m$ on the patch and $\eta v$ on the exterior. This choice allows the following exact energy split.

$$
\begin{aligned}
 D &= (z-m)^\top Q(z-m)+(z-\eta v)^\top E(z-\eta v)\\
   &= z^\top K z-2z^\top Hm+m^\top Hm\\
   &= -\gamma+(3\gamma+U)/4=(U-\gamma)/4 .
\end{aligned}
$$

The second line follows from $d\eta=w^\top m$. The last uses $Hy=F=Kz$ and $Hv=Kv$. Equivalently, $D=\|z-m\|_H^2+z^\top(K-H)z$. The script independently integrates the first line from stress differences using the inverse constitutive relation. For a single unit-grid tetrahedron with $\lambda=\mu$, the energy of a stress difference $\tau$ is $(5\tau:\tau-(\operatorname{tr}\tau)^2)/(60\mu)$. All 3,072 exact energy identities passed.

Let $C=18\max(1,a/256)$ and $\epsilon=10^{-3}$. For each element the squared von Mises value of a stress difference is at most $18\mu$ times its energy. Apply the triangle inequality to the fourth norm of the element values with the fixed extra component $\epsilon$. The resulting stress radius is $\sqrt{CD}$. The center $T$ is obtained by taking the fourth root of the regularized moment computed with the two approximate fields. An independent upper cap is $(\epsilon^4+(CU)^2)^{1/4}$. The replay recovers all signed and stress rounding decisions by checking adjacent multiples of $2^{-128}$ via exact powers. Neither the cap nor the lower floor $\epsilon$ tightened any of the finite stress intervals here.

Exactly two of the 9,216 adjacent-patch comparisons failed set inclusion. In both, the rise in $T$ exceeded the reduction in $\sqrt{CD}$. The width still decreased and the independently solved stress remained enclosed. Values below show the upward-rounded center, radius and upper endpoint, displayed to eleven decimal places.

| Archive row | Patch | Center up | Radius up | Upper |
|---|---|---:|---:|---:|
| 544 | cube | 1.19958430990 | 0.61962544430 | 1.81920975420 |
| 544 | strip | 1.25044487503 | 0.57082579695 | 1.82127067198 |
| 941 | cube | 0.95184195927 | 0.10406945667 | 1.05591141594 |
| 941 | strip | 0.95721029443 | 0.09886631555 | 1.05607660998 |

Both edits concern tetrahedron 71. Row 544 adds it with $(a,b)=(487,41)$ and row 941 changes its material with $(a,b)=(348,-78)$. The [audit record](envelope_fields_audit.json) stores exact differences for both endpoints and widths. Intersecting the three recorded boxes in these cases uses the smaller cube upper and the larger strip lower. Nesting is an observed property of the other comparisons in this archive.

## Connection to the generated Lean inputs

The field audit independently constructs every Lean input byte for 72 batches of 16. The field denominator is the least common multiple of solution denominators. Integer content cancellation on the equations and stress maps recovers their common scales. The rebuilt inputs include all 93,312 equations, 78,336 six-row stress maps, 1,152 nodal fields, both signed addresses and every optional endpoint in 3,456 boxes. Each common inner box uses the largest available lower and smallest available upper in each coordinate. This is a witness for the [one-sided theorem](../LocalEdit/OneSided.lean). The three original boxes retain each missing endpoint as `none`.

The theorem checks equilibrium and coverage against supplied data. The independent calculations address assembly, support, archive fidelity and the origins of the predictor's endpoints. The SHA-256 digest of the [independent manifest](envelope_fields_audit.json) is `9c968077fa879c4bdb0a709e4fde73dab0a18d36160cf4a5d76a3e75c80204ef`. The two-case pilot was also regenerated from the full archive and matched its short Lean source.

At the time the independent manifest was written, two official source files and one axiom log were available and all matched. On completion all 72 independently reconstructed digests matched the generated source files and the [Lean report](../results/envelope-fields.json). The 72 logs contained exactly 1,152 `allThree` lines listing `propext`, `Classical.choice` and `Quot.sound`.

## Reproduce

Run from the repository root with Python 3.12 and python-flint 0.9.0. The recorded runs used Linux CPU 0, niceness 15 and one FLINT thread.

```bash
taskset -c 0 nice -n 15 .venv/bin/python -m audit.envelope_fields_audit
taskset -c 0 nice -n 15 .venv/bin/python -m audit.envelope_witness
```

The first command performs fresh physical solves and source reconstruction, comparing the saved hashes. The initial run used `--save` to create the manifest. The second command repeats the physical solves and reconstructs all endpoint choices and rounded values. It reports the exact stress terms for the two exceptional rows. Across all finite stress boxes the SHA-256 digest of its ordered triples `center_hi error cap` was `7aed71e996c81d7d921f777a6062e46327a5412944c876033937da377bcb2f3c`.

To check the completed Lean report against the independent predictions, including the generated files and axiom logs if still present, run

```bash
taskset -c 0 nice -n 15 .venv/bin/python -m audit.envelope_fields_audit --quick --sources
```

Omit `--sources` if the temporary directory `.work/envelope-fields` has been removed. The comparison still checks every recorded source hash, input identifier, equation count, element count, check count and axiom list. Run durations are omitted from the comparison. Neither script executes Lean.

| Independent pass | CPU seconds | Elapsed seconds | Peak resident MiB |
|---|---:|---:|---:|
| Physical and Lean input checks | 14.823 | 101.527 | 29.0 |
| Independent endpoint derivation | 29.394 | 146.241 | 27.1 |

These are low-priority offline checks under concurrent system load. They exclude the proof run and the original predictor's computation.
