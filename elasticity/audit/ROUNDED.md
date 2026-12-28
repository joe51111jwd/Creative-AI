# Checking the winning designs with integer arithmetic

**An ordinary floating-point solve produced an exact, checkable certificate for this finite search.** The two winning choices are \((3,0,4,2)\) and \((5,0,4,2)\) in cubes \(0,5,12,29\) of a \(5\times3\times2\) beam. The certificate gives a strict gap greater than \(0.00003621\) to every other choice. It contains two common trial fields, a separate trial on the incumbent, and 30 local fields in equilibrium. The [19,860-byte record](rounded_witness.json) needs only the Python standard library to check.

A [second record](rounded_three.json) adds two adjoint loads for the point outputs. The common primal field and all of its local corrections agree exactly with the first record. Both records use a \(2^{-20}\) lattice for the initial rounded fields. The final local corrections are rational. The displayed interval endpoints below are approximate. The two verifiers return the exact integers or fractions.

| Output for either winner | Lower | Upper | Direct reference, approximately |
|:--|--:|--:|--:|
| Compliance | 0.676709000 | 0.676709362 | 0.676709041 |
| Tip \(z\) displacement | −1.15961316 | −1.15961063 | −1.15961119 |
| Middle \(y\) displacement | 0.004368653 | 0.004370532 | 0.004369036 |
| Regularized stress norm | 1.03063248 | 1.03318420 | 1.03192282 |

## Replay in a clean interpreter

Run both commands from the repository root. The -S flag skips third-party site packages.

~~~bash
python -S -m audit.rounded_verify
python -S -m audit.rounded_outputs
~~~

[The first verifier](rounded_verify.py) defines the six unit-edge paths, free scalar numbering, corner load and stress-free work forms itself. [The second](rounded_outputs.py) adds the three right-hand sides and four output checks. They do not read the candidate truth archive or use a linear solver. [Recorded search result](rounded_result.json) and [four-output result](rounded_three_result.json) contain the exact bounds. [Independent reference checks](rounded_cross.json) include both file digests.

## Model and acceptance test

The clamp is the full \(x=0\) face. There are 180 free scalar coordinates. The physical corner force is \((1/5,1/10,-1/4)\) at \((5,3,2)\). Each unit cube has the six Kuhn tetrahedra, with \(\lambda=\mu=1\). Every tetrahedron has volume \(1/6\). Its stiffness multiplied by 60 is a sum of weighted squares of integer forms. The trace term has weight 10, the three normal derivatives have weight 20 and the three engineering shears have weight 10. Cartesian derivatives are displacement differences along the three directed edges in the chosen permutation.

For each of the seven cube states, including the intact one, the checker sets the left square to zero and tests all 12 leading principal minors on the right square by integer Bareiss elimination. Every minor is positive. If the total energy is zero, so is the energy on every cube. Starting at the clamp and proceeding in the positive \(x\) direction, this implies zero on every succeeding square. Thus the matrix is positive definite in every design in this search.

Let \(A\) be an edited stiffness, \(f\) the load and \(u\) its unique solution. For any trial \(v\),

\[
 L(v)=2 f^\top v-v^\top A v\le f^\top u .
\]

For the opposite bound, assign a separate field \(w_c\) to each cube, writing \(P_c\) for its retained stiffness. At shared nodes the fields may disagree. The checker requires the sum of their free forces to equal \(f\) exactly. Thus for any conforming \(v\), \(\sum_c v_c^\top P_c w_c=v^\top f\). Expanding the nonnegative sum \(\sum_c(w_c-u_c)^\top P_c(w_c-u_c)\) gives

\[
 f^\top u\le U=\sum_c w_c^\top P_c w_c .
\]

The checker evaluates the two common trials on every design using additive integer energy tables. Exactly two designs have both trial scores below or equal to \(U\). They have identical stiffness because the clamped vertices leave the same free strain form on the two alternative deleted tetrahedra. The checker verifies the equality of these two local matrices and checks the upper witness on both candidates. The lowest trial floor among the other choices is \(22322688842143/32985348833280\).

## Obtaining a compact upper witness

[The generator](rounded.py) factors the intact stiffness once in ordinary floating-point arithmetic. It applies this factorization to the load and 72 selected coordinate columns. Solves of order at most 12 provide 24 single-deletion responses. The two shared trials follow [the single-site discovery rule](INTERACTIONS.md). All choices made in this phase are proposals. The acceptance test only uses the resulting integers.

For the prospective winner use a separate, unblended trial. Write \(u_0\) for the intact approximation and \(u_i\) for the approximation with just hole \(i\). Round \(u_0+\sum_i(u_i-u_0)\) to obtain \(v\). Let \(a_i\) be the rounded local restriction of \(u_i\), and \(D_i\) the removed stiffness. The exact residual on the free coordinates splits as

\[
 f-Av =
 \underbrace{f+\sum_i D_i a_i-K_0v}_{\rho}
       +\sum_i D_i(v-a_i).
\]

Keep each \(D_i(v-a_i)\) on its own cube. Route the generally smaller residual \(\rho\) to the supported face through the six straight strips of cubes parallel to \(x\). Assign each residual entry to one cube incident to its node. A cube transmits its total force \(F\) and moment \(M\) about the left-square center to the cube immediately on its left. At the four offsets \(r=(0,\pm1/2,\pm1/2)\), send

\[
 t_r=F/4+(M_x/2,M_y,M_z)\times r.
\]

These four loads have the requested force and moment. Subtract them from the right cube's forces and add them to the left neighbor. The local loads \(q_c\) now sum to the original residual. On an unsupported cube they have zero force and moment. On a clamped cube the left face supplies the reaction.

Solve \(P_c y_c=q_c\) exactly on each cube. A clamped cube requires 12 unknowns. On the others, six fixed scalar coordinates select a representative for the 18-dimensional solve. All free equations, including the skipped gauge rows, are checked exactly. Set \(w_c=v_c+y_c\). The first witness has a 23-digit common denominator for its 30 local fields. No exact global solve or edited global factorization is used in this construction. The residual routing and witness checks still traverse the whole model for the selected incumbent.

## Two adjoints and the stress interval

[The three-load generator](rounded_generate.py) uses 75 right-hand sides in the intact solve. The two additional forces select scalar indices 146 and 64 with physical coefficient 1. The stored load numerators at these indices are 60. The three primal trials and 90 local fields share

\[
 D=434434109848581832704000.
\]

For the three loads \(f_i\), write \(v_i\) for the trial and \(w_i\) for the broken field. Let \(\langle\,\cdot,\cdot\,\rangle\) denote the sum of local stiffness products. The two matrices used in the intervals are

\[
 L_{ij}= f_i^\top v_j + f_j^\top v_i-\langle v_i,v_j\rangle,\qquad
 H_{ij}=\langle w_i-v_i,w_j-v_j\rangle.
\]

The verifier computes both in units of \(1/(60D^2)\). It checks that \(L+H\) is the Gram matrix of the broken fields. If \(E\) is the energy Gram of \(u_i-v_i\), then \(0\preceq E\preceq H\), because \(H-E\) is the Gram of \(w_i-u_i\). Consequently

\[
 f_j^\top u_0 \in L_{0j}+H_{0j}/2
       \ \pm\ \sqrt{H_{00}H_{jj}}/2.
\]

Indeed \(-H\preceq2E-H\preceq H\), and testing on the sum and difference of two scaled coordinate vectors gives the off-diagonal bound.

The broken midpoint \((v_0+w_0)/2\) has squared energy error \(H_{00}/4\). On these elements the squared von Mises change is bounded by 18 times the local error energy. The fourth norm is at most the second norm. The stress interval is therefore centered on the midpoint's regularized fourth norm, with radius \(\sqrt{18H_{00}}/2\). The regularizer \(1/1000\) appears once in this unweighted norm.

For the integer encoding let \(h\) be the stored numerator of \(H_{00}\). The midpoint stress numerator is evaluated over \(2D\), with fourth moment numerator \(M\) over \((2D)^4\). The integer stress radius is \(\lceil\sqrt{3h/10}\rceil\) over \(2D\). Two integer square roots bracket \(\sqrt[4]M\) on that grid. The point radii use ceiling square roots of products of diagonal numerators. Every acceptance comparison uses integers or exact fractions.

[The cross-check](rounded_cross.py) obtained six independent exact solutions from signed-normal assembly, after the records were generated. For both winners it verified all four enclosures, the two positive-semidefinite Gram inequalities, the full midpoint Gram equality and every midpoint stress contribution.

[The Lean input comparison](rounded_lean_check.py) parses the literal records in [RoundedData.lean](../LocalEdit/RoundedData.lean) independently of the generator. All 540 primal entries, 1,944 free local entries, 216 prescribed zeros, 14,256 padding zeros, 17 scalar inputs and 12 rational endpoint integers agree. Both dyadic trial fields also match [ShortData.lean](../LocalEdit/ShortData.lean). The eight decimal endpoints in [Rounded.lean](../LocalEdit/Rounded.lean) match outward rounding at 11 decimal places. The [comparison log](rounded_lean_check.json) covers input data and displayed endpoints. Kernel checking is a separate step.

The same three loads give an [exact perturbation threshold](LOADS.md) for when the minimizing pair changes.

## Sensitivity and processor time

[The initial sweep](rounded.json) failed to separate the candidates at 9 through 13 bits. It succeeded at 14 through 24 bits. [The extended study](rounded_study.json) tested 14, 16, 20, 21, 24, 32, 40, 48 and 52 bits. It used five integer rounding rules with binary32 and binary64 proposals, and all four hardware rounding directions with binary64. The 126 settings include repeated controls. All gave a valid separation. With non-default hardware rounding the recorded bytes agreed with default through 32 bits and changed at 40 bits and above. Different bytes can still give valid certificates. All 14 deliberate corruptions were refused. No sweep supplies a universal precision rule.

| Default binary64 quantization | Upper bound | Certified separation, approximately |
|:--|--:|--:|
| 14 bits | 0.676716203 | 0.0000292711 |
| 20 bits | 0.676709362 | 0.0000362128 |
| 21 bits | 0.676709353 | 0.0000362329 |
| 32 bits | 0.676709354 | 0.0000362276 |
| 40 bits | 0.676709354 | 0.0000362276 |

Timings are CPU milliseconds from 21 repetitions on one AMD EPYC 9V74 logical processor, with one OpenBLAS thread per library and niceness 19. Each generation includes model construction, floating setup, exact corrections, verification and serialization after clearing the local operator caches. Replay includes decoding the in-memory JSON bytes. Timings exclude imports and filesystem access. The same digests recurred on all repetitions. The two runs check different tasks.

| Task | Generation including check, median (range) | Replay alone, median (range) |
|:--|--:|--:|
| Selection over 1,296 choices | 90.2 (64.2–142.0) | 18.0 (12.4–22.6) |
| Three loads, four outputs on the selected design | 104.8 (82.0–130.2) | 40.9 (30.5–59.2) |

## Reproduction beyond standalone checking

Generation uses the project environment with NumPy, SciPy and FLINT. The hardware-mode study requires Linux x86-64. The --write option accepts a fresh path. The published records can be checked in place without writing anything.

~~~bash
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
.venv/bin/python -m audit.rounded --sweep
.venv/bin/python -m audit.rounded_generate
.venv/bin/python -m audit.rounded_cross
.venv/bin/python -S -m audit.rounded_lean_check
.venv/bin/python -m audit.rounded_study
~~~
