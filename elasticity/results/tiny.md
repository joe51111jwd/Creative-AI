# One complete walk checked from the grid in Lean

**No containment failures in 1,024 single edits.** Every step used a new mask, a fresh exact global solve, a local balance certificate and its version with a stress adjoint. Lean proved the masks distinct and the solutions unique. It checked **16,384 scalar containments** counting both methods, four outputs and two representations of each interval. These are repeated checks on the same 1,024 equilibria. No assumed accuracy of a Python or floating-point solve enters this theorem.

[How the proof works](../grid.md) · [Exact records](tiny.jsonl.gz) · [Statistics](tiny.json) · [Selection](tiny-choice.json) · [Lean sources](../certificates/Walk.lean) · [Decision theorem](../search/Verdict.lean)

## What was sampled

The unit-cube mesh is $2\times2\times2$, clamped on $x=0$, with 48 affine tetrahedra, 54 free components and $\lambda=\mu=1$. The load is $(1/5,1/10,-1/4)$ at $(2,2,2)$. We measure work, $u_z(2,0,0)$, $u_y(1,2,0)$ and $(10^{-12}+\sum_e\operatorname{VM}_e^4)^{1/4}$ over active cells. The goal here is a complete machine-checked example on a challenging small body. Six or more holes were present for 828 of the 1,024 steps.

From the intact state, [the generator](../scripts/tiny.py) uses seed 1414090329 to choose among legal unvisited neighboring states. At each step it removes one path in an intact cube or restores the missing one. It also excludes revisits via the clamped-face equivalence of paths 3 and 5. The first walk completed without restarting. There were **515 deletions and 509 restorations**, all with exact zero stiffness on removed material. It is a correlated random walk. There is no assumption of independent uniform sampling over designs.

An independent full solve for each step used new integer assembly from signed Jacobians, solution of $60Kx=60f$ over the rationals, equilibrium and energy checks, then stress evaluation and a second assembly cross-check. [Lean](walk-replay.json) used the proposed common-denominator fields to check 55,296 equations with 42,560 retained tetrahedra. It recomputed the outputs and checked the raw and displayed intervals. A mutation test detected all eight deliberately corrupted records. The [archived input](tiny.jsonl.gz) uses an exact fourth **power** for the stress truth. Its bounds and the widths below use the fourth **root**.

## Bound tightness

Widths below are $(U-L)/|Y|$ before display rounding. No reference value was zero. The median averages the two central entries. The 95th percentile uses nearest rank. The midspan signal is small enough that its relative widths are particularly large.

| Method and output | Median | 95th percentile | Maximum | Median absolute width |
|---|---:|---:|---:|---:|
| Both, work | 20.92% | 42.36% | 55.61% | 0.0502 |
| Both, tip z | 121.13% | 259.82% | 375.15% | 0.2113 |
| Both, midspan y | 335.62% | 977.76% | 2,244.93% | 0.0946 |
| Basic stress | 102.11% | 144.42% | 164.44% | 0.9506 |
| Stress with adjoint | 43.98% | 91.28% | 111.28% | 0.4063 |

The stress adjoint narrowed every stress interval. In 722 cases it at least halved the width. The basic run took 0.176 s and the adjoint run took 0.340 s, counting their respective preparations. The full exact solves took 2.745 s, giving elapsed ratios of **15.60×** and **8.07×** in a single pass. This baseline includes assembly, output evaluation and internal checks of each full witness. Other validation, I/O, import and proof costs are outside the timing. [The larger beam comparison](timing.md) instead uses a double-precision full baseline.

## Choosing a design

I selected a **retrospective** question after looking at the records. Among the 359 visited designs missing exactly seven tetrahedra (volume $41/6$), minimize compliance with
$$
 |u_z(2,0,0)|\le0.145,\qquad |u_y(1,2,0)|\le0.03,\qquad S\le0.90.
$$
The conclusions cover that finite candidate set. This is not a claim of optimality over all possible holes or an out-of-sample estimate.

1. [The selection code](../scripts/tiny_choice.py) regenerates all 1,024 stress-adjoint updates and keeps the 359 qualifying boxes. It takes the smallest work upper bound as the first proposal. The timed function does not open the solved-record archive.
2. A full solve proves step **690** feasible. Rounding its work up to five decimal places gives a safe ceiling of 0.21379. Exactly 350 competing lower work endpoints exceed the ceiling. Their constraints never need to be evaluated by a full solve.
3. Of the eight additional solves, 844, 372, 370, 178 and 176 have work above the ceiling. Steps 366, 968 and 182 all violate the negative tip limit. This proves unique optimality. Full enumeration found exactly two feasible designs. **No unsafe prune** occurred.

| Zero-based step | Work | Tip z | Midspan y | Stress | Role at this limit |
|---|---:|---:|---:|---:|---|
| 690 | 0.213785449 | −0.144779635 | −0.024038409 | 0.856086447 | Unique minimum |
| 372 | 0.215590624 | −0.144391701 | −0.021777568 | 0.861553425 | Other feasible design |
| 366 | 0.213205709 | −0.147794994 | −0.023414128 | 0.859362736 | Unconstrained minimum |

The winning mask is `[4,0,1,2,0,5,2,6]` with 6 indicating an intact cube. The measured gap to the other feasible design is about 0.001805176. The [five alternating pairs](tiny-choice.json) gave a median elapsed speedup of **2.93×** (range 2.86–3.34×). Median individual times were 0.438 s for preparation, all 1,024 updates, ordering, screening and nine exact solves, and 1.301 s for all 359 exact solves. Both paths charge the volume filter. The speedup is the median of the paired ratios. Each timed screen paid for a fresh response setup. The six geometry-only stress-gradient formulas were cached across pairs. All pairs reproduced the same outcome. Comparisons with the archive took place after timing.

### Exactly where the winner changes

Let $a$ and $b$ be the absolute tip readings at steps 690 and 366. Keep the other two limits fixed. [The switch theorem](../search/Switch.lean) proves
$$
 0.14779499 < b < 0.14779500.
$$
For **every real** tip limit $t$ in $[a,b)$ the unique winner is 690. For every $t\ge b$ the unique winner is 366. This part uses the same nine exact evaluations at every limit.

The proof reuses the 350 eliminations. The remaining eight competitors of 366 all have work greater than 0.21321, while 366 has work at most that value. Every cheaper rival of 690 has tip magnitude at least $b$. These rational comparisons establish a switch without a search over a discretized list of limits. [The Lean verdict](../search/Verdict.lean) checks the two positions and applies both general theorems.

[The extended proof](../search/Full.lean) then reads the exhaustive equilibrium records and finishes the decision for all tighter limits. Define $c$ as the absolute tip reading at step 372. Exactly four equal-volume designs satisfy all constraints at $t=0.1483$. By [enumeration and monotonicity](../search/Frontier.lean) only those four can be feasible below it. Step 370 enters between 690 and 366 and is more expensive than 690. With all other limits held fixed this gives

| Exact allowed tip magnitude | Optimal step | Work |
|---|---:|---:|
| $t<c$ | Infeasible | — |
| $c\le t<a$ | 372 | 0.215590624 |
| $a\le t<b$ | 690 | 0.213785449 |
| $b\le t$ | 366 | 0.213205709 |

The thresholds are **exact rational readings**. They are approximately $0.144391701$, $0.144779635$ and $0.147794994$. `three_winners` places each strictly inside an interval of width $10^{-8}$, gives the three unique optimizers and proves the infeasibility range. `actual_positions` ties all four masks to the recorded indices. The [verification file](verification.json) lists the exact winner thresholds and work as numerator/denominator pairs under `tip_limits.step_tip_work`. This proof of the smaller limits uses more information than the timed nine-solve screen.

## Repeat the experiment

With the [dependencies and toolchain](../REPRODUCE.md) installed, the first two commands replay the numerical results. The remaining commands build the Lean proofs.

```sh
python -m scripts.tiny
python -m scripts.tiny_choice
lake build LocalEdit
python -m scripts.grid_proofs --walk-only
python -m scripts.walk_proofs --jobs 2
python -m scripts.walk_choice
python -m scripts.frontier_proofs
```

To check the archived proof inputs without building Lean, run `python -m scripts.walk_proofs --check-source`. This reconstructs the generated files from the compressed rationals and compares digests. It does not run the kernel.
