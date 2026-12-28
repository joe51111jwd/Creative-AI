# Certified reanalysis after a local edit

**A local change need not have a local effect.** From the old displacement alone, no method can always give finite upper bounds for the requested outputs while inspecting only a bounded neighborhood. This remains true for supported 3D elastic solids. If the unchanged exterior is prepared once, a small solve does suffice. It can certify compliance, displacements at specified points and a smooth stress measure over the **whole** edited finite-element mesh.

[Illustrated brief](output/pdf/elasticity-bounds.pdf) · [Results and misses](results/README.md) · [Mathematical report](report.md) · [Lean proof guide](LEAN.md) · [Run the examples](REPRODUCE.md) · [Independent checks](audit/README.md) · [Replay proof terms](PROOFS.md)

**For the most complete Lean example, start with [the grid proof](grid.md) and [the 1,024-edit walk](results/tiny.md).** Lean checked these cases from tetrahedral assembly through equilibrium to the proposed bounds, then proved which design wins for every real tip limit in a 359-design set. The [small script](scripts/tiny.py) reruns the full rational solves.

## What I would use

| What is available | Method | What grows per candidate |
|---|---|---|
| Many edits in one region | [Condense the unchanged exterior](report.md#2-an-edit-local-query-after-preparing-an-exterior). Store its stress polynomial too. | Changed patch and interface |
| Edits can move among known sites | [Store inverse columns](report.md#5-edits-at-arbitrary-prepared-sites). Choose quadratic stress bounds or the full quartic. | Net edited coordinates since the anchor |
| Many distributed single deletions or restorations | [Balance the missing element forces](report.md#6-local-balance-without-a-dense-response-cache). For sharper stress bounds add [one stress adjoint](taylor.md). | Cells changed in this step, on the tested grid with at most one hole per cube |
| Many possible single deletions on the example beam | [Expand only the undecided patches](expanding.md). Pair free and fixed interface solves for the load and stress derivative. | Chosen neighborhood size. A separate full solve can be necessary if the largest patch leaves a tie unresolved. |
| Unknown future point readings | [Keep the inverse diagonal and one field](diagonal.md). | Residual entries touched and size of the new probe. Very loose in the [test](results/diagonal.md). |
| One old displacement, the old work, local data and an outside-load flag | [Compute the sharp work and signed ranges for an unknown PSD exterior](envelope.md). Widen the known patch if needed. | Known patch and probes. Some bounds can be infinite. |

Each method needs the stated input data and support conditions. Preparing global information costs time and memory. The local cost counts arithmetic at fixed precision, assumes the edit is identified and excludes global I/O. The general guarantee concerns the discrete equations for the specified data. [Those data alone cannot certify continuum outputs](report.md#why-discrete-inputs-do-not-certify-the-continuum).

**For the continuous solid**, [nine additional Lean results](continuum.md) give a way to transfer the bounds with admissible stresses balancing *all* continuum tests. The extension covers work, bounded linear readings and a smooth measure of stress averages. On a specially loaded layered solid, all 4,096 continuous output intervals passed comparison with the analytic solution over 1,024 random edits. Full 3D brick solves agreed with the discrete predictions. In every case discrete work, mean displacement and smooth stress differed from the exact continuum values.

## What was measured

Two random walks of 2,048 edits each were checked against full rational re-solves on a 3D clamped beam. One added and deleted tetrahedra and moved a boundary. The other removed and restored material throughout the beam. Both had **zero containment failures**. Across [19 smaller-system series](results/widths.md), 35,840 four-output boxes covered 8,768 distinct inputs. An [additional 1,024-edit study](results/points.md) put one probe inside the edit and one in the unchanged body. All 10,240 intervals, including vector magnitudes, were correct.

On the largest beam the [matched accuracy study](results/references.md) and [interleaved timings](results/timing.md) gave the following. The two point columns refer to signed readings. Widths are the median of $(U-L)/|Y|$ before display rounding.

| 6,048 body coordinates | Work | Tip z | Midspan y | Stress | Elapsed speedup |
|---|---:|---:|---:|---:|---:|
| Prepared cap, fixed point | 2.73e−11 | 6.57e−11 | 9.90e−10 | 3.27e−9 | 26.8× |
| Dispersed deletion ledger | 0.154% | 0.207% | 1.48% | 30.6% | 26.0× |
| [Ledger with stress adjoint](results/taylor.md) | 0.154% | 0.207% | 1.48% | 1.36% | 13.8× |

Ratios include preparation over 2,048 edits, with the helper compiled. The baseline refactors the entire banded stiffness in double precision and evaluates all outputs. Counting compilation gives 12.8× for the large cap, and only 0.639× on the small beam. In a [separate 1,024-proposal comparison](results/trace-methods.md), floating condensation was faster with the helper compiled and had no error guarantee. Counting compilation reversed that ranking. The stress adjoint had its own interleaved control timings. All 5,952 transitions ending with holes gave narrower stress intervals, with unchanged work and signed bounds. All 6,144 transitions across the three beams passed. The extra cost made it slower than full reanalysis on the small beam.

The [full residual proof](validation.md) and [ordinary rounding log](results/reference-rounding.csv.gz) explain an important discrepancy. Of 122,880 scalar comparisons across the three sizes and five original variants, double-precision full solves fell outside 27,730 raw intervals and 27,643 outward binary64 displays. The [87 differences between these counts](audit/raw_vs_display.csv) landed exactly on display endpoints. **Every verified full reference interval was contained.** The [difference log](results/double-outside.csv.gz) and [earlier implementation failures](results/README.md#defects-found-and-corrected) include the actual defects discovered during adversarial tests, including one false prune before the input handling was corrected.

### A complete search

I minimized smooth stress over [all 9,216 possible single removals](results/one-hole.md) on the largest beam. For this test I set upper limits on work and absolute tip z motion at 101% of the intact values rounded down to five decimal places. All candidates proved feasible. The unique optimum was tetrahedron **8889**, with zero-based numbering. Its smooth stress was about **0.0130% lower** and work about **0.0512% higher** than in the intact design.

**No edited full solves were needed to choose the winner.** The [expanding-patch method](expanding.md) used 705 local refinements on 2×2×2 cubes, 73 on 3×3×3 and one on 4×4×4. Once a sufficiently good upper bound was available, the first lower stress bounds sufficed to eliminate the other 8,511 candidates. Against ordinary banded reanalysis the **median elapsed speedup was 17.3×** across three paired runs, including setup. All initial, intermediate and final boxes contained the separately verified full references. [Lean checked the selection](examples/LocalCuts.lean) given the integer enclosures. [The grid proof of the ranking](certificates/CutResult.lean) still assumes five exact trial identities per cut. A [separate GMP calculation](audit/GRID_TRIALS.md) verified all 46,080 identities.

On a [different beam](results/one-hole.md#random-deletions-on-a-different-grid), 1,280 new random removals all passed fresh verified re-solves. Each cut received one randomly assigned larger patch, which reduced both work and stress widths. The median stress width fell from 0.225% to 0.00611%. On this smaller model the elapsed speedup against full verification was 2.25×.

An earlier policy required 654 verified full solves, avoiding 8,562. The [independent implementation](audit/CUT_SEARCH.md) applied verified rank-six updates to these 654 candidates, reaching the same conclusion in 12.53 CPU seconds and 147 MiB. This alternative still visits the global mesh for each surviving design.

## How to try it

**Quick check without installing anything.** From the complete archive, run `python3 -m scripts.verify_walks`. It uses only the standard library. It checks all 16,384 raw scalar intervals from the two main walks against the archived rational answers and reconstructs each edit and cap decision. For new full solves use the [reproduction commands](REPRODUCE.md#first-run).

For the full single-cut search, install [the requirements](requirements.txt) and run **`python -m scripts.showcase`** from this directory. It computes the intact fields and all decisions from scratch. Try `--max-side 1` to stop with 3,020 possible minimizers, or `--work 0` for an infeasible limit. The output distinguishes a feasible incumbent from a unique winner. The rational endpoints in its JSON are suitable for further comparisons.

The general demonstration needs Python and `python-flint==0.9.0`. Run `python -m scripts.demo` from the project root. It compares local with full solves and demonstrates both a compatible mechanism and an unbalanced load.

```python
from editbounds import Exterior
from editbounds.examples import beam_probes, beam_region, cap_region
from editbounds.model import ANCHOR, Design, Mesh

mesh = Mesh(2, 2, 2)
exterior = Exterior.prepare(beam_region(mesh), mesh.trace, beam_probes(mesh))
old = exterior.evaluate(cap_region(mesh, ANCHOR))
new = exterior.evaluate(cap_region(mesh, Design(192, (None,) * 4)))
print(new.binary64())     # outward display endpoints
print(new.lo[0] >= old.hi[0])  # cannot strictly improve work if old is feasible
```

Supply your own coordinates, tetrahedra, restraints and loads with [Region and Tet](editbounds/general.py). Include the full star of each moved node in the patch. Removed cells have zero stiffness, and orphan coordinates are retired. A load or reading that disappears needs a physical interpretation. If support is in doubt use [the exact rank-aware solver](editbounds/singular.py). An incompatible force has no equilibrium. A probe seeing a free mode can be unbounded even with finite compliance and stress.

**Rule for a search.** Keep a certified feasible upper objective. Prune when the candidate lower objective is at least that upper bound, or when a constraint lower bound exceeds its limit. Retain ties if needed. If overlap matters, refine locally and [fall back to a verified full solve](report.md#rule-for-a-full-solve) when precision, support, patch or width limits intervene. The [fixed-volume search](results/stream.md) accepted the same 29 moves as exhaustive re-solving on 1,024 adaptive proposals. The fastest policy used 141 full rational solves during the proposals, plus 27 to initialize the search.

## What Lean checks

Start with [`LocalEdit.Port.guaranteed`](LocalEdit/VerifiedQuery.lean). It proves existence and uniqueness of full equilibrium and simultaneous enclosures given the exterior and small-system certificate hypotheses. [The lower bound](LocalEdit/SolidProbe.lean) concerns adaptive access to independently hidden remote geometry. [The singular-system alternative](LocalEdit/Alternative.lean) distinguishes unbounded readings from absent equilibria. [The joint test](LocalEdit/Cut.lean) deals with a single signed constraint under an explicitly defined relaxation. [The proof guide](LEAN.md) distinguishes universal theorems, numerical witness checks and the trusted conversion of geometry to algebra. Python, compiled arithmetic, timings and the physical interpretation of the model remain outside Lean.

[Verification records](results/verification.json) cover the public library and the numerical witnesses. The [1,024-edit decision](results/tiny.md#choosing-a-design) uses nine exact solves for the original retrospective constraints on 359 equal-volume candidates. The median elapsed speedup against exhaustive exact evaluation was 2.93× across five pairs. The [complete tip-limit proof](search/Full.lean) uses additional measurements for tighter limits.

The Python test suite passed all **231 tests** in a clean copy. It and the standalone numerical validation have separate [reproduction commands](REPRODUCE.md). The compiled fast path is specialized to the example beam. The general rational and interval APIs accept other patch geometries.

## More evidence

* [One old solution, three patch sizes](results/envelope.md) and [complete screening in the relaxed model](envelope.md#8-exact-screening-including-tangencies)
* [A proved optimum among 1,296 designs and an exact load-switch threshold](report.md#8-a-finite-design-optimum-and-its-load-sensitivity)
* [Known methods and the scope of the contribution](report.md#10-relationship-to-existing-work)
* [Supplemental voxel experiment](results/brick.md) for the related example in the attached brief. This one covers compliance only and still traverses the global grid.
