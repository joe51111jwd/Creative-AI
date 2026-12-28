# Choosing displacement probes after preparation

[This fallback](../scripts/diagonal.py) retained two 54-entry vectors and let the caller request any free component after the edits. **All 55,296 component intervals included zero. Every stress lower bound was zero.** The calculation was reliable but too loose to establish displacement signs or to discard candidates by a positive lower stress threshold.

The [proof and limitations](../diagonal.md) explain the best possible work ceiling in a relaxation that knows only the inverse diagonal, energy comparison and residual. [Lean](../geometry/Prepared.lean) checks all 55 preparation fields and proves a simultaneous guarantee for all allowed masks.

## What the ledger certifies

Use the [tiny walk](tiny.json) on $2\times2\times2$ unit cubes with six Kuhn tetrahedra per cube, $\lambda=\mu=1$, $x=0$ clamped, fixed corner load and at most one loss per cube. Write $v=K_0^{-1}f$, $D$ for the assembled loss, $K=K_0-D$, $r=Dv$ and $e=K^{-1}r$. The current solution is $v+e$. Exact symmetric elimination checks $K_0>0$ and the six local inequalities implying $K_0\preceq11K$ by addition and restriction. See also the [stronger cube comparison](../LocalEdit/CubeOrder.lean).

Store $v$ and $t_i=2^{-160}\lceil 2^{160}\sqrt{(K_0^{-1})_{ii}}\rceil$. For $\eta=\sum_i t_i|r_i|$, Cauchy–Schwarz in the intact inverse form gives $r^\top K_0^{-1}r\le\eta^2$. Inverse ordering and a second Cauchy–Schwarz inequality give
$$
 \|e\|_K^2=r^\top K^{-1}r\le11\eta^2,\qquad
 |e_i|\le\sqrt{(K^{-1})_{ii}}\|e\|_K\le11t_i\eta .
$$
Work equals $f^\top v+v^\top Dv+\|e\|_K^2$. For the surviving stress samples the [energy estimate](../report.md#general-residual-and-complementary-bound) gives $|S(v+e)-S(v)|\le\sqrt{18\cdot11}\,\eta\le15\eta$. Subtract the missing trial contributions from the intact fourth moment including $10^{-12}$, enclose its fourth root on a $2^{-160}$ grid, expand by $15\eta$ and clip the lower endpoint at zero.

Each edit updates only its tetrahedron's free force entries. On changing entry $r_i$ to $r'_i$, add $t_i(|r'_i|-|r_i|)$ to $\eta$ exactly. Opposing forces cancel before taking absolute values. Updating work and the moment also needs only the changed elements. An individual reading has constant arithmetic cost, a sparse signed row costs one term per entry. These counts exclude growing rational bit lengths.

~~~python
from scripts.diagonal import Diagonal
state = Diagonal.prepare()
state.set_cell(6, 4)
print(state.read(29), state.weighted({0: 1, 53: -1}))
state.set_cell(6, None)
~~~

## Checks and widths

Each of the 1,024 masks was distinct. The [archive](tiny.jsonl.gz) and three fresh exact [full-solve](../scripts/tiny.py) passes agreed on every displacement numerator, denominator and output. The [results](diagonal.json) record zero rational or outward binary64 containment failures over 55,296 components, 1,024 work readings, 1,024 rooted stresses and 1,024 signed two-component combinations in each format. Stress comparisons use fourth powers. A separate audit rebuilt the residual and totals after every step and verified exact restoration.

Widths below are raw endpoint differences. Relative widths divide by absolute true value and are ratios. All denominators were nonzero. The all-component row pools all queries, including small readings that magnify the ratio.

| Reading | Median width | Max width | Median relative | Max relative |
|---|---:|---:|---:|---:|
| Work | 1.9073 | 4.9379 | 7.865 | 18.57 |
| Tip z | 14.187 | 22.828 | 82.32 | 134.1 |
| Midspan y | 8.9350 | 14.377 | 285.0 | 1,212 |
| Smooth stress | 7.0510 | 10.840 | 7.479 | 11.03 |
| All free components | 8.5155 | 22.828 | 93.39 | 1,469,729 |

On the same masks the original and [stress-adjoint](../taylor.md) ledgers had median relative stress widths 1.021 and 0.440. They store three and four intact response fields for their fixed probes (243 and 324 entries including the clamp), plus nine and twelve endpoint pairs per active cube. The diagonal ledger retains 108 free field entries, three totals, at most 51 nonzero residual entries observed and up to eight active hole IDs. These counts omit common geometry, templates and object overhead. The exact setup used a temporary dense 54-by-54 inverse, verified its product with $K_0$, then discarded it.

## Supplemental timing

| Pass | Setup CPU s | Query CPU s | Total CPU s | Total elapsed s |
|---|---:|---:|---:|---:|
| Work, two points, stress | 0.0719 | 0.1421 | 0.2141 | 0.2141 |
| Work, 54 components, stress | 0.0750 | 0.5374 | 0.6034 | 0.6035 |
| Fresh full exact witnesses | included in each query | 3.3341 | 3.3341 | 3.3589 |

Separate medians of three passes of 1,024 edits on one logical CPU with one BLAS and FLINT thread. Totals include preparation. Imports, validation against the archive, output conversions and logging were excluded. The full solver reassembles, solves exactly and checks internal equilibrium on every query. The different precision targets and separate timing windows preclude a matched speedup claim.

Run `python -m scripts.diagonal --check` from the project root to replay without writing. To measure anew, copy `results/tiny.json` and `results/tiny.jsonl.gz` to a fresh folder and pass `--run --folder FOLDER`. Existing `diagonal.json` is protected against overwriting.
