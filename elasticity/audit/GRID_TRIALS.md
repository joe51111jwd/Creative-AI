# The five trial identities for all single cuts

[CutResult.lean](../certificates/CutResult.lean) proves a conditional result.
Its remaining hypothesis supplies a trial vector for each cut with five
specified measurements, defined in [BeamRecords.lean](../certificates/BeamRecords.lean).
This audit tests that hypothesis by exact integer arithmetic outside Lean.
The trial generator is shared with the original experiment. The measurement
code uses a separate implementation of the grid, material law and assembly.

**All 46,080 comparisons matched exactly.** Each of the 9,216 cut IDs
passed all five equalities. All 72 hash-checked Lean source batches
contained the corresponding archived values. There were 9,168 distinct
field digests, with exactly the 48 repeated pairs explained below.
The refinement completed in seven steps for 107 cuts and eight for 9,109.
This is independent arithmetic evidence for the trial data. The Lean
theorem retains the trial hypothesis.

## Reproduction

Run from the repository root. The first command needs only Python's standard
library. It checks file hashes, row coverage, the five comparison flags, the
digest of each archived measurement tuple and the chain of field digests.
The fields are omitted to keep the log small. To verify field contents, use
the second or third command.

```sh
python3 audit/grid_trials.py --check
.venv/bin/python audit/grid_trials.py --ids 0,3,5,8889,9210,9215
.venv/bin/python audit/grid_trials.py --run --cpus 0,1
```

Omit `--cpus` for a single worker, or supply available Linux CPU indices.
Regeneration needs the project's Python numerical dependencies, a C++17
compiler called `g++`, and GMP headers and libraries including `gmpxx`.
The driver compiles [grid_trials.cpp](grid_trials.cpp) in temporary storage,
limits BLAS to one thread per worker and compares every regenerated field hash
and measurement to the frozen records. A different LAPACK implementation or
CPU can change rounded trial proposals. Such drift is reported as a failure
of exact reproduction, even if the alternate field would yield valid bounds.

[patch-margins.json](../results/patch-margins.json) identifies the exact
compressed archive and the SHA-256 digests of all 72 generated Lean batches.
If those sources are available from `scripts.patch_margins`, the following
command also verifies each batch digest and parses its numeric constructors
independently of the generator. It checks the cut index, scalar constants,
residual and the four central values in the core receipt for every row.

```sh
python3 audit/grid_trials.py --check --receipts .work/patch-replay
```

For initial publication in a tree without the two audit output files,
use the full command with `--record --receipts .work/patch-replay`.
This option refuses to overwrite the evidence. Ordinary replay commands
leave the published log and summary unchanged.

## Independent calculation

[grid_trials.py](grid_trials.py) subclasses `Refiner` and intercepts
`exact_moment` to capture the integer displacement vector on the final
refinement step. It skips that routine's original moment evaluation. The
checker reads only the cut index and those integers. It ignores the solver's
reported residual and readings, and uses no stiffness, geometry, material
or stress tables from the solver. The archive order and the step count are
additional reproducibility checks.

Write $D=2^{288}$, with integer free field $X$ representing $w=X/D$.
The plane $x=0$ is zero. The free index at $(x,y,z)$, component $j$,
is $3((9(x-1)+y)7+z)+j$ in zero-based coordinates.
For each unit cube at $(a,b,c)$, enumerate the six permutations of the
coordinate axes lexicographically. The checker skips path $k$ precisely
when $6((8a+b)6+c)+k$ equals the input cut. It also checks the six edge
tables in [CubeData.lean](../LocalEdit/CubeData.lean) against the same
enumeration. Each path runs from the low to the high corner. For a step
along axis $t$, set $G_{jt}=X_j(\mathrm{head})-X_j(\mathrm{tail})$.
This is the scaled P1 gradient since the edge is a unit coordinate vector.

* For unit Lamé parameters the integer stress is
  $S=G+G^T+\operatorname{tr}(G)I$. The strain energy uses volume
  $1/6$, so the contribution to $6D K w$ is column $S_{:t}$ at the
  head of each step and its negative at the tail. The checker forms the
  residual with the opposite signs, discards clamp reactions and includes
  the force $f=(4,2,-5)/20$ at $(32,8,6)$. After summing signed nodal
  contributions it takes the absolute value of each free component and
  sums with denominator $60D$.
* The work numerator over $20D$ is $(4,2,-5)\cdot X(32,8,6)$.
  The two signed readings over $D$ are $X_z(32,0,0)$ and
  $X_y(16,8,0)$, at indices 5861 and 3004 respectively.
* Put $q=3\sum_{j,t}S_{jt}^2-(\operatorname{tr} S)^2$.
  This equals twice the squared von Mises stress times $D^2$.
  The exact fourth moment is
  $10^{-12}+\sum_{\text{surviving tets}}q^2/(4D^4)$.
  The extra term is the fourth power of the regularizer $1/1000$.
  Stress samples carry no volume weight. Checking this rational moment
  before taking two square roots gives the required peak identity without
  rounding a radical.

The wrapper compares the five integer numerators at fixed denominators
against the archived rationals by exact division and equality. Every worker
also checks the zero field and a signed unit displacement at the loaded
corner. In the latter case only six elements can contribute, with four
shear terms of 9 and two normal terms of 16 in the unregularized moment.
The tests remove one of each type and a remote tetrahedron.

## Compact evidence

[grid_trials.json](grid_trials.json) records the inputs, scales, software,
thread counts and run totals. Each line of
[grid_trials.jsonl.gz](grid_trials.jsonl.gz) contains the cut index,
refinement steps, two SHA-256 digests and a comparison mask. The field hash
covers 6,048 consecutive 40-byte signed little-endian integers in free
coordinate order. Oversized integers raise an error. The second hash
covers the cut index then the five integer numerators in the order residual,
work, tip, mid, moment, written as ASCII decimal integers separated by
single spaces with no newline. Bits 0 through 4 in that order give a mask
of 31 on success. The aggregate hash covers the concatenated binary field
digests in cut order.

Repeated fields are expected at the clamp. For cube indices $0\le c<48$,
both omitted paths $6c+3$ and $6c+5$ have their first two edges on
$x=0$ and the same final edge in the positive $x$ direction. Their
strain maps agree on the entire free space. Each deletion therefore changes
the free stiffness and the fourth-moment function by the same amounts as its
partner. The checker keeps both IDs in the enumeration.
