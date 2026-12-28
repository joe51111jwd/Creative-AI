# Exact fourth moments for sparse Green edits

The grouped cache resolved all 523,776 pairwise stress comparisons on this sample. Projection left 47,246 undecided. Grouping took 3.06 times the CPU time of projection and used 66,045 coefficients per bucket. Use it when the eligible set is modest and the projected stress interval is too wide.

This small example removes two tetrahedra from different cubes and attaches a loaded cap in the same query. It prepares only the old free coordinates incident on the removed elements or the interface.

```python
from itertools import product

from editbounds import Green
from editbounds.examples import beam_probes, beam_region, cap_region
from editbounds.model import ANCHOR, Mesh
from editbounds.quartic import with_quartic
from editbounds.reference import ExactFull, exact_misses

mesh = Mesh(2, 2, 2)
base = beam_region(mesh)
remove = (3, 9)
patch = cap_region(mesh, ANCHOR)
nodes = set(mesh.trace)
for i in remove:
    nodes.update(base.cells[i].nodes)
eligible_dofs = [d for d in product(sorted(nodes), range(3)) if d not in base.fixed]
g = Green.prepare(base, beam_probes(mesh), sites=eligible_dofs, bits=160)
q = with_quartic(g)
box = q.evaluate(remove, patch)
print(box.binary64())

# Separate full solve for this example's check only.
assert not exact_misses(box, ExactFull(mesh).solve(ANCHOR, remove))
```

An optional `sites=subset` in `with_quartic` restricts an existing cache further without a new anchor solve. `grouped=False` keeps the direct Gram. The original Green cache remains usable. All edits are relative to the anchor and inherit Green's support, geometry, load and nonsingularity checks. New nodes need no preparation. `project` has no effect on a quartic cache.

## Identity and cost

For each original tetrahedron let \(R_e\) contain the local anchor displacement and the \(s\) eligible Green responses, with zero prescribed rows. Let \(H_e\) be the quadratic form of squared von Mises stress and \(t=(1,w)\) the augmented update weights. Packing \(R_e^T H_e R_e\) with off-diagonal entries added gives \(c_e\), so \(q_e=\mathrm{vm}_e^2=c_e^T z\), where \(z_{ij}=t_i t_j\) for \(i\le j\). The bucket fourth moment is
\[
\sum_e q_e^2=z^T \left(\sum_e c_e c_e^T\right) z.
\]
Grouping terms by their four sorted labels preserves this polynomial. The [Lean identity](../LocalEdit/Quartic.lean) addresses real arithmetic. The [implementation](../editbounds/quartic.py) encloses all coefficients and evaluations in Arb balls. Finite precision and cancellation still affect width. Each removed sample's updated \(q_e^2\) is subtracted. Refined retained samples are subtracted and added back separately. Green evaluates new elements directly and takes the fourth root after adding \(\epsilon^4\).

With \(p_s=(s+1)(s+2)/2\), a bucket stores \(p_s^2\) Gram entries or \(\binom{s+4}{4}\) grouped coefficients. Both are \(O((s+1)^4)\). For \(m\) samples the classical Gram build costs \(O(m p_s^2)\) arithmetic and uses temporary \(O(m p_s + p_s^2)\) storage per bucket plus an augmented copy of the selected response columns. Grouping still builds a full Gram first. The default allocation guard rejects more than two million logical Gram entries across buckets and can be overridden with `max_entries`. A query touching \(k\) old scalar DOFs reads the corresponding counts with \(k\) in place of \(s\). Grouped evaluation uses \(O(k+1)\) extra space. This covers the stress contraction only. The local solve, removed and added elements, and requested refinements have separate costs.

## Paired measurement

[Seed and summary](quartic.json) · [Raw records](quartic.jsonl.gz) · [Runner](../scripts/quartic_test.py) · [Tests](../tests/test_quartic.py)

The \(5\times3\times2\) P1 beam starts with two cap tetrahedra, 183 free DOFs, one bucket, 33 shuffled eligible DOFs and 160-bit working precision. We sampled 256 distinct patterns of two to four support-side tetrahedron deletions without replacement. One of two mechanically equivalent clamped choices was omitted. Each pattern was paired with an unchanged cap, complete cap retirement with load cancellation, apex motion, and addition of one to four fins. The three Green variants received identical refinements in the affected beam cubes. Each edit touched 6–33 old scalar DOFs and introduced 0–12 new ones. All 1,024 designs and all 1,024 exact output tuples were distinct.

All three methods had **zero misses** for all four outputs, both as exact dyadic bounds and after outward binary64 export. The independent Python `Fraction` replay found every one of the 4,096 grouped outputs strictly between consecutive binary64 numbers. These are the tightest representable closed binary64 intervals. The direct Gram gave the same binary64 boxes. There were no equal stresses. A strict order requires disjoint intervals.

| Method | Median relative stress width | Maximum relative width | Strict binary64 stress orders |
|---|---:|---:|---:|
| Projected | 1.69e−3 | 8.35e−1 | 476,530 |
| Grouped | 1.24e−41 | 2.38e−36 | 523,776 |
| Direct Gram | 1.24e−41 | 2.57e−36 | 523,776 |

Widths above are measured before binary64 export, divided by the reference stress. Cap retirement gave the largest differences, with median relative width 0.782 projected and 2.16e−36 grouped.

| Method | Arb entries per bucket | Setup CPU s | Query CPU s | Total CPU s | Total elapsed s |
|---|---:|---:|---:|---:|---:|
| Projected | 3,335 | 0.322 | 7.730 | 8.052 | 33.19 |
| Grouped | 66,045 | 1.951 | 22.700 | 24.650 | 97.34 |
| Direct Gram | 354,025 | 1.348 | 117.366 | 118.715 | 489.49 |
| Full rational | — | 0.054 | 73.511 | 73.565 | 304.68 |

The table charges common Green preparation to each Green strategy. The JSON reports the incremental setup costs separately. Green query times include outward binary64 export. Timings exclude patch generation, logging and post-run comparisons. The full reference refactors the rational system, checks its residual and recomputes every retained stress. Its last logged component is the exact fourth power, compared using rational powers of the bounds. The process ran single-threaded on CPU 2 at nice 12. Elapsed times include contention. Process peak RSS through the queries was 188.7 MiB with all three caches and the reference resident. Preparing all 183 columns would require 289,680,400 intermediate Gram entries and 49,332,470 grouped coefficients per bucket. The observed time ratios apply only to this edit family and implementation.

To replay the recorded checks or run a fresh comparison from the repository root, use

```sh
.venv/bin/python -m scripts.quartic_test --check
taskset -c 2 nice -n 12 .venv/bin/python -m scripts.quartic_test --folder results/quartic-repeat
```
