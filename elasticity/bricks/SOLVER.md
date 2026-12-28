# Compliance intervals from balanced forces on cube faces

A trial displacement can come from a rough approximation, from the preceding design, or from a fresh solve. The checker converts it to an integer witness and recomputes the work and residual from the input voxels. To bound the remaining error it sends each residual force, **including its moment**, through a tree of shared faces to a clamp. This avoids a mesh-dependent estimate of the smallest global eigenvalue. A one-cell bridge can make the bound wide. It cannot invalidate the construction.

The method reuses the incumbent field. It still scans the whole grid, builds a fresh face forest and checks every active cube. A case reaching the two-level solve also gets a fresh coarse factorization. This is a global comparison method for the supplementary Q1 experiment. It makes no locality guarantee for an edit far from the loaded nodes.

The claim concerns the exact finite-element problem specified in [BENCH.md](BENCH.md). The load means the exact binary64 input values. Grid refinement, uncertainty in the physical data, material failure, continuum modeling error and uncertainty in the supplied comparison threshold are outside this claim.

## Calling the solver

Run from the repository root with NumPy and a C++20 compiler that supports 128-bit integers. The tested configuration uses CPython on Linux with GCC. The native libraries compile into the ignored `__pycache__` directory on first use.

```python
import math
from fractions import Fraction
import numpy as np
from bricks.solver import Certificate, judge

cubes = np.ones((6, 2, 2), dtype=bool)
held = np.zeros((7, 3, 3), dtype=bool)
held[0] = True
force = np.zeros((*held.shape, 3), dtype=np.float64)
force[-1, :, :, 2] = -1 / 9
memory = {}
lo, hi, verdict = judge(cubes, held, force, math.inf, memory)

child = cubes.copy()
child[3, 0, 0] = False
limit = Fraction(hi) * int(cubes.sum()) / int(child.sum())
lo2, hi2, verdict2 = judge(child, held, force, limit, memory.copy())

cert = Certificate(child, held, force)
zero = np.zeros(3 * len(cert.free))
basic_interval = cert.bounds(zero)
```

The example uses an exact ratio from the incumbent **upper** endpoint, so a loss certifies that the child cannot improve the score. To certify a win against the actual incumbent, compare the child upper score with the incumbent lower score by the same rational arithmetic. Overlapping score intervals may require refinement. The copied dictionary leaves the incumbent untouched for that second comparison. The benchmark instead supplies one binary64 threshold per call and checks only the decision against that threshold.

- `cubes` and `held` are Boolean cell and nodal masks. A held vertex has zero displacement in all three directions. Nonzero forces must act on active free vertices.
- Every face-connected component must contain a cell with a completely fixed face. A valid mesh can consist of several separately anchored components. A component fixed only at isolated points is outside the supported class, even if those points suffice mechanically.
- `cert.free` indexes active free nodes in C order. `bounds` accepts a packed node-major field, either flat or with three columns, or a full nodal field of the same shape as the force. The checker sets held values to zero. `upper=False` computes only the floor and returns positive infinity for the other endpoint.
- Keep a fresh dictionary per stream. A winning field becomes the next warm start. A losing or undecided child does not replace it. The public entry point returns `wins` only for \(hi<L\), and `loses` only for \(lo\ge L\). An infinite positive limit asks for \(20\,hi\le21\,lo\) with finite endpoints. The zero-load case returns the exact zero interval.
- `unresolved` means there is no certified decision. Invalid geometry or arithmetic, an exhausted iteration budget, or an interval still straddling the threshold can produce this result. Inspect `memory["diagnostics"]`. Never count an unresolved call as a loss.

## Why the interval contains the exact answer

Write \(K u=f\) on the free degrees of freedom and \(C=f^T u\). Components at fixed nodes are understood to be zero in a displacement. Let \(R_e\) restrict a global displacement to the 24 components of cell \(e\).

### Local stiffness and coercivity

The material has Lamé coefficients \(\lambda=15/26\) and \(\mu=10/26\). For a corner \(i\in\{0,1\}^3\), let \(N_i\) be its trilinear shape function. Set \(G_{ij}^{ab}=72\int \partial_a N_i\,\partial_b N_j\). The one-dimensional factors of the integral are signed 1 for two derivatives, signed \(1/2\) for one, and \(1/3\) or \(1/6\) for none according as the bits agree or differ. Consequently

\[
 K_e=\frac5{1872}A,\qquad
 A_{ia,jb}=2\delta_{ab}\sum_k G_{ij}^{kk}+3G_{ij}^{ab}+2G_{ij}^{ba}
\]

is an exact integer representation, with corner index \(4x+2y+z\) and components \(x,y,z\) adjacent. The global integer matrix is \(A_g=\sum_e R_e^T A R_e\). [element.py](solver/element.py) and [mesh.hpp](solver/mesh.hpp) compute the entries. [element.json](solver/element.json) records the matrix.

Let \(R\) contain the three translation and three infinitesimal rotation fields. Zero nodal resultant and moment on a cell mean \(R^T q=0\). The exact matrix identities checked in [BrickIdentity.lean](../LocalEdit/BrickIdentity.lean) include \(A R=0\), \(T=16 I-R U^T\) and

\[
 399(32A-3T^T T)=V^T\operatorname{diag}(w)V,\qquad w\ge0.
\]

These give \(y^T K_e y\ge (5/78)\|Ty/16\|^2\) and \(q^T y=q^T Ty/16\) for balanced \(q\). Completing the square gives the local inequality

\[
 2q^T y-y^T K_e y\ \le\ (78/5)\|q\|^2. \tag{1}
\]

A zero-energy cell moves rigidly. On a shared face two such motions agree at four vertices, hence are the same. Indeed, the rotation of their difference has zero cross product with two independent edge directions, and the remaining translation vanishes at any shared corner. A fixed face removes all rigid motion. Repeating across the face forest proves positive definiteness of the free system.

### Trial field and lower endpoint

Choose \(d=2^s>0\) and a signed integer vector \(X\). The accepted displacement is \(v=1872X/(5d)\), so \(Kv=A_gX/d\) exactly. Define

\[
 Q=X^TA_g X,\qquad F=(df)^T X,\qquad c=\frac{1872}{5d^2}.
\]

Then \(v^TKv=cQ\) and \(f^T v=cF\). Take integer bounds \(F_-\le F\le F_+\) by bracketing each \(df_j\) between its floor and ceiling and respecting the sign of \(X_j\). Since \(C\ge 2f^Tw-w^TKw\) for every \(w\), optimizing over multiples of \(v\) gives

\[
 L_0=c\frac{\max(0,F_-,-F_+)^2}{Q}\le C
\]

when \(Q>0\). Use zero when \(Q=0\).

### An equilibrated load on each cell

Set \(r=f-Kv\) and \(g=2dr\). Start a breadth-first forest at completely held faces and visit adjacent cells through shared faces. Assign each free vertex to the first incident cell visited. Each cell has exactly one outgoing face, either toward its parent or at a clamp. For this face let \(p_e\) be its center and \(n_e\) a unit normal. Include all vertices owned by the cell or its descendants in

\[
 H_e=\sum_i g_i,\qquad J_e=\sum_i (2x_i-2p_e)\times g_i.
\]

Thus \(M_e=J_e/2\) is the moment about the face center. With \(z=x_i-p_e\) at each of its four corners, put

\[
 t_{e,i}=H_e/4+\big(M_e-n_e(n_e\cdot M_e)/2\big)\times z.
\]

The four \(z\) sum to zero and have rotational inertia \(I+n_en_e^T\). Hence these forces have resultant \(H_e\), moment \(M_e\), and squared norm sum at most \((\|H_e\|^2+\|J_e\|^2)/4\). Translating the moment to a different origin adds precisely the offset crossed with the resultant.

On each cell form \(2d q_e\) by taking its owned forces, adding incoming child transfers and subtracting its outgoing transfer. Each \(q_e\) has zero resultant and moment by construction. Internal transfers cancel as nodal forces. A root transfer does no work because its four nodes are held. In particular \(\sum_e q_e^T R_e w=r^T w\) for every admissible field \(w\).

There are at most eight contributions to a local scalar component, from one owned vector, at most six children and one outgoing transfer. By Cauchy–Schwarz and counting every transfer at most twice,

\[
 (2d)^2\sum_e\|q_e\|^2
 \le8\left(\sum_i\|g_i\|^2+2\sum_e\|t_e\|^2\right)
 \le4\left(2\sum_i\|g_i\|^2+\sum_e(\|H_e\|^2+\|J_e\|^2)\right).
\]

Call any upper bound on the last parenthesis \(B\). Apply (1) to \(y=R_e(u-v)\) and sum over cells. This bounds the residual energy \(r^TK^{-1}r\) by \(78B/(5d^2)\). The exact identity \(C=2 f^T v-v^T K v+r^T K^{-1}r\) now yields

\[
 \boxed{\quad L_0\le C\le
 \frac{1872(2F_+-Q)+78B}{5d^2}.\quad}
\]

The checker needs only tree sums of force and moment. The individual \(t_e\) and \(q_e\) may remain implicit. [Face.lean](../LocalEdit/Face.lean) checks the face identities in a right-handed frame with normal along z. [BrickBound.lean](../LocalEdit/BrickBound.lean) combines the real-arithmetic hypotheses, including the assembled equilibrium and norm budget, into the endpoint theorem. The Lean results leave the actual grid traversal, integer ranges, compiler, foreign function interface and binary64 conversion to the implementation and tests.

### Integer enclosures and overflow

[certificate.hpp](solver/certificate.hpp) computes \(Y=A_gX\) element by element with signed 64-bit entries. Each nonzero finite binary64 force is read as a signed integer mantissa times a power of two. Shifts give \(l=\lfloor df\rfloor\), \(h=\lceil df\rceil\), including subnormal loads and negative exponents. Write \(g_0=l+h-2Y\). Each component of \(g\) differs from its center by at most \(h-l\). For a node use the sum of its three component radii, \(e_i\), on every component. For a subtree let \(E=\sum_i e_i\) and \(D\) be the longest box side. The component radii for \(H\) and \(J\) are at most \(E\) and \(2DE\), since every doubled coordinate difference is bounded by \(2D\). The implementation sums moments about the grid origin and translates them exactly to each face.

To sum squares safely, put \(S=\sum_{i,a}(|g_{0,ia}|+e_i)\). Choose the smallest integer \(k\ge0\) with \(2DS<2^{48+k}\). Replace every component square by

\[
 2^{2k}\left\lceil\frac{|\text{center}|+\text{radius}}{2^k}\right\rceil^2.
\]

The common factor is restored with unbounded Python integers. Thus \(B\) is an upper bound even when many loads nearly cancel.

| Quantity | Checked or derived limit |
|---|---|
| Longest side, free vertices and active cells | Each at most \(2^{20}\), full nodal grid at most \(2^{24}\) |
| \(X\) and \(df\) | \(\|X\|_\infty\le 2^{46}\), \(\|df\|_\infty<2^{52}\) |
| \(Y\) | Each integer element row has absolute sum 472. At most eight rows contribute to a free component, giving \(\|Y\|_\infty<2^{58}\). Fixed reactions are never accumulated in a shared slot. |
| \(Q\), \(F_\pm\) | Absolute sums below \(2^{126}\) and \(2^{120}\), respectively |
| \(g_0,S,2DS\) | Component magnitude below \(2^{60}\), then \(S<2^{82}\) and \(2DS<2^{103}\). Even the two terms of a translated moment fit signed 128-bit arithmetic. |
| Sum before restoring \(2^{2k}\) | At most \(12\cdot2^{20}\) weighted squares of integers no larger than \(2^{48}\), hence below \(2^{120}\) |

With zero load the exact interval is returned immediately. Otherwise the force scale is chosen from the largest binary exponent of the load and reduced if needed for the trial. Floating calculations can choose any integer \(X\) passing the range check. Their errors cannot change the certified problem. [certificate.py](solver/certificate.py) forms the final two rational numbers with arbitrary-size integers, checks the binary64 conversions by exact cross multiplication and moves a rounded endpoint outward when needed. An overflowing upper endpoint becomes infinity. An overflowing positive lower endpoint saturates at the largest finite binary64 value.

### Hardware arithmetic condition and the observed failure

Use `from bricks.solver import Certificate` or `judge`. Both require gradual underflow. [checked.py](solver/checked.py) exercises a subnormal output and subnormal inputs at runtime. The wrapper refuses an incompatible environment and the judge returns `unresolved`. It never changes the caller's arithmetic mode.

An independent [mode probe](../audit/brick_ieee.json) found **four inward lower endpoints** when the fixed internal implementation in `certificate.py` was called directly under x86 denormals-are-zero (DAZ), with flush-to-zero (FTZ) off. The failure was the same example under each of the four rounding directions. On a unit cell fixed at x = 0, set packed \(f_{-1}=2^{-515}\) and \(f_{-4}=-\operatorname{nextafter}(2^{-515},0)\), all else zero. Use the negative of the rounded exact displacement. Under DAZ, `as_integer_ratio` read a positive subnormal as zero and accepted the inward lower value `0x0.07fded787120bp-1022`. The original files remain fixed for reproducibility. The public guard accepted and enclosed all 440 gradual-underflow trials and refused all 1,320 trials with DAZ or FTZ enabled.

## How a trial field is found

[proposal.cpp](solver/proposal.cpp) copies nodal values from the last winner wherever possible. At each new cell reached through a known face it fits a rigid displacement to the four known values and extends it to the new vertices. A scalar Rayleigh rescaling helps after a large edit. Two cheap block-Jacobi conjugate-gradient steps can reject a child before building a coarse system. If one more gain of the previous size could decide a loss, the screen may take four additional steps.

The remaining cases use a matrix-free fine operator and a two-level preconditioner. [support.hpp](solver/support.hpp) splits a coarse trilinear shape into separate functions on disconnected parts of its support. A union-find joins occurrences only through free nodes where the shape has positive weight. Two thin bars passing close together can then move independently. Coarse spacing is 2, 3, 4 or 5 cells, with transitions at 1,400, 5,500 and 25,000 free nodes.

[twogrid.hpp](solver/twogrid.hpp) groups equal projected element blocks and forms the Galerkin matrix \(P^T K P\) on x slices. A tiny diagonal shift \(10^{-12} I\) stabilizes a rank-deficient interpolation. A block tridiagonal Cholesky factorization solves this coarse system. The preconditioner uses two weighted block-Jacobi corrections on each side of the coarse solve. A floating prediction of the lower endpoint and tree cost decides when to call the exact checker. The fine matrix, shifted coarse solve, recurrence residual and prediction need no accuracy guarantee for the proof. Poor predictions can increase cost or leave a case unresolved. The default proposal stops after 240 iterations or repeated unsuccessful checks. Coarse storage is limited to \(2^{25}\) doubles in the factors and 3,072 scalar unknowns per x slice.

## Reproduction and checks

```bash
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 NUMBA_NUM_THREADS=1
sha256sum -c bricks/solver/CERTIFICATE.sha256
sha256sum -c bricks/solver/SOURCES.sha256
.venv/bin/python -m pytest -q bricks/solver
c++ -std=c++20 -O1 -g -march=native -fopenmp-simd \
  -fsanitize=address,undefined -fno-sanitize-recover=all -fno-omit-frame-pointer \
  bricks/solver/native_checks.cpp -o bricks/solver/__pycache__/sanitized
bricks/solver/__pycache__/sanitized
```

The tests reconstruct the integer sums using direct subtree moments in Python, verify the local spectrum by exact matrix polynomials, use independent rational reference solutions, exercise all six wall orientations and reproduce the nondefault arithmetic issue. The standalone sanitizer harness compares the fine operator with exact integer multiplication, tests rigid extrapolation, and checks 300 shifted Galerkin systems with and without support splitting.

The [independent review](../audit/BRICKS.md) includes a second derivation. Its [size-limit tests](../audit/brick_limits.json) reached all four accepted capacity limits. An affine witness on 1,048,576 free nodes returned the single exact value 4,642,262,876,160. An alternating maximum-magnitude trial used 123 bits for the energy and returned the uninformative interval from zero to infinity.

For the main comparison and independent references see [BENCH.md](BENCH.md). The optional variant study uses the same timer, solver inputs and reference scorer. Its first two ablations remove parent reuse or coarse support splitting. The final variant starts from zero on every design and always requests an interval with ratio at most 1.05. It never receives the benchmark threshold in `solve`. The archive retains the original stream threshold and the one actually supplied.

```bash
.venv/bin/python -m bricks.solver.ablate --stem bricks/solver/results/repeat
.venv/bin/python -m bricks.solver.ablate --stem bricks/solver/results/repeat --check
```

## What changed when features were disabled

This is a separate timed run on the [same frozen inputs](data/FROZEN.txt). The table gives milliseconds per child including initial designs. Each entry is the median of three whole-stream CPU means on logical CPU 2. The order rotated between repetitions.

| Treatment | Small | Large | Nasty |
|---|---:|---:|---:|
| Default | 4.445 | 32.454 | 2.074 |
| Disable parent reuse | 5.511 | 39.453 | 2.218 |
| Disable splitting of coarse functions | 5.892 | 38.597 | 1.956 |
| Start cold, request a full interval every time | 8.433 | 56.734 | 3.213 |

There were **zero failed calls and zero reference values outside the intervals**, even applying no tolerance, over 4,608 measured calls. The four treatments together took 47.475 CPU seconds inside the timer. The endpoints, decisions and step counts for each treatment and design repeated exactly.

The default skipped coarse setup for 130 of 247 losing children. The extrapolated trial alone settled 52 and further cheap iterations settled 78. By group, the combined counts were 84 of 137, 19 of 42 and 27 of 68 losses. Disabling reuse increased the mean cost in all three sets. Splitting reduced the cost on small and large, while the nasty set ran faster without it. These timings describe the tested streams. Three repetitions cannot resolve every small performance difference.

| Full intervals only | Designs including initial | Median hi/lo | Maximum hi/lo | ms per call |
|---|---:|---:|---:|---:|
| Small | 208 | 1.019123 | 1.048953 | 8.109 |
| Large | 66 | 1.016190 | 1.048505 | 51.576 |
| Nasty | 110 | 1.018988 | 1.048486 | 2.921 |

Across the 384 designs without a limit the median ratio was **1.018843** and the maximum was **1.048953**. A full interval requested this way still straddled the original threshold on 32 children. In the actual threshold task, the solver continued until the requested inequality held.

The [raw predictions](solver/results/variants.csv.gz), [summary](solver/results/variants.csv) and [settings and hashes](solver/results/variants.meta) are included. Run `.venv/bin/python -m bricks.solver.ablate --check` to recompute the scores from the archive. The [main comparison](BENCH.md) is the source for baseline speedups.

