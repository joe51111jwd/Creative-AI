# A fixed-volume search with certified decisions

**All three searches accepted the same 29 of 1,024 swaps.** Compliance fell from 0.674453055 to 0.663496968, a 1.6244% improvement. The fastest policy by CPU time used the ledger and went directly to full rational solves on the 141 proposals that survived. Adding projected Green eliminated those 141 full solves but cost more CPU time on this small beam.

[The search](../editbounds/stream.py) minimizes compliance on a $5\times3\times2$ clamped beam. [The experiment](../scripts/stream_test.py) runs two decision policies, then independently repeats the search using a full rational solve for every proposal. Each policy generates proposals from its current incumbent. An accepted swap changes the available moves. A rejection leaves the stored design, its enclosure and its ledger unchanged.

## Objective and proposals

Each of the 30 cubes contains six linear tetrahedra of volume $1/6$. Exactly eight tetrahedra are absent in distinct cubes. Every candidate therefore has volume $172/6$, with the same material and density everywhere. The intact 180-DOF beam supplies the reference fields and is outside the search space. The $x=0$ face is clamped and the load at the opposite corner is $(1/5,1/10,-1/4)$. The Lamé parameters are $\lambda=\mu=1$.

Write $C=f^\top u$ and $S=(10^{-12}+\sum_e \operatorname{vm}(\sigma_e)^4)^{1/4}$, with one von Mises stress per retained element. The rule is

$$
 S_{\rm candidate} \le 101/100,\qquad C_{\rm candidate}<C_{\rm parent}.
$$

The stress limit was fixed before drawing any candidates. The intact beam, solved once for calibration, has $S\approx0.994008$. The two signed measurements, end $z$ and middle $y$ displacement, are also enclosed in each certificate and checked against the exact solution.

- Draw eight cubes uniformly without replacement and choose one tetrahedron uniformly in each. Use Python `Random(391704637)`. Solve new draws in order and take the first feasible design. All three runs pay for every draw.
- For a current design, restore any one of its eight holes. Remove one of the other five tetrahedra from that cube or any tetrahedron from one of the 22 intact cubes. The move count is $8(5+22\cdot6)=1096$.
- Enumerate moves in increasing order of the restored and removed element IDs. Shuffle them with a single `Random(391704638)` generator and draw from the end, without replacement while the parent stays fixed. Rebuild and shuffle after each acceptance. Stop after 1,024 attempts.

This budget gives more than 1,024 distinct legal moves at any incumbent. Every allowed swap preserves positive definiteness in this discrete model. The local stiffness of the five surviving elements has rank 18 with six rigid modes, as checked by [the local templates](../editbounds/patch.py). A zero-energy displacement is rigid on each cube. Adjacent cubes share enough noncollinear nodes to agree on that rigid motion, and the clamp removes it.

## How a transaction works

Both policies stage the swap on a private [`Ledger`](../editbounds/patch.py). Copy the mapping of active cell terms and the exact dyadic endpoint sums. Delete the old term and add the new one. Only a successful decision replaces the single incumbent object. A failed certificate can trigger refinement even if the staged ledger could not be built. A later transaction can rebuild the ledger directly from the accepted holes.

[`Policy.action`](../editbounds/decision.py) receives a certified feasible parent and requires a verdict. For the candidate bounds $L,H$ and parent bounds $L^*,H^*$ it uses the following tests.

1. Discard if $L_S>101/100$ or $L_C\ge H^*_C$. This includes a certified inability to improve in the equality case.
2. Update if $H_S\le101/100$, $H_C<L^*_C$, and the absolute widths of work, both readings and stress are at most $(10^{-6},10^{-6},10^{-6},10^{-2})$, respectively.
3. Otherwise refine. An unavailable certificate also triggers refinement.

The **projected** policy next evaluates [`Green`](../editbounds/green.py) with four consecutive element buckets and projection enabled. It evaluates the 40 retained elements in the eight deficient cubes individually. The edit list is the complete set of eight holes relative to the intact beam. It applies the same tests to the new box. Both local stages use 160-bit Arb precision. Initialization requires successful preparation of their intact reference fields. The **ledger** policy skips the Green stage.

Either policy can end with a [full exact solve](../editbounds/reference.py) of the candidate. Compare the rational fourth moment directly with $(101/100)^4$. Compare exact compliance with the parent's interval, resolving the parent by a second full solve if the comparison overlaps a non-point interval. Exact ties are rejected. A failed full solve returns `undecided` and retains the incumbent. No rejected candidate changes the next mechanical state.

## API example

The tiny example fixes one hole and uses the same default width policy.

```python
from editbounds.model import Mesh
from editbounds.stream import Stream

search = Stream(Mesh(2, 2, 2), starts=[(47,)], stress_limit=1, bins=1)
first = search.step(restore=47, remove=6)
second = search.step(restore=6, remove=47)
print(first.action, second.action, search.holes)
print(search.incumbent.binary64())
```

The first swap improves the incumbent. Reversing it is rejected, leaving `(6,)` as the missing tetrahedron. [The tests](../tests/test_stream.py) include two other exact small cases. The swap $3\to5$ on this beam gives equal values for all four outputs and is rejected after a full resolution. The swap $6\to30$ lowers compliance but raises stress from approximately 0.822529 to 0.822804. With the cap set at 0.8226, projected Green certifies the stress violation. Deliberately failed local and exact solves also test the rollback path.

## Audit protocol

Both local runs finish before the exact control starts. The policies consume no saved reference outputs. All three runs use [`ExactFull`](../editbounds/reference.py) for their full resolutions. It retains the intact stiffness assembly, subtracts the omitted elements and solves the complete 180-DOF edited system over the rationals. Every full solve verifies its exact residual. The control has its own assembly and independently follows the seed and acceptance rule. This separates the search trajectory from the audit data while sharing the same implementation for exact solves.

[The archive](stream.jsonl.gz) starts with all startup trials and their exact solutions. Each following line records a proposal, the full reference and the two policies' evidence, including every available interval, exact fallback value and post-decision state. The archive's `i` field and the summary's `accepted` lists start at zero. The tables below number attempts from one. The four stored truth entries are $C$, two signed readings and $S^4$. [The summary](stream.json) includes timing, source and archive hashes, status counts, and all failed checks.

Scoring regenerates the proposals from scratch for each policy. It checks each interval against the exact answer using rational arithmetic and fourth powers for stress. It replays the width and decision tests, confirms full fallback values, compares acceptances with the exact rule, and verifies the stored state after each call. The online runs also check object identity after rejections. A false prune means rejecting a strictly better, feasible proposal.

## Primary results

The first feasible design appeared on draw 27. The initial missing element IDs were `3, 56, 76, 91, 99, 109, 128, 132`. The final IDs were `20, 30, 66, 102, 115, 126, 145, 151`. Stress fell from 1.008348567 to 0.996041107. Over 1,024 attempts, 1,019 different designs were proposed. Every repeated proposal also received a fresh exact reference.

| Policy | Ledger probes | Green probes | Strict local exclusions | Exact startup | Exact swap calls | All exact calls |
|---|---:|---:|---:|---:|---:|---:|
| Projected | 1,024 | 141 | 995 | 27 | 0 | 27 |
| Ledger | 1,024 | 0 | 883 | 27 | 141 | 168 |
| Full control | 0 | 0 | 0 | 27 | 1,024 | 1,051 |

A strict local exclusion requires $L_C>H_C^*$ or $L_S>101/100$. The policy permits discarding an equality at the work bound, but those decisions would count separately. Equality at the stress limit is feasible. In the primary run the ledger proved 883 proposals strictly worse. Projected Green proved another 112 strictly worse and certified 29 improvements. The ledger-only search reached the same 141 decisions with 112 exact rejections and 29 exact updates. There were no extra parent solves.

All three runs saw **117 stress violations**. Those candidates also had worse work. The stress constraint did not change which candidates won after initialization in this stream. The near-limit continuation below examines a tighter constraint.

There were **zero false prunes, false updates, exact ties, undecided attempts or interval misses**. This covers 2,189 four-output boxes across the two local policies, or 8,756 output intervals. A separate standard-library check reproduced the proposal permutations, endpoint and decision inequalities, state history and recorded digests with `Fraction` arithmetic.

The next table gives the exact-control results after each group of attempts, together with the final stage used by the projected policy within that group.

| Attempts | Ledger decisions | Green decisions | Updates | Infeasible | Ending work | Ending stress |
|---|---:|---:|---:|---:|---:|---:|
| 1–256 | 183 | 73 | 18 | 43 | 0.664609 | 0.997818 |
| 257–512 | 226 | 30 | 5 | 28 | 0.664376 | 0.997331 |
| 513–768 | 236 | 20 | 4 | 21 | 0.663746 | 0.995892 |
| 769–1,024 | 238 | 18 | 2 | 25 | 0.663497 | 0.996041 |

### Time in seconds

| Policy | Setup CPU | Swaps CPU | Total CPU | Setup elapsed | Swaps elapsed | Total elapsed |
|---|---:|---:|---:|---:|---:|---:|
| Projected | 3.745 | 11.703 | 15.448 | 60.766 | 184.307 | 245.073 |
| Ledger | 1.831 | 9.745 | 11.576 | 27.347 | 150.318 | 177.664 |
| Full control | 1.594 | 60.335 | 61.929 | 24.353 | 501.895 | 526.248 |

Each row includes initialization, move generation, decisions and every fallback. Trial generation and the 27 startup solves are charged separately to each policy. Setup also includes the appropriate field or response preparation. The full control includes its own assembly. Both local runs precede the exact control. They use one BLAS thread on CPU 1 with niceness 16. Changing contention strongly affects elapsed time.

The ledger-only and projected searches used 11.305 and 15.086 CPU ms per attempted swap including setup. The full control used 60.477 ms. The 141 projected refinements alone took 10.899 CPU seconds, compared with 8.788 seconds for the 141 direct fallback solves. Projection also required additional setup. These results measure this rational implementation on this mesh.

Across the two searches and their independent verification, the recorded campaign made 1,246 full 180-DOF solves. It took 89.853 CPU seconds and 951.324 elapsed seconds including archive creation and scoring. The intact calibration and a separate check of the already fixed startup procedure accounted for 1 and 27 additional development solves, respectively, outside the timed comparison. The main run performed every startup draw again.

## Near-limit continuation

The primary stress limit did not block any strict work improvement. To test that branch, a second experiment started from the design present after attempt 768. Its work was 0.663746013 and its stress was 0.995891815. The new stress cap of 0.9959, seed and move rule were fixed before this continuation began. The starting design is linked to the primary run. Each policy recomputed its exact solution before the first proposal.

For each incumbent, try all 40 randomly ordered same-cube replacements before moving to randomly ordered cross-cube swaps. The new proposal seed is 891362097. Across 256 distinct proposals, 254 violated the cap. The other two increased compliance. All three policies retained the initial design throughout the continuation.

**Two lower-compliance proposals were rejected because of stress.** The table gives their exact-reference values rounded for display and the stress lower bounds rounded down to nine decimal places. Attempts are numbered from one.

| Attempt | Restore → remove | Work | Stress | Certified stress lower bound |
|---|---|---:|---:|---:|
| 25 | 114 → 115 | 0.663703401 | 0.995909749 | 0.995907869 |
| 152 | 126 → 30 | 0.663405619 | 0.996272143 | 0.996271012 |

The ledger certified 242 strict work exclusions. Projected Green proved a stress violation for each of the 14 remaining proposals. The ledger-only run verified these with 14 full solves. Including startup, the exact call counts were 1, 15 and 257. No ties, undecided cases, false decisions or misses occurred across the 526 local boxes. The [separate summary](stream_pressure.json) and [archive](stream_pressure.jsonl.gz) also passed a second rational check.

The same timing conventions apply. Including archive writing, scoring and all 273 full solves across the three runs, this continuation took 20.981 CPU seconds and 322.119 elapsed seconds.

| Policy | Setup CPU | Swaps CPU | Total CPU | Setup elapsed | Swaps elapsed | Total elapsed |
|---|---:|---:|---:|---:|---:|---:|
| Projected | 2.541 | 1.081 | 3.622 | 38.511 | 16.549 | 55.060 |
| Ledger | 0.175 | 0.997 | 1.172 | 2.712 | 14.829 | 17.541 |
| Full control | 0.096 | 15.856 | 15.952 | 1.504 | 244.296 | 245.800 |

## Reproduce

The recorded environment uses Python 3.12.14, python-flint 0.9.0, NumPy 2.3.5, SciPy 1.17.0 and threadpoolctl 3.6.0. Run from the repository root. Use an available Linux CPU in place of 1 as needed.

```bash
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
taskset -c 1 nice -n 16 .venv/bin/python -m pytest -q -p no:cacheprovider tests/test_stream.py
taskset -c 1 nice -n 16 .venv/bin/python -m scripts.stream_test --cpu 1 --check
taskset -c 1 nice -n 16 .venv/bin/python -m scripts.stream_test --cpu 1 --stem results/stream_repeat
```

`--check` rescores the archive. The last command runs both policies again and solves the exact control from scratch. A fresh output stem avoids overwriting existing evidence. All timings are single-pass measurements on shared hardware. Conclusions apply to this finite-element family, this decision rule and this proposal stream. They do not establish a globally optimal layout or a speedup over production floating-point solvers.

### Check the primary decisions without FLINT

The following optional check uses only the Python standard library. It compares every archived decision with the exact fourth-power stress and compliance tests and verifies the mass budget and post-decision state.

```python
import gzip
import json
from fractions import Fraction as F

cap4 = F(101, 100) ** 4
with gzip.open("results/stream.jsonl.gz", "rt") as data:
    parent, first = json.loads(next(data))[-1]
    best = F(first[0])
    assert F(first[-1]) <= cap4
    for n, line in enumerate(data, 1):
        r = json.loads(line)
        candidate = r["candidate"]
        assert len(candidate) == len({h // 6 for h in candidate}) == 8
        assert len(set(candidate) ^ set(parent)) == 2
        work, _, _, stress4 = map(F, r["truth"])
        win = work < best and stress4 <= cap4
        if win:
            parent, best = candidate, work
        for policy in ("ledger", "projected"):
            p = r[policy]
            assert p["candidate"] == candidate and p["after"] == parent
            assert p["action"] == ("update" if win else "discard")
    assert n == 1024
```

### Reproduce the continuation

The following driver supplies the fixed initial state, tighter cap and local-first proposal order to the unchanged runner. It rescores the existing files if present. To repeat the full solves, change the output stem to a fresh name. The summary records the seed parameter 891362096, and the proposal generator uses the next integer.

```bash
taskset -c 1 nice -n 16 .venv/bin/python - <<'PY'
from pathlib import Path
from random import Random

from scripts import stream_test as study

study.SEED = 891362096
study.CAP = study.Q(9959, 10000)


def starts():
    yield (20, 66, 102, 112, 114, 126, 145, 151)


class LocalFirst:
    def __init__(self):
        self.gen = Random(study.SEED + 1)
        self.parent = None

    def draw(self, parent):
        if self.parent != parent:
            active = {h // 6 for h in parent}
            cross = [
                (a, b) for a in parent for b in range(180) if b // 6 not in active
            ]
            local = [
                (a, b) for a in parent for b in range(180) if b != a and b // 6 == a // 6
            ]
            self.gen.shuffle(cross)
            self.gen.shuffle(local)
            self.moves = cross + local
            self.parent = parent
        return self.moves.pop()


study._starts = starts
study._Moves = LocalFirst
stem = Path("results/stream_pressure")
with study.threadpool_limits(limits=1):
    if not stem.with_suffix(".json").exists():
        study._record(stem, 256)
    study.check(stem)
PY
```
