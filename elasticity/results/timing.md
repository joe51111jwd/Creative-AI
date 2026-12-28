# Single-thread timings against full reanalysis

Each comparison used 2,048 archived edits, repeated 3 times. The methods took turns going first, with the order rotating every edit. All methods evaluated work, two signed displacements and a smooth stress measure over the whole active model. The local methods also produced outward binary64 intervals. The full method used an independent banded double-precision Cholesky factorization (LAPACK DPBSV) and a scan of all element stresses. Its output has no certified error bound.

The host was an AMD EPYC 9V74 80-Core Processor, with one CPU affinity and one BLAS thread on a shared Linux machine. CPython 3.12.14, NumPy 2.3.5, SciPy 1.17.0 and python-flint 0.9.0 were used. The timings include setup of the fixed part for each method. Each size is the number of scalar free coordinates before attaching the cap. The cap adds 3 to 15. Remote deletions in the other walk leave the coordinate set unchanged.

## Reading the tables

Ratios are full divided by local. A ratio below one favors the full solve. Each entry is the median across repeats of the indicated quantity, including ratios formed **within each repeat**. Setup and mean are shown separately. Online covers queries alone. Prepared includes setup and all queries. Cold adds the measured compilation cost of the fixed-point trace. The ledger uses no such compilation. A dash in a break-even column means no measured saving per query. A finite count is the additional setup cost divided by mean saving, rounded up to at least one. It extrapolates the same workload.

Generation of candidate designs, one warm-up per method, log I/O and comparisons outside the timed calls are excluded. The full fixed beam assembly is reused. No reuse of the edited factorization is assumed. A floating condensation baseline and a comparison with direct stress scans are [reported separately](trace-methods.md).

## Process CPU

| DOFs | Walk | Method | Setup s | Mean ms | p95 ms | Online | Prepared | Cold | Break-even | Cold count |
|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 180 | cap | Full DPBSV | 0.0014 | 0.6614 | 0.9028 | 1 | 1 | 1 | — | — |
| 180 | cap | Trace, 160 bits | 0.1089 | 2.6579 | 3.9717 | 0.248× | 0.244× | 0.244× | — | — |
| 180 | cap | Trace, fixed point | 0.0254 | 0.2168 | 0.3060 | 3.05× | 2.91× | 0.604× | 50 | 4048 |
| 180 | dispersed | Full DPBSV | 0.0012 | 0.3640 | 0.5438 | 1 | 1 | 1 | — | — |
| 180 | dispersed | Ledger, Arb setup | 0.0693 | 0.2741 | 0.5115 | 1.22× | 1.07× | 1.07× | 1279 | 1279 |
| 180 | dispersed | Ledger, residual setup | 0.0168 | 0.2623 | 0.4793 | 1.39× | 1.35× | 1.35× | 175 | 175 |
| 1,440 | cap | Full DPBSV | 0.0057 | 2.7248 | 3.2917 | 1 | 1 | 1 | — | — |
| 1,440 | cap | Trace, 160 bits | 1.1216 | 3.0326 | 4.4620 | 0.899× | 0.753× | 0.753× | — | — |
| 1,440 | cap | Trace, fixed point | 0.1533 | 0.2604 | 0.3489 | 10.5× | 8.14× | 2.35× | 59 | 745 |
| 1,440 | dispersed | Full DPBSV | 0.0067 | 1.9036 | 2.3589 | 1 | 1 | 1 | — | — |
| 1,440 | dispersed | Ledger, Arb setup | 0.8558 | 0.3587 | 0.6697 | 5.31× | 2.46× | 2.46× | 519 | 519 |
| 1,440 | dispersed | Ledger, residual setup | 0.0519 | 0.2817 | 0.5401 | 6.69× | 6.1× | 6.1× | 26 | 26 |
| 6,048 | cap | Full DPBSV | 0.0361 | 19.5566 | 23.6708 | 1 | 1 | 1 | — | — |
| 6,048 | cap | Trace, 160 bits | 9.2188 | 3.7806 | 5.2907 | 5.57× | 2.54× | 2.54× | 532 | 532 |
| 6,048 | cap | Trace, fixed point | 0.8872 | 0.2805 | 0.3900 | 72.2× | 29.3× | 13.2× | 42 | 129 |
| 6,048 | dispersed | Full DPBSV | 0.0366 | 20.1256 | 23.9746 | 1 | 1 | 1 | — | — |
| 6,048 | dispersed | Ledger, Arb setup | 7.7222 | 0.7682 | 1.0819 | 26.5× | 4.41× | 4.41× | 409 | 409 |
| 6,048 | dispersed | Ledger, residual setup | 0.2771 | 0.5908 | 0.8409 | 34.5× | 27.5× | 27.5× | 13 | 13 |

## Elapsed time

| DOFs | Walk | Method | Setup s | Mean ms | p95 ms | Online | Prepared | Cold | Break-even | Cold count |
|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 180 | cap | Full DPBSV | 0.0014 | 0.8966 | 0.9515 | 1 | 1 | 1 | — | — |
| 180 | cap | Trace, 160 bits | 0.1372 | 3.3926 | 5.3878 | 0.261× | 0.256× | 0.256× | — | — |
| 180 | cap | Trace, fixed point | 0.0254 | 0.2617 | 0.3130 | 3.44× | 3.31× | 0.639× | 38 | 3708 |
| 180 | dispersed | Full DPBSV | 0.0012 | 0.4770 | 0.5613 | 1 | 1 | 1 | — | — |
| 180 | dispersed | Ledger, Arb setup | 0.0736 | 0.3825 | 0.5334 | 1.2× | 1.06× | 1.06× | 1361 | 1361 |
| 180 | dispersed | Ledger, residual setup | 0.0168 | 0.3375 | 0.4908 | 1.33× | 1.26× | 1.26× | 253 | 253 |
| 1,440 | cap | Full DPBSV | 0.0057 | 3.5426 | 7.3581 | 1 | 1 | 1 | — | — |
| 1,440 | cap | Trace, 160 bits | 1.3937 | 3.8065 | 7.2066 | 0.939× | 0.794× | 0.794× | — | — |
| 1,440 | cap | Trace, fixed point | 0.1896 | 0.3056 | 0.3570 | 11.6× | 8.91× | 2.45× | 56 | 720 |
| 1,440 | dispersed | Full DPBSV | 0.0068 | 2.4951 | 2.7584 | 1 | 1 | 1 | — | — |
| 1,440 | dispersed | Ledger, Arb setup | 1.0672 | 0.4858 | 0.6818 | 4.79× | 2.53× | 2.53× | 508 | 508 |
| 1,440 | dispersed | Ledger, residual setup | 0.0720 | 0.3611 | 0.5455 | 6.45× | 6.06× | 6.06× | 30 | 30 |
| 6,048 | cap | Full DPBSV | 0.0361 | 24.4258 | 42.6534 | 1 | 1 | 1 | — | — |
| 6,048 | cap | Trace, 160 bits | 11.4410 | 4.7605 | 19.4252 | 5.53× | 2.54× | 2.54× | 530 | 530 |
| 6,048 | cap | Trace, fixed point | 1.0932 | 0.4214 | 0.3984 | 62.4× | 26.8× | 12.8× | 41 | 129 |
| 6,048 | dispersed | Full DPBSV | 0.0605 | 25.0381 | 43.4304 | 1 | 1 | 1 | — | — |
| 6,048 | dispersed | Ledger, Arb setup | 9.6021 | 0.9655 | 1.1309 | 26.2× | 4.32× | 4.32× | 410 | 410 |
| 6,048 | dispersed | Ledger, residual setup | 0.3502 | 0.7977 | 0.8673 | 32.1× | 26× | 26× | 13 | 13 |

## Variation between repeats

| DOFs | Walk | Method | Prepared CPU ratios | Prepared elapsed ratios |
|---:|---|---|---|---|
| 180 | cap | Trace, 160 bits | 0.244×, 0.247×, 0.237× | 0.243×, 0.26×, 0.256× |
| 180 | cap | Trace, fixed point | 3.02×, 2.91×, 2.84× | 3.15×, 3.31×, 3.42× |
| 180 | dispersed | Ledger, Arb setup | 1.07×, 1.21×, 1.05× | 0.952×, 1.14×, 1.06× |
| 180 | dispersed | Ledger, residual setup | 1.35×, 1.35×, 1.34× | 1.17×, 1.39×, 1.26× |
| 1,440 | cap | Trace, 160 bits | 0.765×, 0.753×, 0.743× | 0.794×, 0.817×, 0.769× |
| 1,440 | cap | Trace, fixed point | 8.14×, 8.4×, 7.99× | 8.91×, 8.98×, 8.27× |
| 1,440 | dispersed | Ledger, Arb setup | 2.4×, 2.46×, 2.77× | 2.43×, 2.53×, 2.62× |
| 1,440 | dispersed | Ledger, residual setup | 5.62×, 6.1×, 6.17× | 5.29×, 6.97×, 6.06× |
| 6,048 | cap | Trace, 160 bits | 2.54×, 2.64×, 2.2× | 2.54×, 2.65×, 2.17× |
| 6,048 | cap | Trace, fixed point | 29.3×, 30×, 22.7× | 27.6×, 26.8×, 22.1× |
| 6,048 | dispersed | Ledger, Arb setup | 5.23×, 3.74×, 4.41× | 5.26×, 3.66×, 4.32× |
| 6,048 | dispersed | Ledger, residual setup | 27.5×, 26.6×, 34.5× | 26×, 24.8×, 31.1× |

## Compilation and raw logs

The benchmark compiles the fixed-point helper from source at the start of each cap repeat. The compiler's child CPU time is added for the CPU comparison. Cold time excludes Python startup and imports. All preparation and query totals, compiler charges and timing flags are in [the main data file](timing.json).

| DOFs | Walk | Median compile CPU s | Median compile wall s | Raw runs |
|---:|---|---:|---:|---|
| 180 | cap | 1.810 | 2.291 | [1](timing-cap-180-0.jsonl.gz) · [2](timing-cap-180-1.jsonl.gz) · [3](timing-cap-180-2.jsonl.gz) |
| 180 | dispersed | — | — | [1](timing-dispersed-180-0.jsonl.gz) · [2](timing-dispersed-180-1.jsonl.gz) · [3](timing-dispersed-180-2.jsonl.gz) |
| 1,440 | cap | 1.690 | 2.148 | [1](timing-cap-1440-0.jsonl.gz) · [2](timing-cap-1440-1.jsonl.gz) · [3](timing-cap-1440-2.jsonl.gz) |
| 1,440 | dispersed | — | — | [1](timing-dispersed-1440-0.jsonl.gz) · [2](timing-dispersed-1440-1.jsonl.gz) · [3](timing-dispersed-1440-2.jsonl.gz) |
| 6,048 | cap | 1.807 | 2.268 | [1](timing-cap-6048-0.jsonl.gz) · [2](timing-cap-6048-1.jsonl.gz) · [3](timing-cap-6048-2.jsonl.gz) |
| 6,048 | dispersed | — | — | [1](timing-dispersed-6048-0.jsonl.gz) · [2](timing-dispersed-6048-1.jsonl.gz) · [3](timing-dispersed-6048-2.jsonl.gz) |

The [standard-library check](timing-check.json) covered 36,864 interleaved rows and 110,592 timed calls. There were no recorded changes in certified boxes and 0 changes in full-solve values compared with the original run. We independently recomputed 294,912 comparisons to ordinary floats from the archived rationals, including 80,502 outside flags across repeats. The [original difference log](double-outside.csv.gz) includes a further fast variant. A flag is a disagreement with a rounded numerical solve. True containment is checked separately in the [study](README.md#ordinary-floating-point-differences).
