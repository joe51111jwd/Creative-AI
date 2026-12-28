# Certifying the best prior brick design

A decision against a supplied numerical threshold answers a different question from a comparison with the unknown best prior score. On these unit Q1 problems the score is the number of solid cells \(V\) times compliance \(C\). The new [stream driver](brick_online.py) uses interval endpoints from the [guarded native judge](../bricks/solver/judge.py). It does not require a reference score or a requested target. Its conclusions assume the same force balance, geometric support and integer arithmetic conditions as the [brick certificate](BRICKS.md).

## What the original intervals imply

The [independent archive replay](brick_exam.py) checked the fixed, second-seed and H12 timing files, their source and dataset digests, recorded parent transitions, exact comparisons with the supplied binary64 limits, and medians of the per-pass CPU means including initial solves. All 64,608 recorded intervals contained both numerical reference values with zero additional tolerance. The endpoints for each method and input agreed across its three repetitions. The two numerical references remain approximations.

For each trial let \(I_j=[L_j,U_j]=V_j[\ell_j,h_j]\) be its score interval. If the previous choices have intervals \(I_i\), then their best true score lies in

\[
 [L_*,U_*]=[\min_{i<j}L_i,\min_{i<j}U_i].
\]

A strict improvement follows from \(U_j<L_*\). A loss, including equality, follows from \(L_j\ge U_*\). This test uses the exact binary rational represented by each endpoint times the integer volume. It leaves overlapping comparisons undecided. The [recorded counts](brick_exam.json) concern one pass, with all three checked for identical endpoints.

| Method and suite | Children | Strict wins | Certified losses | Overlap |
|:--|--:|--:|--:|--:|
| Baseline, fixed | 360 | 113 | 129 | 118 |
| Candidate, fixed | 360 | 113 | 123 | 124 |
| Baseline, second seed | 360 | 112 | 118 | 130 |
| Candidate, second seed | 360 | 112 | 128 | 120 |
| Candidate, H12 | 10,000 | 4,301 | 2,857 | 2,842 |

The original predictions passed the specified numerical-limit tests. These overlap counts quantify what the boxes alone leave open when the supplied limit is removed.

## A reference-free stream

Store one current best design with its certified interval. Query its first child with the exact rational threshold \(L_{\rm best}/V_j\). A win at this threshold is already a strict win on true scores. For a possible loss, check the two score intervals directly. If they overlap, choose the design with the smaller score lower bound and ask it to beat the other lower bound, dividing by the chosen design's volume. Intersect its old and new intervals and compare again. The same rule can refine either design. Repeated targets trigger a different probe or an early stop.

Cache replacement occurs only when strict separation proves a child win. By induction every completed comparison is against the true previous optimum. The cap is 12 refinement calls per comparison. Exhaustion or a failed separation raises `Undecided`. Progress then needs a stronger certificate or solve. No correctness argument assumes that 12 calls suffice.

[Seven synthetic tests](brick_order.json) check the comparison and cache logic, including a case where ordinary binary64 multiplication would hide a win. Five times the stored binary64 value 0.6 rounds to 3 in ordinary multiplication. Its exact value is \(27021597764222975/9007199254740992<3\). Other fixtures exercise a true equality, a useful update on each side, unusable boxes, a stalled comparison and full exhaustion of the retry cap.

## Full online replay

[The new experiment](brick_refine.py) used a private build of the [frozen solver](../bricks/solver/SOURCES.sha256). It opened only the cell masks, support masks and loads from the input files. The numerical limits, reference values, previously recorded intervals and verdicts were unnecessary for prediction. Each initial design was solved from scratch with an infinite limit. The [archived sequence of designs](../bricks/BENCH.md) was fixed beforehand, including its near-tie exclusions. This measures decision cost on those designs. It does not time generating or choosing designs.

Each of three passes certified **all 10,720 decisions and all 10,048 final best designs**. The results and endpoints agreed across passes. Of 10,720 children, 2,980 needed at least one retry. No comparison needed more than three retries. The [exact readback](brick_readback.json) found a strict separation even on every loss. Both numerical references were inside every checked interval. The narrowest relative separation was about \(6.65\times10^{-7}\) on H12.

| Suite | Children | Wins | Parent retries | Child retries | Median CPU ms per child |
|:--|--:|--:|--:|--:|--:|
| Fixed small | 200 | 63 | 40 | 0 | 5.717 |
| Fixed large | 60 | 18 | 11 | 0 | 39.974 |
| Fixed adverse | 100 | 32 | 16 | 0 | 2.369 |
| Second seed small | 200 | 59 | 39 | 0 | 4.982 |
| Second seed large | 60 | 21 | 11 | 0 | 49.259 |
| Second seed adverse | 100 | 32 | 23 | 2 | 2.329 |
| H12 | 10,000 | 4,302 | 2,846 | 5 | 2.126 |

The time is the median of three arithmetic means. Each mean charges all initial calls, every retry, score arithmetic, recording the endpoint data and releasing the solver state. The denominator is the number of children. The [stage timings](brick_refine.json) separate initial calls, first calls on children, and both kinds of retries. The total includes driver overhead. The experiment used one AMD EPYC 9V74 logical processor, CPU 4 at niceness 19, with other work present. Import, compilation, a separate warmup, reading input arrays, compressing results and scoring against reference solutions were outside the timed loop. The original benchmark measured a different stopping criterion on different pinned CPUs. These numbers provide no controlled speedup against those runs.

## Refining archived scores

A separate one-pass experiment started with the original certified boxes and retained every successfully tightened interval. **All 3,086 candidate overlaps and 248 baseline overlaps were resolved.** The refinement calls used the same guarded candidate checker on both sets of initial boxes. A previously tightened incumbent often resolved a later comparison at no extra call cost.

| Starting intervals | Original overlaps | Resolved by earlier tightening | New checker calls |
|:--|--:|--:|--:|
| Baseline, fixed | 118 | 56 | 62 |
| Candidate, fixed | 124 | 58 | 66 |
| Baseline, second seed | 130 | 69 | 61 |
| Candidate, second seed | 120 | 58 | 62 |
| Candidate, H12 | 2,842 | 0 | 2,842 |

## Recorded evidence and replay

The [compressed archive](brick_refined.jsonl.gz) stores one JSON array per run with mode, dataset and the map from series name to ordered rows. The eight row fields are volume, lower compliance endpoint, upper compliance endpoint, prior best index, verdict, parent retry count, child retry count and the revised parent interval when present. An index of −1 identifies the initial row. Mode `online` is the fresh stream. Modes `judge` and `baseline` name the source of the pre-existing boxes in post-processing. This is an archive of bounds and decisions. The full fields can be regenerated by running the solver. They are not stored here.

[The reader](brick_readback.py) checks the archive and sequence digests, exact volume-weighted products, every incumbent transition, monotone narrowing, retry counts, reference agreement and strict final separation. It uses every earlier interval as available at the time of the decision. It checks endpoint algebra independently of the solver. Its use of a box as a true compliance enclosure is conditional on the native certificate. The C++ execution has no end-to-end formal verification.

~~~bash
python -S -m audit.brick_exam
python -S -m audit.brick_order
python -S -m audit.brick_readback
~~~

To rerun prediction from the repository root, use the project environment and a fresh output path.

~~~bash
export PYTHONDONTWRITEBYTECODE=1 OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
.venv/bin/python -m audit.brick_refine --repeats 3 --write audit/new_scores.jsonl.gz
~~~

## Independent certification of every online solver call

[The second replay](brick_recertify.py) takes the solver's candidate displacements and recomputes compliance bounds using explicit local forces. It does not use the native energy, work bracket or residual budget for these computations. All three generated online archive digests agree with the archived run. This pass includes the initial certificates and every retry.

Use the independently integrated stiffness \(K=(5/1872)A\) and [the cell coercivity inequality](BRICKS.md). For each trial choose an integer vector \(x\) and \(d=2^s\) such that \(v=1872x/(5d)\) approximates that trial. The choice need not be accurate for validity. The exact integer product \(Ax\) is safe because each entry receives at most eight cell rows of absolute sum 472, with every \(|x_i|\le2^{46}\).

Let \(B\) be a common power-of-two denominator for the binary64 load \(f\), enlarged so \(t=B/d\) is an integer. Put \(W=B f^T x\), \(Q=x^T A x\) and \(r=B f-t A x\). Assign \(8r\) to incident cells and pass resultants and moments along a face tree. For a face with centroid \(c\) and vertices \(x_j\), put \(r_j=2(x_j-c)\). To transfer a resultant \(T\) and twice the moment \(M\) about \(c\), use nodal forces

\[
 T/4+(2M_{\rm tangent}+M_{\rm normal})\times r_j/8.
\]

Every cell's final integer force vector \(p_e\) must have zero force and torque, and the sum over all incident cells must equal \(8r\) at every free coordinate. The program verifies these conditions explicitly. Thus \(p_e/(8B)\) is a balanced residual decomposition. A one-direction variational lower bound and the complementary upper bound now give

\[
 \frac{1872 W^2}{5B^2Q}\ \le C\le\
 \frac{1872(2tW-t^2Q)+78\sum_e\lVert p_e\rVert^2/64}{5B^2},
\]
where the lower endpoint is zero if \(Q=0\).

[The complete replay](brick_recertify.json) checked 23,761 intervals, 7,240,353 balanced cell force vectors and 45,123,936 free force equations. Both independently computed endpoints lay strictly inside their corresponding reported interval in every case. The ratio of independent to reported width averaged 0.09972, with maximum 0.12305.

| Online data | Calls | First-call overlaps with original boxes | First-call overlaps after explicit force checks |
|:--|--:|--:|--:|
| Fixed | 451 | 123 | 42 |
| Second seed | 459 | 120 | 49 |
| H12 | 22,851 | 2,842 | 717 |

These counts reuse the first proposals along the actual online trajectories. Past retries may have changed the solver's memory. A different solver using the tighter bounds in real time could follow different trajectories, and would require a fresh timing run. The independent certificate relies on exact integer and rational operations and the explicit checks above. It is a finite-case validation without a formal software proof.

~~~bash
PYTHONDONTWRITEBYTECODE=1 OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 .venv/bin/python -m audit.brick_recertify
~~~
