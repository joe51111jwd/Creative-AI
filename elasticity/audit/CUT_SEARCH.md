# Independent check of the single-cut search

**Cut 8889 uniquely minimizes smooth stress. Cut 8887 is second.**
An [independent enumeration](cut_search_all.py) established both ranks and
the feasibility of every cut before consulting the exhaustive reference
archive. It produced [9,216 sets of integer summaries](cut_search_all.jsonl.gz).
A second pass used [full sparse solves](cut_search_direct.py) on 24 selected
cuts plus the intact beam.

All 9,216 cuts satisfied both service limits, so these limits did not
change the winner. The initial Taylor bounds straddled the work limit
only at IDs 9211 through 9215. No tip interval straddled its limit.
The 8,562 skipped cuts were excluded on stress alone. The winning stress
interval below comes from the independent integer sweep. The table rounds
outwards.

| Output | Cut | Independent enclosure | Required upper limit |
|---|---:|---:|---:|
| Smallest stress | 8889 | [0.86786094, 0.86786138] | |
| Second stress | 8887 | [0.86789872, 0.86789916] | |
| Largest work | 9210 | [2.562117, 2.562124] | 2.56687 |
| Largest absolute tip displacement | 34 | [7.285127, 7.285138] | 7.34288 |

The independent stress separation exceeds \(3.7352\times10^{-5}\).
The two service thresholds equal 101% of the corresponding intact quantities
rounded **down** to five decimal places. The comparison uses exact rational
thresholds.

## ID and model checks

For cube corner \((x,y,z)\), the zero-based index is
\(i=6(48x+6y+z)+k\). The six paths in order are
`xyz`, `xzy`, `yxz`, `yzx`, `zxy` and `zyx`. Starting at the corner, follow
three positive unit edges in the specified order. Both leading cuts belong
to cube 1481. They remove different tetrahedra.

| ID | Path | Four lattice vertices |
|---:|---|---|
| 8889 | yzx | (30,6,5), (30,7,5), (30,7,6), (31,7,6) |
| 8887 | xzy | (30,6,5), (31,6,5), (31,6,6), (31,7,6) |

The checker matches these paths against every actual set of local degrees
of freedom, keeping the \(x=0\) clamp. It confirms the force
\((1/5,1/10,-1/4)\) at \((32,8,6)\), the signed tip reading \(u_z(32,0,0)\)
and the additional reading \(u_y(16,8,0)\). There are **9,168 distinct
free stiffness matrices**. On each of 48 cubes beside the clamp, paths
`yzx` and `zyx` have just the final vertex free. Their reduced
stiffness and stress rows match exactly. Both IDs of each pair are counted
and checked.

## Independent full sweep

The [edge reconstruction](LARGE_EDGES.md) assembles the stiffness
\(A=60K\) and load \(b=60f\) as integers. The local order swaps two
vertices in each tetrahedron. Write the edited scaled matrix as
\(A_i=A-P^\top B P\), with \(B=60K_e\) and \(P\) extracting the twelve
local values with clamped zeros. An explicit binary64 intact inverse
proposes a field. For \(v=A^{-1}b\), use

\[
 t=(I-PA^{-1}P^\top B)^{-1}Pv,\qquad
 u=v+A^{-1}P^\top B t .
\]

Two further corrections use the same formula on the residual. At each
stage the field is scaled by \(D=2^{48}\) and rounded to integers. All
proof quantities are recomputed on the final integer vector \(X\).
In particular \(\rho=\|A_i X-D b\|_1/(60D)\).

For the trial stress, apply the six signed rows
\((\sigma_{xx}-\sigma_{yy})/2\), its cyclic shifts and the three physical
shears. On this grid each row on \(X\) is a sum of two coordinates minus
two others. Truncate its magnitude down to 28 fractional bits and add
one last-place unit for the upper endpoint. Sum squares with weights 2
for the first three and 3 for the shears to bound squared von Mises stress.
Round these bounds outwards to 27 fractional bits, zero the deleted
tetrahedron, square once more and sum. This gives the trial fourth moment
between the two recorded integers divided by \(2^{54}\), plus
\(10^{-12}\). Two integer square roots bracket its fourth root on a
\(2^{-128}\) grid.

The absolute row sums of \(A,B\) are at most 2160 and 140. The code checks
\(|X_j|\le14D\), so every residual accumulator fits signed 64 bits since
\((2300\cdot14+15)D<2^{63}\). It checks the residual sum separately.
The 28-bit truncation integers are below \(2^{29}\), so weighted sums
including upper rounding fit since \(15\cdot2^{58}+2^{29}<2^{63}\).
The upper squared-stress integers are below \(2^{27}\). Summing 256
squares fits, and Python integers complete the sums. Nineteen trial fields
are also cross-checked with unbounded arithmetic and the native numbering.

The [column estimate](LARGE_EDGES.md) gives \(C=348\) and the stress
coefficient is bounded by 5. The radii added for work, each point and
the fourth root are respectively \((11/20)C^2\rho\), \(C^2\rho\) and
\(5C\rho\). The largest residual one-norm was below
\(4.712\times10^{-11}\) and every resulting stress interval was narrower
than \(4.347\times10^{-7}\). This certifies the discrete comparison even
if the floating proposals contain rounding error.

## High-precision checks

The [archive replay](cut_search.py) verifies the hashes and order of both
archives, the 288-bit [arithmetic conditions](large_edges_lattice.py),
the exact service tests and the reported geometry, intervals and aggregate
timings in [one-hole.json](../results/one-hole.json). Each of the 654
search re-solves reproduced the same numerical summary as its control.
All **36,864 control intervals** lay inside both the initial Taylor
boxes and the independent sweep's boxes. The search refined precisely
the proposals whose lower endpoints did not exceed the final winner's
upper endpoint.

The [direct trials](cut_search_direct.jsonl.gz) cover the first four
independent stress candidates, every cut in both the winning and
maximum-work cubes, the four largest tip magnitudes, one clamp pair,
the last refined and first rejected proposals, two additional IDs
selected by hash and the intact beam. These 25 global systems use a
different indexing and SuperLU with 384-bit dyadic trials. They check
151,200 equilibrium equations and 230,376 active stress samples. Their
largest residual one-norm is below \(1.788\times10^{-109}\).
All 24 cut solutions lay strictly inside the control bounds, including
after recomputing those bounds with the smaller column estimate.
The winner-to-runner-up stress gap is about 0.000037781343.

The wider sweep intervals suffice to certify the optimum. The narrower
controls resolve an additional question. Relative to the independently
solved intact beam, stress decreased for 273 IDs and increased for 8,943.
The sweep alone separated 167 decreases and 8,650 increases, leaving 399
overlaps. Every control interval showed increased work.

## Timed alternatives

The [dense hybrid](cut_search_hybrid.py) builds a fresh Taylor ledger,
scans all IDs and sorts them by their lower stress endpoints. If the
\(k\)-th smallest upper endpoint among certainly feasible cuts is \(h\),
only cuts with lower endpoint at most \(h\) can occupy the first \(k\)
places. In batches of at most 32 the algorithm intersects these boxes with
the independently verified dense trials, tightening \(h\) as it goes.
Every final box passes both constraints. For \(k=1\) the gap above the
winner exceeds \(3.1700\times10^{-7}\) after 654 refinements. Continuing
to \(k=2\) requires 809 in total. This recovers the sweep's winner gap
and separates second from the rest by more than \(5.4206\times10^{-8}\).

Each row reports three fresh processes pinned to CPU 4 at nice 8 with one
BLAS thread. Times in seconds are medians of process CPU measurements
unless labeled elapsed. Each column is summarized separately. Setup
includes assembly and all required preprocessing. Query time includes
any local screening, proposal generation, verification, interval
construction, displacement hashes and selection. Imports, file I/O, the
high-precision audit and post-run comparisons are outside the timings.
Peak RSS is the largest process high-water mark. No result file is read
by a timed child.

| Method and outcome | Setup | Queries | Total CPU | CPU range | Elapsed | Peak MiB |
|---|---:|---:|---:|---:|---:|---:|
| [Dense, all 9,216 cuts](cut_search_time.json) | 4.196 | 24.508 | 28.704 | 26.64–29.38 | 29.297 | 417.53 |
| [Dense hybrid, winner](cut_search_hybrid.json) | 4.862 | 8.839 | 13.701 | 13.30–14.16 | 16.850 | 424.52 |
| Dense hybrid, through second | 4.862 | 9.766 | 14.748 | 14.23–15.06 | 18.041 | 426.77 |
| [Rank-six hybrid, winner](cut_search_rank6.json) | 1.052 | 11.310 | 12.532 | 11.74–12.96 | 12.553 | 147.05 |

The [dense sweep](cut_search_time.py) spent a median 3.824 CPU seconds
forming the band factor, explicit inverse and intact solution. The inverse
alone uses 292,723,208 bytes with a dummy clamp coordinate. The global
band factor occupies 10,450,944 bytes. Peak RSS through the dense
hybrid's local scan was 131.83 MiB. The separately timed
[high-precision study](../results/one-hole.json) used 90.42 CPU seconds
for the selective search and 999.72 for its exhaustive control. Its full
solves target much narrower error bounds and avoid storing a dense inverse.

### Supplemental rank-six approach

The [rank-six version](cut_search_rank6.py) factors each local \(B=LR\)
over the rationals with six columns in \(L\), checking the product.
It solves for \(V=A^{-1}P^\top L\) as needed, then uses
\(u=v+V(I-RPV)^{-1}RPv\). Its response workspace for 32 cuts is
9,291,264 bytes. It trades extra global band solves per refined cut for
lower memory. The timing ranges are close enough to favor the memory
comparison. Both hybrids compute their own local screen and certified
the same winner with identical integer field digests on all 654 visits.

| Method | Global band RHS at setup | Additional band RHS | Global integer residuals | Active stress samples |
|---|---:|---:|---:|---:|
| Dense sweep | 6,049 | 18,432 | 27,648 | 84,925,440 |
| Dense hybrid, winner | 6,049 | 1,308 | 1,962 | 6,026,610 |
| Dense hybrid, through second | 6,049 | 1,618 | 2,427 | 7,454,935 |
| Rank-six hybrid, winner | 1 | 5,232 | 1,962 | 6,026,610 |

Counts in this last table cover the independent verifier. The hybrids
also pay for the full Taylor preparation and 9,216 local queries. Each
refinement checks all 9,216 element slots, zeroing one. All repetitions
completed with zero certification failures. The results apply to this
finite single-cut problem. The methods still traverse the entire mesh
for each refined field.

## Replay

The [summary](cut_search.json) binds both archived inputs and independent
trial files by digest. For each independent sweep trial, `work60` and
`rho60` have denominator \(60D\), the signed readings have denominator
\(D\), and the two moment integers use \(2^{54}\). The hash covers
the free field in canonical node-major order as signed little-endian
64-bit words. The short records omit the displacement arrays. The last
two commands regenerate and verify all field digests. Different numerical
libraries can propose different fields.

~~~sh
.venv/bin/python -m audit.cut_search --check --published
.venv/bin/python -m audit.cut_search_time --check
.venv/bin/python -m audit.cut_search_hybrid --check
.venv/bin/python -m audit.cut_search_rank6 --check
.venv/bin/python -m audit.cut_search_all --check
.venv/bin/python -m audit.cut_search_direct --check
~~~

For a separate run use `--folder .work/cut-rerun` with each module.
First run `cut_search_all` and `cut_search_direct` with `--generate`,
then `cut_search` with `--record --published`. The three timed modules
accept `--measure`, in the order shown. They refuse to overwrite logs.
