# Accuracy on the timed beams

**Zero failures of containment in 30,720 boxes, before and after outward binary64 conversion.** This is a matched comparison on three sizes, two walks per size and 2,048 transitions per walk. It checks 122,880 output intervals against 49,152 reference values. The small size overlaps the [broader exact study](README.md). Do not add the two totals as if they were independent.

Each body has $3n_x(n_y+1)(n_z+1)$ free scalar coordinates. The cap adds 3–15. For every cap transition we tested the 160-bit trace, the fixed-point trace prepared with Arb and the fixed-point trace prepared by residual correction. For every dispersed transition we tested the ledger with Arb and residual preparation. The [timing runs](timing.md) use four of the five variants. The extra fixed-point variant has a different setup cost.

## How tight were the fast methods?

The width here is $(U-L)/|Y|$, using the raw endpoints and the absolute **true discrete** value. A small displacement makes the ratio unstable. The table gives rounded estimates. The [numerical report](reference-check.json) gives rigorous lower and upper brackets on each statistic and the corresponding absolute widths. It also covers all other preparation methods.

| Method | Body DOFs | Percentile | Work | Tip z | Mid y | Smooth stress |
|---|---:|---|---:|---:|---:|---:|
| Cap, residual setup | 180 | median | 9.71e−12 | 2.46e−11 | 2.51e−10 | 3.06e−10 |
| | | p95 | 2.14e−11 | 5.43e−11 | 5.58e−10 | 1.03e−9 |
| | | max | 2.75e−11 | 7.08e−11 | 7.29e−10 | 1.67e−9 |
| Cap, residual setup | 1,440 | median | 2.25e−11 | 5.14e−11 | 7.13e−10 | 1.54e−9 |
| | | p95 | 5.13e−11 | 1.17e−10 | 1.67e−9 | 5.45e−9 |
| | | max | 6.60e−11 | 1.55e−10 | 2.22e−9 | 8.84e−9 |
| Cap, residual setup | 6,048 | median | 2.73e−11 | 6.57e−11 | 9.90e−10 | 3.27e−9 |
| | | p95 | 6.09e−11 | 1.49e−10 | 2.30e−9 | 1.19e−8 |
| | | max | 7.84e−11 | 1.97e−10 | 3.06e−9 | 1.91e−8 |
| Ledger, residual setup | 180 | median | 0.0966 | 0.234 | 14.0 | 1.06 |
| | | p95 | 0.244 | 0.611 | 150 | 1.66 |
| | | max | 0.372 | 0.920 | 138,500 | 2.03 |
| Ledger, residual setup | 1,440 | median | 0.00700 | 0.0101 | 0.0887 | 0.482 |
| | | p95 | 0.0248 | 0.0373 | 0.362 | 0.906 |
| | | max | 0.0472 | 0.0661 | 0.699 | 1.25 |
| Ledger, residual setup | 6,048 | median | 0.00154 | 0.00207 | 0.0148 | 0.306 |
| | | p95 | 0.00552 | 0.00748 | 0.0575 | 0.579 |
| | | max | 0.00941 | 0.0138 | 0.249 | 0.756 |

For comparison, the 160-bit cap path on the largest beam had median relative widths of $1.29\times10^{-34}$, $2.50\times10^{-34}$, $3.06\times10^{-33}$ and $5.61\times10^{-28}$. Its outward binary64 intervals were the smallest possible on every cap reading on all three sizes. Increasing precision is useful on borderline comparisons, at a [measured cost](timing.md).

The mesh sizes change beam dimensions, point locations and the set of deletion sites. The same cap input stream is used on all three sizes. All three dispersed walks visit 0–16 outstanding holes. These data show what happened on the specified beams. They do not imply monotone improvement on a refinement sequence or a universal error bound as a function of size.

## Reference construction

The 180-coordinate checks use exact linear readings and exact stress fourth powers from full rational solves. For statistics, the root is bracketed on a $2^{-384}$ grid. For the two larger sizes we performed fresh, global banded refactorizations and corrected the fields to a $2^{-288}$ grid. Integer and rational residual verification gives the reference intervals by [this proof](../validation.md). Every residual norm and step count in the repeated large solves agreed with the initial audit. The largest full reference width, any output, was below $8.0\times10^{-61}$.

| Beam | Cap data | Dispersed data |
|---|---|---|
| 180 | [Exact](exact.jsonl.gz) | [Exact](dispersed.jsonl.gz) |
| 1,440 | [Trial and residual](reference-cap-1440.jsonl.gz) | [Trial and residual](reference-dispersed-1440.jsonl.gz) |
| 6,048 | [Trial and residual](reference-cap-6048.jsonl.gz) | [Trial and residual](reference-dispersed-6048.jsonl.gz) |

If the reference lies in $[a,b]$ without a zero crossing and the candidate width is $w$, its relative width lies in
$$
 [w/\max(|a|,|b|),\, w/\min(|a|,|b|)].
$$
Order statistics are monotone in each observation. Apply the same interpolated quantile separately to the lower and upper lists and round outward. The checker uses position $p(n-1)$ with zero-based indexing and linear interpolation. No true output was zero and no reference bracket straddled zero.

## Every comparison with ordinary double precision

These three counts answer different questions.

1. The full double-precision solver returned a value different from nearest rounding of the true solution **49,090 times in 49,152 outputs**. This test uses one solver result per size, walk, step and output. It does not count repeated methods. The reference intervals gave unique nearest values in every case.
2. Of those 49,152 outputs, **49,036** lay outside the smallest interval with binary64 endpoints containing the true solution. Every reference interval was strictly between two consecutive finite numbers. The [raw rounding log](reference-rounding.csv.gz) records the computed value, neighbors, nearest value and both flags in exact hexadecimal notation. Very small relative errors can still span many representable numbers.
3. The five candidate methods return different widths. Comparing each outward binary64 display interval with its full double-precision result gave **27,643 differences in 122,880 comparisons**. The [difference list](double-outside.csv.gz) contains every such case. [Rechecking before display rounding](../audit/raw_vs_display.py) gives 27,730 differences. The [additional 87](../audit/raw_vs_display.csv) landed on outward endpoints. Every verified full reference interval was inside its raw candidate bounds. The larger timing log repeats four methods three times on the same stream.

## Lean evidence for the two larger sizes

[Receipt.accepted](../LocalEdit/ResidualBox.lean) checked every reference summary against its candidate and displayed enclosures, assuming the supplied trial values, stability conditions and residual bounds. The four manifests cover [cap 1,440](receipts-cap-1440.json), [cap 6,048](receipts-cap-6048.json), [dispersed 1,440](receipts-dispersed-1440.json) and [dispersed 6,048](receipts-dispersed-6048.json). They give 8,192 cases, 20,480 four-output boxes and 32,768 minimal binary64 reference intervals.

A [separate check](receipts-sparse.json) recomputed the full integer sums from 16 independently assembled, retained trial fields at scale $2^{-384}$. It covers 59,991 equilibrium equations, 89,032 active stress samples and 40 candidate boxes. The [proof guide](../LEAN.md#larger-numerical-witnesses) lists the hypotheses still needed to turn the arithmetic into a physical result.

## Independent reassembly

A [second implementation](../audit/LARGE_EDGES.md) changes the node ordering, element assembly, solver, field precision and stability estimate. All 512 output intervals from 128 fresh solves lay strictly inside the primary reference intervals, even with the primary margins tightened. An [archive-wide check](../audit/large_edges_lattice.py) found exact compliance monotonicity in the expected direction on all 6,856 pure material transitions and exact repetition on all 804 returns to prior inputs. These are necessary consistency tests. The remaining 1,332 transitions move a boundary. The [retained displacements](../audit/large_edges_fields.jsonl.gz) make it possible to check 16 complete large trial fields without depending on a particular floating factorization.

Use `python -m scripts.reference_check` to reconstruct all six series from the archived records using only the Python standard library. The [generation script](../scripts/large_truth.py) and [reproduction notes](../REPRODUCE.md) give the separate route for rerunning the large solves. The numerical evidence still relies on the stated input model and the mapping from physical cells to the assembled equations.
