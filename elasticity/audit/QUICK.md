# Review of the two cap accelerators

Two preprocessing routes feed the same small fixed-point kernel. [FastCache](../editbounds/fast.py) reduces the ordinary Arb cache and falls back to that higher-precision cache on unsupported range, geometry or pivot tests. [QuickCache](../editbounds/quick.py) prepares the exterior fields by residual refinement and contracts the stress polynomial directly. Its fixed-point range or pivot failures require escalation by the caller.

## Online integer operations

The [native code](../editbounds/fast.cpp) uses signed 64-bit endpoints with 48 fractional bits. The stored real range is \([-32768,32768-2^{-48}]\). Products of endpoint integers have magnitude at most \(2^{126}\). Division via scaling needs at most \(2^{111}\) in its numerator. Both fit a signed 128-bit temporary, even after sign changes. Negative signed shifts use the C++20 rule of rounding down. The kernel checks every narrowed endpoint. It rejects division by a pivot whose lower endpoint is nonpositive.

For validated cap parameters, coordinate differences are at most 512 in integer units. Each gradient cofactor component has magnitude at most \(6\cdot512^2\). Thus each stiffness numerator has magnitude at most \(1024\cdot5(6\cdot512^2)^2<2^{54}\). The denominator is below \(6\cdot256^2(6\cdot512^3)+1<2^{49}\). The stress numerator and all dot and cross products also fit signed 64 bits. These bounds justify the geometric arithmetic before interval conversion.

The solver stores the symmetric Schur complement in the lower triangle. It writes multipliers into the upper triangle while retaining the original eliminated column entries for back substitution. The interval pivots certify positivity through elimination. A second solve bounds the actual error of a chosen point in the first box, using the exact same system and an enclosed residual. Both resulting boxes enclose the full solution, so intersecting them preserves containment. The moment polynomial uses one term per sorted degree-four multi-index. Thirteen augmented trace entries give 1,820 terms. Any common exact center is valid for shifting the polynomial and its argument.

[The arithmetic test](fast_check.py) compared 131,784 interval operations, including rejection cases, to direct rational endpoint formulas at signed extremes and randomly sampled pairs. It then compared the optimized and undefined-behavior-sanitized builds on all 2,048 archived cap designs and 1,345 freshly assembled full rational systems. Every returned result enclosed all four outputs, including binary64 exports. Of the extra designs, 1,224 took the fixed-point path and 56 reached a range limit. Another 65 had unsupported parameters or geometry. The latter two groups passed through the ordinary fallback. [Recorded results](fast.json) include the build source digests.

## Residual preparation

For a principal block \(K\), the refinement uses integer \(A=60K\), scaled right hand sides \(F\) and a current integer matrix \(X\) approximating \(2^p A^{-1} F\). For every correction \(D\) and shift \(s\), the updates

\[
 X'=2^sX+D,\qquad R'=2^sR-AD,\qquad p'=p+s
\]

preserve \(R=2^pF-AX\) exactly. Each row sum of absolute entries of \(A\) is below \(2^{17}\), and \(|D_{ij}|\le 2^{44}\) is checked. Every partial sparse product is below \(2^{61}\), while \(2^sR\) is below \(2^{62}\) in magnitude. Subtraction fits signed 64 bits. The unbounded-size \(X\) uses Python integers.

For the intact unit beam with \(M\) tetrahedra a face path from a clamped triangle has at most \(M\) steps. Element diameter is at most \(\sqrt 3\). Volume \(1/6\) and unit Lamé parameters imply the Frobenius norm of each symmetric gradient is at most \(\sqrt 3\) times the global energy norm. Across a common triangle the affine gradient jump has rank at most one. Zero extension on the clamped face supplies the first jump. These facts give the hypotheses of [path stability](../LocalEdit/Reference.lean) with the coarser constant \(C=90M^2\). Holding the trace fixed in the error problem preserves this estimate. For a block of order \(n\), each displacement component error is bounded by

\[
 \frac{C^2 n\max_{ij}|R_{ij}|}{60\cdot 2^p}.
\]

The [independent check](quick_check.py) assembled the full stiffness, formed the principal systems, solved 13 rational right hand sides on each of four meshes, and checked the exact residuals and radii. It verified 6,084 response entries, 732 condensed coefficients including point responses, and every one of 7,280 quartic coefficients. The second contraction forms the 169 ordered quadratic entries from the full stress tensors, uses all \(13^4\) ordered terms and sorts exponents only at the end. The optimized and sanitized native preprocessing returned identical packed integers. [Recorded results](quick.json) include maximum integer residuals and all evaluation counts. The separate [quick ledger check](reversals_quick.json) repeats the direct recovery and reversal tests with the three-column residual setup.

### Count conversion

An early preprocessing version accepted NumPy dimensions that allowed the residual budget and stopping test to overflow. For dimensions \((12,4,4)\) as NumPy signed 64-bit integers, the internal refinement stopped at 64 bits with a wrapped budget numerator of 1,870,034,464,394,969,088. In this environment the subsequent FLINT rational conversion rejected the NumPy scalar before any public box was issued. Normalizing dimensions and the element count to Python integers corrected this. Python, NumPy 32-bit and NumPy 64-bit integer inputs now all take four steps and reach 128 bits with numerator 6,840,717,579,116,347,392,000.

These checks exercise the actual implementations on the recorded cases. They leave the compiler, libraries, exact assembly correspondence, and implementation of the hypotheses outside the Lean kernel.

~~~bash
export PYTHONDONTWRITEBYTECODE=1 OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
.venv/bin/python -m audit.fast_check
.venv/bin/python -m audit.quick_check
.venv/bin/python -m audit.reversals --quick
~~~

## Archived accelerated streams

[The archive checker](fast_streams.py) reconciled 18,432 boxes from nine combinations of method and mesh size. Every accelerated box contained the corresponding ordinary box. All 6,144 small-model rows matched the independent exact rational references. The 8,192 medium and large quick and ledger rows with a second residual record had the same exact residual and iteration count as the earlier check. The remaining 4,096 large-system fast rows used containment in the original boxes. This comparison checks the recorded quantities and does not itself regenerate every high-precision field.

The two cap screening logs used stress limits increased by approximately \(6.6\cdot10^{-10}\) to admit the wider anchor upper endpoints. A separate replay retained the original stress limit and used the independently known exact anchor compliance to start. On this stream both paths still produced exactly the same 2,048 decisions and final best design ID 607. [The records](fast_streams.json) distinguish the limits and list every changed decision, of which there were none.

~~~bash
.venv/bin/python -m audit.fast_streams
~~~

## Recheck after scalar and precision guards

The initial [fast](fast.json) and [quick](quick.json) records retain the digests for the Python modules in [the saved input-v1 sources](../results/snapshot/input-v1/). After the scalar conversions, validation and shared precision lock changed, I reran both commands above. I repeated both after the explicit design-type guard was added. The [intermediate wrapper](../results/snapshot/fast-readonly.py.txt) matches the digest from the first recheck. The [new fast record](fast_current.json) and [new quick record](quick_current.json) agree with their predecessors on every observation. The changed entries are limited to the expected Python source digests. Both native source digests are unchanged. The runs exercise single-threaded arithmetic.
