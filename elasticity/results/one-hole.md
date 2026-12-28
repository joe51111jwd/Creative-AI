# Which single tetrahedron should be removed?

**The unique minimizing removal was ID 8889. The expanding-patch search certified that choice without a single global solve on an edited design.** It made global calculations once on the intact beam, then used only local numerical queries. The largest patch contained 64 of the 1,536 cubes. A separate exhaustive calculation independently verified every design.

The improvement in the objective was small, about **0.0130%** relative to the intact beam. The experiment tests whether tight decisions can be made reliably. A manufacturing recommendation would require additional checks.

## Problem fixed for the comparison

The beam is a $32\times8\times6$ array of unit cubes with six P1 tetrahedra per cube, $\lambda=\mu=1$, fixed plane $x=0$, and 6,048 free coordinates. The force is $(1/5,1/10,-1/4)$ at $(32,8,6)$. Delete exactly one of the 9,216 tetrahedra. Remove both its stiffness and its stress sample. No nodes become orphaned. The [support theorem](../LocalEdit/Perforated.lean) applies.

Minimize $S=(10^{-12}+\sum_{\text{active }e}\mathrm{VM}_e^4)^{1/4}$ subject to $C=f^\top u\le2.56687$ and $|u_z(32,0,0)|\le7.34288$. Also report $u_y(16,8,0)$. The two caps were chosen before the original search by multiplying the intact values by 1.01 and rounding down to five decimals. I chose these constraints for the example. The code represents them by exact fractions. All candidates have the same number of active samples. The comparison with the intact beam uses one fewer sample and cannot be interpreted as a guaranteed reduction in the largest individual stress.

With zero-based coordinates the ID is $6(48x+6y+z)+k$. Starting at $(x,y,z)$, follow three positive unit steps in order `xyz`, `xzy`, `yxz`, `yzx`, `zxy` or `zyx` for $k=0,\ldots,5$. The winning vertices are $(30,6,5),(30,7,5),(30,7,6),(31,7,6)$. The second choice uses a different ordering in the same cube. The [independent matrix check](../audit/CUT_SEARCH.md) found 9,168 distinct reduced stiffnesses. There are 48 pairs with identical free equations at the clamp. The search includes both IDs of every pair.

| Design | Work | Tip z | Midspan y | Smooth stress |
|---|---:|---:|---:|---:|
| Intact | 2.5414558374 | −7.2701866294 | 0.2893923529 | 0.867974295010 |
| **8889** | **2.5427575996** | **−7.2702150349** | **0.2893923574** | **0.867861159246** |
| 8887 | 2.5425140597 | −7.2700925086 | 0.2893921033 | 0.867898940589 |

These are rounded readings. [Exact endpoints](one-hole.json) prove a gap of more than $3.7781343\times10^{-5}$ to second place. Work rose about 0.0512% for the winning cut. The highest work was below 2.562121, and the largest absolute tip reading was below 7.285133. All service constraints therefore had slack. Full comparisons of every design to the intact beam found 273 lower and 8,943 higher smooth stresses. Every cut increased work.

## Three ways to establish the minimum

1. **Exhaustive control.** [Refactor and verify the full system](../scripts/one_hole.py) for every cut. The displacement is an integer vector divided by $2^{288}$, refined from a floating trial. The verification recomputes the integer residual and global stress moment. With $c=16\cdot90\cdot9216^2$ and residual one-norm $\rho$, the [work, point and stress radii](../validation.md) are $(11/20)c^2\rho$, $c^2\rho$ and $25c\rho$. The trial fourth root is bracketed on a $2^{-384}$ grid. This is a verified full solve under the stated stability and arithmetic assumptions.
2. **Local screen, then global verification.** Generate 9,216 [Taylor ledger](../taylor.md) boxes. Maintain a feasible best upper stress, sort by lower stress and skip candidates whose lower stress strictly exceeds that upper value. [Refine the rest](../editbounds/ranking.py) with the same verified full solver and intersect the intervals. This first search required **654** global solves and ruled out **8,562** by stress alone. The five originally undecided work checks, IDs 9211 through 9215, were proved feasible. All 654 trial records agreed with their control values, and the selective evidence alone separated first from the rest by over $5.3320\times10^{-7}$.
3. **Local screen and local verification.** With this example already studied, we developed the [larger-patch bound](../expanding.md). The measured implementation reads no control or previous search answers. Prepare an intact displacement and adjoints. Use the same first-stage boxes as above. Then [take the smallest eligible lower stress](../editbounds/patch_search.py), sharpen its work and stress with a pair of local problems for the displacement and another pair for the adjoint, and intersect the bounds. Reinsert the candidate if still eligible. A strict-separation test on the entire final table checks the result independently of the queue. No response of the edited system was cached before the timed search.

Only 705 designs needed a patch larger than one cube. The rest were excluded by their original lower stress once the incumbent had improved enough.

| Patch side in cubes | Candidates queried | Cubes per query | Largest possible local coordinate count before restraints |
|---|---:|---:|---:|
| 1, initial ledger | 9,216 | 1 | 24 |
| 2 | 705 | 8 | 81 |
| 3 | 73 | 27 | 192 |
| 4 | 1 | 64 | 375 |

The largest local system is at most $3(4+1)^3$ coordinates. The implementation stores up to 64 recently used local factor pairs. In the recorded runs there were 142 misses and 637 hits for 779 calls. Any failure of the local proof tests must be reported or sent for verification. A limit on patch size can leave overlapping candidates. This single experiment does not guarantee the same success on other models or limits.

The outward **local** interval for the winning stress is $[0.8678584280906265,0.8678765794189297]$. The next smallest lower endpoint, at ID 1944, exceeds the winner's upper endpoint by $2.46377\times10^{-7}$ or more. ID 1944 is the closest challenger **by bound**. The true runner-up is 8887. The [standalone Lean proof](../examples/LocalCuts.lean) checks the entire outward integer table using cutoff $867876579419/10^{12}$. The theorem assumes that the physical outputs lie in the submitted rows. Its [generator](../scripts/patch_choice.py) uses only the local run.

## Verification and widths

[All checks](patch-check.json) found **zero failures**. For each of 9,216 cuts the initial and final boxes contained all four inner intervals from the full solve, both before and after outward binary64 export. The same check succeeded after every one of the 779 separate refinements. Signed intervals were inherited unchanged from the initial screen. Every active set in the queue came from the measured proposal sequence. Three fresh executions produced the same byte digest for every initial box and every intermediate record. An [independent assembler](../audit/CUT_SEARCH.md) arrived at the same winner and second place. It checked all 9,216 cuts with integer residuals and 24 selected cuts plus the intact model by a different high-precision sparse solve.

Widths below use the entire raw interval divided by the smallest absolute value in the full reference interval. None of these references contains zero. The displayed quantiles are rounded percentages. Pressure to decide only the winner leaves some rejected candidates with wide stress bounds.

| Output | Initial median | Final median | Final 95th percentile | Final maximum |
|---|---:|---:|---:|---:|
| Work | 0.008025% | 0.007308% | 0.04885% | 0.4130% |
| Tip z | 0.008848% | 0.008848% | 0.1292% | 0.8690% |
| Midspan y | 0.03247% | 0.03247% | 0.7711% | 10.75% |
| Stress | 0.05891% | 0.05359% | 0.4118% | 12.82% |

The [full-control archive](one-hole-full.jsonl.gz) contains the trial moments, centers and residual norms. The full reference widths are much smaller, all relative widths below $3\times10^{-60}$. The control does not store all 9,216 displacement vectors. They can be recomputed. The [earlier selective archive](one-hole-search.jsonl.gz) and [local-only archive](patch-cuts.jsonl.gz) permit separate replays without consulting any control answers. [The independent algebra checks](../audit/PAIR_PATCH.md) describe two stale-state failures in a development version. Clean runs were unaffected. The guarded version rejected all nine dirty calls in that test and preserved their pending edits.

[The large-grid proof](../certificates/CutResult.lean) uses the full residual summaries to establish the ranking on the stated mesh. It requires five trial identities per cut. The [independent GMP audit](../audit/GRID_TRIALS.md) recomputed all 46,080 identities exactly. For the distinction between that check and the complete small-grid theorem, see [the proof guide](../grid.md).

## Time for the complete choice

These measurements used the [shared Linux host](machine.json), a single logical CPU per run and one BLAS thread. Timers charge the assembly and preparation required by each method. They include the query sequence and the search decisions for selective methods. The full control counts setup and all full solves. Its postprocessing to order the controls is excluded. Imports, final scoring and log serialization are excluded. Processor contention differed across runs.

| Method | Global edited fields | CPU seconds | Elapsed seconds | Repetitions |
|---|---:|---:|---:|---:|
| [Exhaustive verified refactorization](one-hole-full.json) | 9,216 | 999.72 | 1,029.17 | 1 |
| [Screen then verified refactorization](one-hole-search.json) | 654 | 90.42 | 93.42 | 1 |
| [Independent dense inverse updates](../audit/cut_search_time.json) | 9,216 | 28.70 | 29.30 | 3 |
| [Screen then dense updates](../audit/cut_search_hybrid.json) | 654 | 13.70 | 16.85 | 3 |
| [Screen then rank-six updates](../audit/cut_search_rank6.json) | 654 | 12.53 | 12.55 | 3 |
| [Screen then local patches](patch-runs.json) | **0** | **9.81** | **11.43** | 3 |

The first two sweeps were run separately, partly concurrently on CPUs 2 and 0. The original local scan with setup took 7.12 CPU seconds. Screening cut total elapsed time by a factor of 11.02 with the same high-precision solver. For repeated methods the table gives medians of separate processes. The three all-local elapsed times were 9.83, 11.43 and 12.16 seconds, each pinned to CPU 2. The largest resident size was 137.54 MiB. Both the rank-six and dense methods still visit global fields on each refinement. Their [memory and work counts](../audit/CUT_SEARCH.md) explain the trade-offs. The 90.08× elapsed ratio from the first to the last row compares **certifying a minimum** with computing much more accurate outputs for **every** candidate. The two runs have different precision targets.

### Comparison to ordinary full solves

A [second benchmark](../scripts/patch_float.py) ran exhaustive `BandedFull` and the entire local policy as three pairs of fresh processes on CPU 2, alternating which ran first. Each used one BLAS thread. The full solver reused the fixed assembly, refactored each changed matrix with LAPACK DPBSV, evaluated all four outputs and selected the lowest feasible stress. Both clocks include setup and selection. The local runs reproduced the original transcript exactly.

| Pair | First method | Full elapsed s | Local elapsed s | Ratio | CPU ratio |
|---|---|---:|---:|---:|---:|
| 1 | Full | 176.55 | 10.21 | 17.29× | 19.67× |
| 2 | Local | 164.66 | 10.86 | 15.16× | 18.90× |
| 3 | Full | 210.47 | 11.46 | 18.36× | 19.30× |

The medians of paired ratios were **17.29× elapsed** and **19.30× CPU**. Both methods selected 8889. This is the preferable comparison for speed against a practical full floating solve. Other solvers, hardware, domains and tolerances may give very different results. The faster rank-six method in the previous table is a useful competing verified algorithm. Its times were measured separately.

All [36,864 ordinary outputs](patch-double.jsonl.gz) fell inside both initial and final local intervals. All 36,864 were outside even the minimal binary64 brackets of the high-precision references. The [complete index](patch-double-differences.csv.gz) uses zero-based cut ID and output component, in the order work, tip z, midspan y, stress. The largest absolute discrepancies by component were below $2.72\times10^{-11},9.68\times10^{-11},4.27\times10^{-12},6.62\times10^{-12}$. [Per-repeat timings](patch-double-runs.json) and [the comparison report](patch-double-check.json) are separate from the main random-walk floating discrepancy counts.

## Random deletions on a different grid

After developing the expanding-patch calculation we kept its code fixed and changed the beam to $14\times5\times4$ cubes, 1,260 free coordinates. Python seed 2026122828 sampled **1,280 distinct removals** without replacement from 1,680 possibilities. A separate random draw assigned 467, 420 and 393 of them to patch sides 2, 3 and 4. Each had a fresh, high-precision verified full re-solve. There was no winner selection. Every test used both the initial screen and exactly one expanded patch. The [holdout reader](../scripts/patch_random.py) recomputes the reference intervals directly from the saved residuals.

All 1,280 tightened both work and stress. [Zero containment failures](patch-random.json) occurred in the initial boxes, separate work or stress refinements, final intersections or binary64 exports of the boxes.

| Output | Initial median | Refined median | Refined 95th percentile | Refined maximum |
|---|---:|---:|---:|---:|
| Work | 0.05153% | 0.001461% | 0.04670% | 0.5966% |
| Tip z | 0.06747% | 0.06747% | 0.8534% | 4.006% |
| Midspan y | 0.4389% | 0.4389% | 7.606% | 56.03% |
| Stress | 0.2247% | 0.006113% | 0.2051% | 3.048% |

One pass on CPU 1 used 11.26 CPU seconds locally and 25.07 for full verification including setup. Corresponding elapsed times were 26.62 and 59.99 seconds, a ratio of 2.25. This run experienced high contention. Each local call included a directed binary64 display. The full control used the 288-bit residual reference, with much higher precision. [All 1,280 records](patch-random.jsonl.gz) are available. These counts do not enter the original walk totals.

## What Lean checked

The [patch theorems](../examples/Patch.lean) treat exact and perturbed fields. Two independent integer tables check ID coverage, feasibility and uniqueness from interval hypotheses. One records the [654 full refinements](../examples/SingleCut.lean), the other the [779 local refinements](../examples/LocalCuts.lean). They agree on the minimizing ID. The [control-to-table proof](../examples/CutMargins.lean) derives the comparisons from full-system trial summaries, the residual estimate and an explicit `Instance.Matches` hypothesis. The same hypothesis includes stability and the stress-error inequality. It does not assume the inequality between candidates. Geometry, material conventions, computed summaries and the Python queue and timings cannot be inferred from the formal integer table alone. See [the verification guide](../LEAN.md) and [replay commands](../REPRODUCE.md).
