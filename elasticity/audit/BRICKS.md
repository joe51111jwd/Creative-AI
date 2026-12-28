# Independent review of the unit-brick bounds

The face-forest argument supports a compliance bound on the specified fully integrated unit Q1 mesh. It needs one completely held square face in every face-connected component. This is a sufficient condition. Three noncollinear pinned nodes can mechanically stabilize a cube and still fail the check. The constructor inspects the grid and builds the entire forest. Each upper-bound evaluation traverses the active model. Consequently this certificate has global per-candidate cost.

**An adverse processor-mode test found an inward lower endpoint in the frozen core.** Use the public [guarded Certificate](../bricks/solver/checked.py) exported by the solver package. On the tested x86 host this wrapper rejects nonstandard underflow modes. Details and replay data appear below.

[A separate stream replay](BRICK_SCORES.md) uses the guarded checker to order true volume-weighted scores. It covers 10,720 child decisions and discloses every retry and its cost.

## Independent derivation and code review

[The oracle](brick_oracle.py) uses a tensor Simpson rule on 27 points. The product of two shape derivatives has degree at most two in each variable, so the rule is exact. With \(E=1,\nu=3/10\), the Lamé parameters are \(15/26,10/26\). Integration gave exactly the same 24 by 24 integer matrix \(A\), with \(K_e=(5/1872)A\). Separate rational elimination confirmed six rigid modes and rank 18. For \(P\) the orthogonal projector off rigid motions, \(T=16P\) is integral. Exact elimination gave \(2A-3T\succeq0\) of rank 16. Hence \(K_e\succeq(5/78)P\). Completing the square for a nodal force \(q\) orthogonal to translations and rotations gives

\[
2q^Tz-z^TK_ez\le (78/5)\|q\|_2^2 .
\]

A zero-energy global motion is rigid on each cube, is the same on face neighbours, and vanishes on a held root. This proves positive definiteness on the free coordinates of the accepted model.

Write \(A_g\) for the assembled integer matrix on free DOFs. Let \(d=2^s\), \(x\) the chosen integer witness, \(v=1872x/(5d)\), \(Q=x^TA_gx\), and \(L\le F=(df)^Tx\le H\). For \(c=1872/(5d^2)\), the trial energy is \(cQ\) and its load work is \(cF\). Maximizing \(2tcF-t^2cQ\) over real \(t\) proves the lower bound \(c\max(0,L,-H)^2/Q\) when \(Q>0\). The zero-energy case uses lower bound zero.

For the upper bound use the doubled scaled residual \(g=2(df-A_gx)\). Assign each free node to one incident cell. For each branch of the forest transmit its resultant force and moment about its outgoing square. With a right-handed frame whose third axis is normal to the square and corner offsets \(r=(\pm1/2,\pm1/2,0)\), the corner forces
\(F_b/4+(M_x,M_y,M_z/2)\times r\)
sum to \(F_b\), have moment \(M\), and squared norm sum \(\|F_b\|^2/4+M_x^2+M_y^2+M_z^2/2\). Incoming and outgoing transfers cancel in global work. The root reaction does no work on admissible displacements. Each cell's remaining force is balanced against the six rigid modes.

Let \(q_e\) be this balanced force after division by \(2d\). Each scalar receives at most eight contributions. Cauchy's inequality and counting each internal face at most twice give

\[
(2d)^2\sum_e\|q_e\|^2
 \le 8\sum_i g_i^2+
 4\sum_{\text{branches}}\big(\|F_b\|^2+\|2M\|^2\big).
\]

The native routine uses the dyadic load floor and ceiling to obtain the midpoint of \(g\) and conservative radii. In exact units a force component's radius is at most the sum of the scalar radii in its subtree. The radius for a doubled moment component is at most \(2D\) times this sum, because \(D\) bounds all coordinate differences between a node and a face centre. Rounding each magnitude upward in units of \(2^k\), then squaring, gives an integer sum \(T_s\) for which the displayed right-hand side is at most \(4T_s 2^{2k}\). Applying the local inequality to the global displacement error proves

\[
C\le \frac{1872(2H-Q)+78 T_s2^{2k}}{5d^2}.
\]

These calculations check the constants in [the native certificate](../bricks/solver/certificate.hpp). The [Lean endpoint theorem](../LocalEdit/BrickBound.lean) assumes equilibrium, the assembled energy identity, rigid balance, the charge budget and the load-work enclosure. It does not certify the C++ implementation, floating environment or correspondence of any particular runtime mesh to those hypotheses.

## Fixed-width ranges

The public size limits bound both the number of cells and the number of free nodes by \(2^{20}\). There are fewer than \(2^{22}\) free scalar DOFs. The shape limits additionally give \(D\le 2^{20}\) and at most \(2^{24}\) grid nodes.

- The code verifies \(|x_i|\le 2^{46}\). Each element row has absolute sum 472 and at most eight cells contribute to a free entry. Thus \(|(A_gx)_i|\le8\cdot472\cdot2^{46}<2^{58}\), including the worst partial sums. Held reactions are skipped.
- Each nonzero load is decoded by its binary64 bits. The scaled magnitude is below \(2^{52}\). Floors and ceilings have magnitude at most \(2^{52}\), so the doubled scaled residual midpoint has magnitude below \(2^{60}\). Both the assembly and residual fit signed 64 bits. Integer work and energy sums have magnitude below \(2^{120}\) and \(2^{126}\) respectively.
- Each node contributes at most three units to the error counter. The sum of all absolute residual midpoints and radii is below \(2^{82}\). Multiplying by \(2D\) stays below \(2^{103}\). Even the intermediate subtraction of two global moments is below \(2^{104}\). The cell error counter stays below \(3\cdot2^{20}+1\).
- The chosen shift satisfies \(0\le k\le55\). After upward division every magnitude is at most \(2^{48}\). Counting multiplicities gives at most \(12\cdot2^{20}\) squares. The resulting integer sum is below \(2^{120}\), safely inside signed 128-bit range. Python arbitrary-precision integers restore the shift and form the rational endpoints.

## Independent checks

[The search](brick_search.py) verifies the [seven-file manifest](../bricks/solver/CERTIFICATE.sha256) before building a private copy and again at each checkpoint. It uses a single CPU and low priority. The first 1,530 grids cover every nonempty 2 by 2 by 2 occupancy pattern with all six possible held walls. [Further families](brick_cases.py) cover thin bridges, rods, combs, loops, shells, separated islands, and mechanisms. The topology oracle independently labels face components. Disallowed grids must be refused.

For small cases the reference comes from a fresh exact rational solve and zero residual. For larger cases the oracle chooses a bounded integer vector \(z\), sets \(u=1872z\,2^p\), and constructs the force \(f=5A_gz\,2^p\) with an exact check of every stored binary64 value. Its exact compliance is \(9360 z^TA_gz\,2^{2p}\). The certificate gets arbitrary trial fields, including reversed solutions, signed zeros, near ties, subnormal components and finite values near overflow. Independent checks cover assembled integer trial energy, the signed work bracket, the actual primal gap against the residual budget, both rational endpoints, and both outward binary64 conversions. Infinite upper bounds remain mathematically valid and can be useless for a verdict. The summary separates an out-of-range true value from overflow of the bound alone.

## Four-hour search

[The audit](brick_run.json) tested **1,564,158 grid instances** over 14,400.006 seconds of elapsed time, using 7,941.314 CPU seconds on a single shared core. The independent topology check predicted 212,925 refusals, all observed. Some grids outside this support class can still be mechanically stable. On the 1,351,233 accepted grids there were **10,178,463 trial intervals, zero containment misses and zero unexpected refusals**. This is a finite test under ordinary gradual underflow.

Reference methods were 570,457 rational full solves, 77,597 exact zero cases and 703,179 manufactured solutions. The largest grid in this random and exhaustive search had 632 active cells. Free dimension reached 6,132. Load denominators reached \(2^{1074}\), and reduced compliance denominators reached 2,375 bits. The integer witness shift ranged from -972 through 1125. The largest observed ratio of exact squared energy error to a positive residual budget was about 0.0612575. A smaller universal constant would require a separate proof.

| Upper endpoint | Trial count |
|:--|--:|
| Finite binary64 value | 5,575,050 |
| Infinite because the exact compliance exceeded the largest finite value | 3,060,901 |
| Infinite with only the upper bound exceeding that value | 1,542,512 |

Among the finite intervals, 1,029,734 collapsed to a point. The [summary](brick_summary.json) checks all 241 [cumulative checkpoints](brick_run.events.jsonl). The final sequence digest is `18550db0b4046c3e41edc471b2bb2f277280c485bdbbe69794f5c6cce64eb1cd`. To replay precisely the same number of grids in the recorded environment, use the following commands. The summary command checks the archived timed run.

~~~bash
.venv/bin/python -m audit.brick_search --seed 20261228 --cases 1564158
python -S -m audit.brick_summary
~~~

## Underflow counterexample and correction

[The mode probe](brick_ieee.py) switches only its own thread's floating environment, restoring that environment before each reference comparison. The [exact replay](brick_ieee.json) lists the trial and force as binary64 hex, the rational compliance, the exact lower endpoint and each failing combination. With a single unit cube held at \(x=0\), take the two indicated free corner \(z\) loads close to \(2^{-515}\) with opposite signs and reverse the rounded exact displacement. On this host, x86 DAZ without FTZ makes Python's float-to-ratio operation read a nonzero subnormal as zero. The integer certificate sums did not change. The frozen core returned a lower display one minimum subnormal above the correct outward display and strictly above the exact compliance. The same input failed in all four hardware rounding directions.

The public wrapper tests gradual underflow before construction and again during certification. All 440 gradual-underflow cases passed. It refused all 1,320 attempts in FTZ, DAZ, or both. Twelve additional constructor probes refused the nonstandard modes. The public judge returned an unresolved result for all twelve. The private frozen core remains subject to its IEEE arithmetic precondition. The separate long search runs with ordinary gradual underflow. The public guard and the adverse-mode probe are outside that frozen seven-file manifest.

## Capacity boundaries

[The limit tests](brick_limits.py) exercised the actual maximum free-node count, active-cell count, axis length and total grid size. At 1,048,576 free nodes in a 1,024 by 31 by 31 solid, the exact affine field \(u=(1872x,0,0)\) has constant stress \(\operatorname{diag}(2520,1080,1080)\). Constant traction on each square gives a quarter of the face force at each corner. The exact point interval was 4,642,262,876,160. An alternating trial at the largest finite binary64 magnitude gave a 123-bit integer energy and the valid but uninformative interval \([0,+\infty]\).

Separate tests left only the far corner free. A single exact three-component solve then gives the truth even for 1,048,576 active cells. Other fixtures used an axis length of 1,048,576 and a grid of 16,777,216 nodes. Each enclosed the exact result. The wrapper rejected all four over-limit fixtures. [The records](brick_limits.json) give the precise shapes, outward endpoints and refusal messages.

## Reproduction

The [2,048-grid prefix](brick_prefix.json) on the recorded search code gave exactly the same grid, force and endpoint sequence digest as the [preliminary run](brick_pilot.json). The preliminary run preceded extra denominator and overflow instrumentation. Its search-source hash differs. Neither short prefix adds to the main search counts.

To replay a deterministic prefix or a single indexed case, run the following from the repository root. Each case uses a pseudorandom source determined only by the seed and its index. The rolling digest covers shapes, masks, force bytes for accepted cases, and both endpoint bytes for each trial. The time-limited run's count depends on machine speed.

~~~bash
export PYTHONDONTWRITEBYTECODE=1 OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
.venv/bin/python -m audit.brick_search --cases 2048 --seed 20261228
.venv/bin/python -m audit.brick_search --start 1530 --cases 1 --seed 20261228
.venv/bin/python -m audit.brick_ieee
.venv/bin/python -m audit.brick_limits --limits
~~~

For a separate four-hour search, choose a fresh output prefix for the checkpoint log. The CPU defaults to the highest allowed CPU number. The recorded run used CPU 4 and niceness 19. The [summary checker](brick_summary.py) cross-checks source versions, cumulative checkpoint counts, timing, denominator and geometry subtotals, overflow classifications and the final digest.

~~~bash
.venv/bin/python -m audit.brick_search --seed 20261228 --seconds 14400 --output audit/recheck.json
.venv/bin/python -m audit.brick_summary audit/recheck.json
~~~
