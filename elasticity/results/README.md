# What the computations showed

**All 35,840 four-output boxes in the small-system study contained the exact finite-element answers.** This counts methods, repeated designs and refinements. There were 8,768 distinct inputs, including geometry, material, loads, restraints and ties. The two main walks alone give 4,096 random transitions, each checked by a fresh full rational solve. No tolerances entered any containment test. Ordinary double precision answers often fell outside very narrow intervals. [Every such discrepancy](double-outside.csv.gz) and the [defects found in the development versions](#defects-found-and-corrected) are reported separately.

In a [clean-copy rerun](clean-walks.json) the two main walks reproduced all 4,096 records after excluding just `cert_s` and `full_s`. The [standard-library check](../scripts/verify_walks.py) compared inputs, states, cap decisions, raw bounds and the full rational answers. It separately tested 16,384 scalar containments, reconstructed the active sets and found 64 identical visits to the intact state. Each recorded digest covers the corresponding uncompressed rows with the two clock keys dropped, remaining keys sorted, compact JSON separators and one newline per row. These repeated tests add no new designs.

Use the [derivations](../report.md), [formalization guide](../LEAN.md) and [reproduction instructions](../REPRODUCE.md) with these results.

An additional [1,024-edit self-avoiding walk](tiny.md) has the strongest formal check. Lean verified unique equilibrium and all 16,384 raw and displayed interval tests from the grid, then proved the optimum in a 359-design screen and every change of winner with tip limit. A [different fallback](diagonal.md) on the same walk allowed any point component after preparation. It passed every check, but every tested component interval contained zero. These counts are separate from the 35,840 boxes.

The [continuous extension](../continuum.md) includes a separate [1,024-edit walk](layers.json) on a layered solid under an axial load. Every exact Q1 re-solve agreed with the incremental discrete calculation. All 4,096 raw and 4,096 displayed continuum intervals contained the independent analytic answers. The example uses half-layer stress averages. It does not validate general continuum stress from a discrete mesh.

## How the tests worked

One design is a 3D cantilever of $5\times3\times2$ unit cubes, each split into six affine tetrahedra. The plane $x=0$ is clamped. The body has 180 free scalar coordinates, $\lambda=\mu=1$ and force $(1/5,1/10,-1/4)$ at $(5,3,2)$. The signed readings are $u_z(5,0,0)$ and $u_y(2,3,0)$. An optional pyramidal cap attaches to four vertices on the right end and carries an additional $(-1/2,1/10,-1)$ at its apex. Its two central tetrahedra can carry up to four side fins. Each fin adds a private vertex and an entire tetrahedron.

The sampled stress is $(10^{-12}+\sum_e \mathrm{VM}_e^4)^{1/4}$ over **all active tetrahedra**, including the unchanged exterior. Different sample counts change this aggregate. An exact reference stores compliance, two signed readings and the rational **fourth power** of stress. We compare nonnegative stress endpoints by raising them to that power. Every other comparison is directly rational. Outward binary64 endpoints get a separate comparison. File keys such as `stress4` on a width refer to the rooted output. See the [input model](../editbounds/model.py) and [reference solves](../editbounds/reference.py).

| Experiment | Random inputs or transitions | What varies | Four-output boxes |
|---|---:|---|---:|
| [Cap](exact.json) | 2,048 | Addition, deletion or apex move, three implementations | 6,144 |
| [Dispersed](dispersed.json) | 2,048 | Remove or restore, two setups and [three refinement steps](interactions.json) | 10,240 |
| [Mixed](green.json) | 2,048 | Scattered, clustered, changed cap or retiring cap, five strategies | 10,240 |
| [Transfer](port.md) | 2,048 | Mapped and conforming local problems | 2,048 |
| [Quartic](quartic.md) | 1,024 | Three stress calculations on the same fields | 3,072 |
| [Further transfer checks](correction.json) | Same 2,048 transfers | Combine rows, then refine | 4,096 |

The first five rows are 17 labelled series with 31,744 boxes. The last two checks reuse fields and references. The count of unique inputs comes from [independent reconstruction](../audit/FIELDS.md). It is much smaller than the method count. There are three additional coincidences of distinct physical choices with identical outputs due to restraints. Results for larger sizes and the separate optimization studies below are excluded from this table.

Two additional tests use different output sets, and do not enter the total above.

* On [1,024 edits with two interior probes](points.md), all 10,240 intervals were correct, including both vector magnitudes. The point inside the edit required new interpolation weights. All intervals attained the tightest binary64 bracket.
* On [1,152 edits with only one saved displacement field](envelope.md), all 18,488 finite endpoints passed. In 768 positions only the lower end was finite. A further 4,196 positions gave no finite guarantee in either direction. These outcomes are essential to the answer when no factorization or other global response was saved.

Two larger studies use different workloads. The [stress-adjoint comparison](taylor.md) revisits the 6,144 dispersed transitions on three sizes. Every active edit tightened the original stress bounds, with a median width of 1.36% on the largest beam and a maximum of 9.5741%. The [one-hole search](one-hole.md) considers all 9,216 possible single deletions on that beam. The [independent audit](../audit/CUT_SEARCH.md) measures the same search using dense and rank-six updates. These totals overlap previously visited cases.

The [expanding-patch implementation](../expanding.md) needed no global solves on edited designs to prove the single-cut winner. The paired elapsed speedup against ordinary full reanalysis was 17.29×. The 9,216 first boxes and all 779 local refinements passed the [exhaustive comparison](patch-check.json). On a different 1,260-coordinate beam, [1,280 new random cuts](patch-random.json) all passed verified full re-solves and all tightened work and stress. Their results are separate from the original 35,840 boxes.

## Widths and missed bounds

**Full relative width** means $(U-L)/|Y_{\rm exact}|$ before rounding to a display format. A width of 0.01 means one percent. No reference output in this table was zero. The [full tables](widths.md) include absolute widths, medians, 95th percentiles and maxima for all 19 series. Relative error near a displacement zero can be misleading. For example, the largest relative width of the second reading in the dispersed walk was about 138,500.

| Median relative width | Compliance | Reading 1 | Reading 2 | Smooth stress |
|---|---:|---:|---:|---:|
| Cap, 160-bit preparation and query | 2.51e−40 | 4.29e−40 | 3.80e−39 | 2.27e−36 |
| Cap, fixed-point query and residual setup | 9.71e−12 | 2.46e−11 | 2.51e−10 | 3.06e−10 |
| Dispersed, local balance only | 0.0966 | 0.234 | 14.0 | 1.06 |
| Same designs, three interaction steps | 1.66e−7 | 4.60e−7 | 2.16e−5 | 0.00358 |
| Mixed, projected stress with two anchors | 1.26e−42 | 1.84e−42 | 2.40e−41 | 0.000196 |
| Transfer, checked double precision trial | 1.05e−15 | 2.37e−15 | 2.23e−14 | 3.75e−14 |
| Same trial, one verified correction | 3.65e−30 | 1.01e−29 | 1.46e−28 | 1.79e−28 |

In all 2,048 cap cases, every 160-bit enclosure rounded out to the smallest possible binary64 interval. On the same designs the fixed-point method gave wider results. Its worst relative width on any of the four outputs was below $1.7\times10^{-9}$ on this small mesh. The projected method on two anchors had worst stress width 1.17% on the mixed set. The one-anchor projection reached 50.54%. Its one-bucket unprojected version reached 986.4%. These extremes explain why an automatic acceptance test on width matters.

For the transfer cases, merging signed rows reduced 1,060 of the original raw widths and 464 displayed widths. An exact residual correction then reduced every raw width relative to the original. **8,192 out of 8,192** corrected intervals reached the tightest binary64 bracket, compared with 29 originally. The [extra replay](correction.json) cost 20.54 CPU seconds for merged rows and 29.90 seconds for correction over 2,048 stored trials. That excludes generating the proposals. The original checked transfer averaged 14.90 ms against 8.63 ms for a full exact solve on its small systems. For a different stress comparison on 1,024 designs, the [grouped quartic](quartic.md) ordered all 523,776 pairs, and the cheaper projection left 47,246 unresolved.

### Ordinary floating-point differences

In 122,880 scalar comparisons over 30,720 boxes, full binary64 banded Cholesky solves lay outside **27,730 raw candidate intervals and 27,643 outward binary64 displays**. Both counts cover 7,962 method, size and case combinations. The [87 additional raw differences](../audit/raw_vs_display.csv) all fell exactly on a display endpoint in the 160-bit small cap study. The [audit](../audit/raw_vs_display.json) checks that this list and [the original log](double-outside.csv.gz) are disjoint and complete. The largest excess over an endpoint was about $5.02\times10^{-10}$. A computed floating point answer need not be inside an interval containing the true answer. To distinguish those cases we did the following.

* For 180 base coordinates we checked exact full rational solutions. The archived [single-case records](exact.jsonl.gz) and [dispersed cases](dispersed.jsonl.gz) include every bound and truth.
* For the two larger sizes, the base runs use a separate full-field verification. Starting from an approximate global solve we bound the residual in integer arithmetic and propagate the resulting energy error. See [code](../editbounds/refine.py), [cap](audit-cap.json), [dispersed](audit-dispersed.json) and the [independent residual audit](../audit/residual.json). The exact, resolved value must belong to the verified inner enclosure. Nesting of this entire enclosure in the candidate suffices.
* The [fixed-point](audit-fast.json), [residual-prepared](audit-quick.json) and [ledger](audit-ledger.json) comparisons record the exact or nesting test used on each size. The two large fixed-point variants use different preparation routines. All recorded checks of the certified intervals passed.

[A fresh 8,192-solve run](references.md) retained the large reference centers, moments and residuals. All 20,480 large four-output candidate boxes contained those reference intervals. This includes the two larger sizes already counted in the double-precision diagnostic. The [proof and implementation notes](../validation.md) explain why these checks work.

The [complete difference log](double-outside.csv.gz), [counts per method and output](widths.md) and [standard-library diagnostics](../scripts/diagnostics.py) let a reader check this distinction. The smaller number of differences for wider intervals alone says nothing about their quality.

A later [paired benchmark of 9,216 single cuts](one-hole.md#comparison-to-ordinary-full-solves) reported 36,864 floating answers outside the minimal reference display intervals. All were inside the wider local intervals. Its [index](patch-double-differences.csv.gz) and [values](patch-double.jsonl.gz) are separate from the earlier random-walk counts. The [stress-adjoint walks](taylor.md) include 768 floating differences at the intact returns, also outside the counts above.

## Timings

The primary [timing study](timing.md) interleaved three repeats of 2,048 transitions for each size and walk. The baseline copies the prepared beam matrix, applies the edit, refactors the full banded stiffness in binary64 with LAPACK DPBSV, solves and evaluates **all four outputs**. The local methods also export outward binary64 intervals. The table gives medians of the ratios within repeats, full time divided by local time. Setup is included for both. The prepared columns assume the native helper is already built. Cold also charges its compilation. The deletion ledger needs no native build.

| Body DOFs | Edit and method | CPU, prepared | Elapsed, prepared | Elapsed, cold |
|---:|---|---:|---:|---:|
| 180 | Cap, fixed point | 2.91× | 3.31× | 0.639× |
| 1,440 | Cap, fixed point | 8.14× | 8.91× | 2.45× |
| 6,048 | Cap, fixed point | 29.3× | 26.8× | 12.8× |
| 180 | Dispersed, residual setup | 1.35× | 1.26× | 1.26× |
| 1,440 | Dispersed, residual setup | 6.10× | 6.06× | 6.06× |
| 6,048 | Dispersed, residual setup | 27.5× | 26.0× | 26.0× |

On the largest beam, cap elapsed ratios including setup ranged from 22.1× to 27.6× across three repeats. For dispersed deletions the range was 24.8× to 31.1×. On the small beam, the cold cap method lost time and the all-Arb 160-bit trace had a prepared elapsed ratio of just 0.256×. The latter reached 2.54× on the largest beam. The [matched accuracy results](references.md) are important to these comparisons, especially for dispersed stress.

These are single-thread Linux measurements on a shared AMD EPYC machine. The choice of full solver matters. In a [separate 1,024-query comparison](trace-methods.md), ordinary floating condensation with a cached stress polynomial used about a fifth of the CPU time of the certified fixed-point implementation on the largest beam with both helpers compiled (5.71× speedup). Charging compilation reversed the ranking. Floating condensation provided no enclosure guarantee. The measured ratios against full reanalysis do not imply a speed advantage over all competing algorithms.

A different comparison used exact arithmetic for the **entire** reference problem. The following elapsed times include solving for all four outputs per design, before display export. Validation, log writing and generating random edits are outside the timers. The ratio is the time for the full reference divided by the local time. These single-pass results are sensitive to contention on the shared host.

| Small mesh, 2,048 edits each | Local setup | Full setup | Local mean | Full rational mean | Online ratio | Including setup |
|---|---:|---:|---:|---:|---:|---:|
| [Cap, high precision](exact.json) | 0.0997 s | 0.0432 s | 2.412 ms | 74.38 ms | 30.84× | 30.24× |
| [Ledger, dispersed](dispersed.json) | 0.0727 s | 0.0566 s | 0.313 ms | 47.21 ms | 151.01× | 135.68× |

The expensive [interaction refinement](interactions.json) consumed 216.52 CPU seconds for 2,048 queries plus 2.14 seconds of setup. Its much sharper bounds carried real cost. For the mixed-site study, two-anchor queries were charged 52.17 CPU seconds (identical queries use the previous strategy’s measured time) compared with 147.63 seconds for exact full solves. Building the two four-bucket anchors took about 5.59 seconds. The [quartic study](quartic.md) compares including preparation, and the [transfer study](port.md) includes a case where exact direct solution was faster.

## Chains and decisions

The [cap walk](exact.json) used seed 20261228. It made 691 additions, 691 deletions and 666 apex moves of one to eight units of $1/256$. There were 1,719 different designs and 183 to 195 active free coordinates. Each case used the current design against the same prepared exterior. A stress limit equal to the initial certified upper endpoint allowed **1,391 infeasibility proofs and 649 no-improvement proofs**. Seven proposals gave a better feasible upper bound and one was retained. The smallest recorded incumbent upper bound occurred at zero-based case 607, with reference compliance about 11.6060745163. Full solves found **zero false discards**.

The [dispersed walk](dispersed.json) used seed 20261229 and 1,024 deletions followed at various steps by 1,024 restorations. There were 1,940 distinct designs and at most one hole in each cube. Each of 64 excursions returned to the original interval exactly. Median **absolute** widths show the effect of net edit size.

| Outstanding holes | Work | Tip | Midspan | Stress |
|---:|---:|---:|---:|---:|
| 1 | 0.00480 | 0.0130 | 0.00143 | 0.294 |
| 4 | 0.0317 | 0.119 | 0.0323 | 0.755 |
| 8 | 0.0719 | 0.298 | 0.0844 | 1.14 |
| 16 | 0.132 | 0.590 | 0.204 | 1.54 |

The input walk continues after every screen. To test an actual search whose later proposals depend on accepted moves, [a separate fixed-mass study](stream.md) made 1,024 proposals. A ledger with exact fallback, a ledger with projected refinement and a full exact control accepted the same 29 changes. Work decreased 1.6244%. Total CPU times with setup, startup and all fallbacks were 11.58, 15.45 and 61.93 seconds. A tighter stress limit in [256 further proposals](stream_pressure.json) rejected two designs that would have improved work. This demonstrates safe decisions in both branches of the test. A separate [finite optimization proof](../report.md#8-a-finite-design-optimum-and-its-load-sensitivity) handles ties and a load change over all 1,296 choices.


## Defects found and corrected

The zero-miss statement above concerns the specified study and working inputs. During development, adversarial tests found genuine failures in earlier interfaces. They deserve separate accounting.

| Earlier behavior | Extent of failure | Current handling |
|---|---|---|
| NumPy signed-byte indices wrapped before the ledger addressed the field. | **96/180** single holes and **1,860/2,048** steps when replayed with those byte indices missed at least one output. The original experiment used Python integers. | Normalize indices before arithmetic. [All affected IDs and output directions](../audit/index.json), [full replay and repairs](../audit/INDICES.md). |
| Scalar comparisons and material assembly inherited NumPy precision or overflow. | Three wrong element matrices in the small regression, one false prune comparing $2^{53}$ to $2^{53}+1$, and one width-200 interval wrongly accepted. | Convert material data, endpoints and thresholds to exact numbers first. [Before](scalars-before.json) and [after](scalars-after.json). The [exhaustive byte-pair check](../audit/scalar_check.json) matched all 172,310 valid cases and refused all 89,834 invalid ones. |
| Calling the single-cut method with a previous cut still active in its public screen could silently mix two models. | Two false work boxes and one loss of the previous edit. [Exact inputs, outputs and earlier source](../audit/PAIR_PATCH.md#independent-checks-and-a-corrected-state-bug). | Refuse a nonempty screen before any change. Nine guarded calls preserved the prior edit. Clean-search transcripts matched exactly before and after the repair. |
| The optional brick low-level code could convert a lower endpoint one subnormal spacing too high with the nonstandard x86 DAZ flag. | The same subnormal example missed under **each of four rounding modes** in this unsupported environment. [Exact example and all mode counts](../audit/brick_ieee.json). | Use `from bricks.solver import Certificate`. The guarded interface refused all 1,320 FTZ or DAZ attempts and contained all 440 supported test values. |

A further low-precision test of the stress-adjoint extension found an avoidable refusal. At 16 bits one signed lower estimate crossed zero. The first of two rounded square roots could reintroduce a negative lower end. Choosing zero whenever positivity of the floor is undecided fixes it. The [earlier source](snapshot/taylor-before-zero.py.txt), [original reproducer result](../audit/taylor_rounding_initial.json) and [corrected result](../audit/taylor_rounding.json) are retained. The [independent audit](../audit/TAYLOR_EDGES.md) then passed all 3,555 boxes at 16, 64 and 160 bits. All 6,144 benchmark outputs were unchanged between versions.

[Additional API probes](../audit/P1.md#findings-and-boundaries) found that consuming a cell iterator twice could change compliance from 3 to 6. An orphan load on a retired support and an inconclusive stress-limit comparison could pass earlier checks. The code now snapshots cells and requires proved load and comparison conditions. [A separate count conversion defect](../audit/QUICK.md#count-conversion) made one refinement stop prematurely. The next conversion refused the input before returning a bound. It now uses Python integers throughout.

The general API now also checks mappings, finite values, rational conversion before stress arithmetic and stable input copying at certificate boundaries. Keep caller data and caches stable throughout a call. Avoid changing the process-wide FLINT precision or floating environment concurrently. The [input snapshots](snapshot/input-v1) document earlier file versions. A refusal or invalid model is a separate outcome and cannot support a design decision by itself.

## Systems with mechanisms

The [independent audit](../audit/P1.md#mechanisms-and-compatible-loads) includes all 32,768 scalar support patterns of a pair of face-sharing tetrahedra and additional degenerate-contact tests. Of 33,704 systems, 18,007 had at least one mechanism. All 497,515 finite readings and 81,069 unbounded readings agreed with the full nullspace checks. Every one of 19,708 incompatible-load witnesses extended to a whole-system mode with nonzero load work. These checks are separate from the random-edit count.

## Additional comparison

A supplemental [voxel study](brick.md) uses trilinear bricks and a different algorithm. It tests compliance alone. Its timings, accuracy criterion and use of global operations differ from the tetrahedral results above.
