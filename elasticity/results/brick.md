# Additional comparison on voxelized solids

The attached notes describe a speed problem on trilinear elements. I used that example to test another application of the compliance bounds. **The procedure here still touches the global grid.** It has a different cost model from the local trace and ledger algorithms. It supplies no certified point or stress result.

## Certificate

These tests use fully integrated unit cubes, $E=1,\ \nu=0.3$, homogeneous component restraints and a completely fixed square face on each face-connected component. Shared faces propagate rigid-motion constraints. The constitutive matrix is scaled once to give an exact integer element stiffness. A predicted displacement gives a variational lower endpoint and a residual. A forest of cell faces transports force and moment to the fixed faces, producing balanced local loads. A checked element inequality converts these loads into an upper bound on the residual energy. Consequently
$$
 2f^\top v-v^\top K v \le C \le 2f^\top v-v^\top K v+\widehat{r^\top K^{-1}r}.
$$
Optimizing over scalar multiples of $v$ can raise the lower endpoint. A two-level solve is used when the cheap trial is indecisive. Only the proposal calculation uses shifted coarse systems. The certificate always uses the active physical element matrix, with void cells absent.

See [the algorithm, proof and calling sequence](../bricks/SOLVER.md), [the Lean element proof](../LocalEdit/BrickCoercivity.lean), and the [independent review](../audit/BRICKS.md). Use the guarded `bricks.solver.Certificate` entry point to enforce gradual underflow. [The historical arithmetic failure](README.md#defects-found-and-corrected) is reproducible in an unsupported processor mode in the preserved lower-level code.

## Numerical threshold timing

The fixed suite had 24 initial designs and 360 children. It asked for a tight interval on the initial call, then a decision against a supplied numerical limit. The timings are medians of three one-thread CPU passes, including the cost of initial calls divided among the children. Both methods passed all benchmark calls. [Raw results and sampling details](../bricks/BENCH.md) explain the reference checks, starting proposals, accuracy and termination criteria.

| Cases | Children | Mean free coordinates | Median changed cubes | PyAMG ms/child | Checked ms/child | Ratio |
|---|---:|---:|---:|---:|---:|---:|
| Small | 200 | 9,496 | 171.5 | 216.63 | 4.55 | 47.56× |
| Large | 60 | 52,766 | 1,477 | 1,953.39 | 32.54 | 60.02× |
| Adverse | 100 | 2,812 | 76 | 63.76 | 2.08 | 30.72× |

Only one child in this suite was a single-cube edit. The no-limit candidate calls had median $U/L=1.02267$ and maximum 1.04726. The interval can be much wider for a cheap provable rejection. The ratios are against the measured PyAMG baseline on this AMD Linux host. Its large child-only time was 1.738 seconds, over three times the illustrative 0.46 seconds in the notes. Neither a cross-machine speedup over that earlier Apple test nor a generic speedup over other solvers follows.

## Comparing with the true incumbent

When minimizing $VC$ for solid cell count $V$, compare exact products of $V$ with the certified endpoints. If $U_j V_j$ is below every prior lower product, the new design strictly improves the best. A lower product at least the smallest prior upper product rules out improvement. Otherwise tighten the relevant child or parent intervals. An uncertain numerical reference threshold alone does not prove these statements.

A [separate run without supplied reference thresholds](../audit/BRICK_SCORES.md) certified all **10,720** child decisions and **10,048** final best designs per pass. Of these children, 2,980 needed at least one retry. Three passes agreed. Median CPU times per child including retries on the fixed suites were 5.717, 39.974 and 2.369 ms. An [independent integer reconstruction](../audit/brick_recertify.json) checked 23,761 intervals and 45,123,936 free equations.

The 10,000 additional H12 pairs had independent starting geometries and one child each. Numerical reference agreement was checked separately, with 18 near ties excluded during data construction. [The benchmark record](../bricks/BENCH.md#fresh-validation-on-10000-independent-wishes) explains that sampling. The decision method explicitly permits an unresolved comparison for new inputs with overlapping intervals.

## Extreme loads and unsupported cases

An independent [four-hour validation](../audit/BRICKS.md#four-hour-search) exercised 1,564,158 small grids. The support test refused the predicted 212,925. A refusal means the sufficient support condition was unavailable. The remaining 1,351,233 cases gave 10,178,463 trial intervals with zero containment misses, combining exact solves, exact zero cases and manufactured fields. These are separate from the speed tests. Of 4,603,413 infinite upper endpoints, 3,060,901 had true compliance above the largest finite binary64 value. In 1,542,512 the upper bound alone exceeded it. The [summary](../audit/brick_summary.json) retains the counts. See the [earlier subnormal defect and guarded API](README.md#defects-found-and-corrected) before using this code.
