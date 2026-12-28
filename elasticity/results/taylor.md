# Stress widths and timing on the matched dispersed edits

**All 5,952 edits with outstanding holes produced strictly narrower stress intervals.** The median improvement factors over all edits were 3.16, 12.36 and 21.45 in order of increasing size. All 192 returns to the intact model recovered its original bounds. The Taylor method used more CPU time than the original residual ledger at every size. Including setup, the full banded solve used 0.82, 3.73 and 13.79 times the Taylor method's CPU time.

The [Taylor ledger](../editbounds/taylor.py) described in the [derivation](../taylor.md) adds one [certified stress adjoint](../audit/GRADIENT.md) to the original [residual ledger](../editbounds/patch.py) initialized by [`quick_anchor`](../editbounds/quick.py). It bounds the first variation at a piecewise displacement estimate, adds a quartic remainder and intersects with the original stress interval. Both methods update a reversible state. Each encloses work, two signed readings and global smooth stress for the same active tetrahedra.

The [measurements](taylor.json) cover three beams of 180, 1,440 and 6,048 free scalar coordinates. Each beam follows its original 2,048 edits generated with seed 20261229. Each of 64 cycles removes one tetrahedron in each of 16 different cubes, then restores those cubes in randomized order. This gives 1,984 edits with outstanding holes and 64 returns to the intact state per beam. The largest beam has more cells and a different aspect ratio. These are separate workloads.

## What was checked

Both methods enclosed all 24,576 reference values, before and after binary64 conversion. Every Taylor stress interval lay within the matching residual-ledger interval. The first three endpoint pairs agreed exactly between methods on every edit. Each method repeated the same output stream across three fresh runs per size. The 6,144 edit occurrences are counted once each, including repeated physical states.

* For 180 coordinates, compare work and signed readings directly with exact full rational solutions. For each nonnegative stress endpoint, compare its fourth power to the exact regularized fourth moment.
* For 1,440 and 6,048 coordinates, reconstitute the [certified full-system intervals](references.md) from the archived trial summaries, checking the recorded residual norms and refinement counts. Require each new interval to contain the entire corresponding reference interval.
* Repeat containment checks on outward binary64 endpoints. Independently compare their bit patterns with an exact-fraction conversion using a nearest float and an adjacent representable neighbor if needed.
* Check the active tetrahedron set after each edit. Confirm exact restoration of the intact bounds at every return, both from `set_cell` and a separate `bounds()` call. Compare repeated rational and binary64 outputs and verify the original ledger against its authenticated [input records](reference-check.json).

The [full solver](../editbounds/reference.py) reuses the fixed assembly, applies all current deletions, performs a fresh double-precision banded Cholesky solve and scans all element stresses. Its four binary64 values are a timing baseline. The containment tests use the separate references above. The full solver reproduced the binary64 readings in the earlier full-solve archive. At every intact return all four floating answers lay outside both methods' narrow exported intervals. This occurred for 768 readings per method, all at the intact state. No other full-solver value lay outside either exported box. None of these discrepancies was a failed containment check against the verified reference.

## Width of the rooted stress interval

For $S=(10^{-12}+\sum_e\mathrm{VM}_e^4)^{1/4}$, absolute width means $w=H-L$ for the **rooted** interval and relative width means $w/S$. Given the certified root enclosure $[a,b]$ with $a>0$, the reported relative width lies in $[w/b,w/a]$. The 180-coordinate reference uses a $2^{-384}$ grid to enclose this root for width statistics. Containment on that beam uses the original exact fourth moment.

The following tables use all 2,048 edits per size, including returns to the intact state. The quantile at $p$ interpolates linearly at zero-based index $p(n-1)$ in the sorted values. Rational arithmetic gives separate lower and upper bounds for each statistic, followed by directed binary64 conversion. Displayed numbers are rounded for readability. [The JSON](taylor.json) preserves both endpoints, corresponding results after binary64 export, separate summaries for nonempty and restored states, and paired improvements by hole count.

### Absolute width

| Free coordinates | Method | Min | Median | p95 | Max |
|---:|---|---:|---:|---:|---:|
| 180 | Residual ledger | 3.2708e-21 | 1.1068 | 1.8038 | 2.319 |
| 180 | Taylor ledger | 3.2708e-21 | 0.33511 | 0.83048 | 1.2172 |
| 1,440 | Residual ledger | 9.0384e-16 | 0.46975 | 0.88553 | 1.2286 |
| 1,440 | Taylor ledger | 9.0384e-16 | 0.036302 | 0.15685 | 0.29162 |
| 6,048 | Residual ledger | 5.5626e-22 | 0.26586 | 0.5033 | 0.65703 |
| 6,048 | Taylor ledger | 5.5626e-22 | 0.011823 | 0.046549 | 0.083329 |

### Relative width

| Free coordinates | Method | Min | Median | p95 | Max |
|---:|---|---:|---:|---:|---:|
| 180 | Residual ledger | 3.2905e-21 | 1.0618 | 1.6633 | 2.0261 |
| 180 | Taylor ledger | 3.2905e-21 | 0.32124 | 0.7664 | 1.0693 |
| 1,440 | Residual ledger | 9.3093e-16 | 0.48201 | 0.90611 | 1.2485 |
| 1,440 | Taylor ledger | 9.3093e-16 | 0.037303 | 0.16041 | 0.29634 |
| 6,048 | Residual ledger | 6.4087e-22 | 0.30619 | 0.57894 | 0.75561 |
| 6,048 | Taylor ledger | 6.4087e-22 | 0.013618 | 0.053564 | 0.095741 |

### How much narrower?

Compute $w_\mathrm{ledger}/w_\mathrm{Taylor}$ on each matched edit before taking quantiles. A factor of one means the widths tied. The last column omits intact returns. The same factor applies to the relative widths because both have the same reference denominator.

| Free coordinates | Min | Median | p95 | Max | Active median |
|---:|---:|---:|---:|---:|---:|
| 180 | 1 | 3.1581 | 14.48 | 255.64 | 3.2147 |
| 1,440 | 1 | 12.357 | 61.426 | 798.73 | 12.686 |
| 6,048 | 1 | 21.455 | 105.56 | 1287.6 | 21.982 |

No stress interval had zero width. The improvements were largest in the one-hole group, whose median factors were 15.40, 61.99 and 111.14. With 16 holes the corresponding medians were 2.56, 8.10 and 13.66. All 5,952 active improvements and 192 intact ties survived binary64 export. The minimum relative widths after export were 1.1169e-16, 1.0292e-15 and 1.2791e-16. Medians and upper quantiles at the displayed precision agreed with the raw results.

## Measured cost

Each of three repetitions builds each method from scratch. The order rotates by repetition at setup and by both edit and repetition at query time. Thus every method goes first, second and third once on each edit. Local setup clears the shared patch templates, and Taylor setup also clears the gradient templates. All methods warm up on the first removal and its reversal. Timers exclude those warm-ups, generation of edit lists, reference checks and log I/O.

Both local query timers include `set_cell`, the exact rational enclosure and directed conversion of all four outputs to binary64. Full timings include the complete solve and stress scan. Each full query uses a fresh factorization. Process CPU and elapsed time cover matching calls on the same machine. Ratios divide full by local time, so values above one favor the local method. Each entry is a median across three repetitions. The ratios are formed within each repetition before taking medians.

### Process CPU time

| Free coordinates | Method | Setup s | Mean ms | Median ms | p95 ms | Total s | Online ratio | Ratio with setup |
|---:|---|---:|---:|---:|---:|---:|---:|---:|
| 180 | Full | 0.0015 | 0.3572 | 0.2890 | 0.5059 | 0.733 | 1.000× | 1.000× |
| 180 | Residual ledger | 0.0173 | 0.2692 | 0.2518 | 0.4662 | 0.570 | 1.475× | 1.428× |
| 180 | Taylor ledger | 0.0366 | 0.4456 | 0.4377 | 0.8033 | 0.950 | 0.852× | 0.819× |
| 1,440 | Full | 0.0078 | 2.2003 | 1.9254 | 2.7145 | 4.514 | 1.000× | 1.000× |
| 1,440 | Residual ledger | 0.0701 | 0.3529 | 0.2846 | 0.5856 | 0.778 | 5.968× | 5.552× |
| 1,440 | Taylor ledger | 0.1537 | 0.5217 | 0.4620 | 0.9006 | 1.181 | 4.238× | 3.734× |
| 6,048 | Full | 0.0572 | 20.8157 | 18.0229 | 26.8217 | 42.666 | 1.000× | 1.000× |
| 6,048 | Residual ledger | 0.2964 | 0.9724 | 0.4013 | 1.3518 | 2.435 | 20.496× | 17.524× |
| 6,048 | Taylor ledger | 0.6722 | 1.2276 | 0.5545 | 1.4707 | 3.186 | 17.457× | 13.792× |

### Elapsed time

| Free coordinates | Method | Setup s | Mean ms | Median ms | p95 ms | Total s | Online ratio | Ratio with setup |
|---:|---|---:|---:|---:|---:|---:|---:|---:|
| 180 | Full | 0.0015 | 0.5499 | 0.2926 | 0.6050 | 1.128 | 1.000× | 1.000× |
| 180 | Residual ledger | 0.0252 | 0.4484 | 0.2555 | 0.5401 | 0.941 | 1.226× | 1.200× |
| 180 | Taylor ledger | 0.0638 | 0.7832 | 0.4523 | 1.1123 | 1.668 | 0.764× | 0.740× |
| 1,440 | Full | 0.0078 | 2.8018 | 1.9445 | 3.6500 | 5.766 | 1.000× | 1.000× |
| 1,440 | Residual ledger | 0.0894 | 0.4786 | 0.2861 | 0.6153 | 1.052 | 5.716× | 5.334× |
| 1,440 | Taylor ledger | 0.1910 | 0.7484 | 0.4753 | 0.9348 | 1.676 | 3.743× | 3.441× |
| 6,048 | Full | 0.0693 | 22.0825 | 18.4651 | 41.8658 | 45.261 | 1.000× | 1.000× |
| 6,048 | Residual ledger | 0.3775 | 1.1522 | 0.4038 | 1.4799 | 2.572 | 20.728× | 17.595× |
| 6,048 | Taylor ledger | 0.8347 | 1.3303 | 0.5583 | 1.5320 | 3.718 | 17.785× | 13.814× |

Relative to the residual ledger, the Taylor method used 1.69, 1.49 and 1.40 times as much process CPU including setup. The more precise stress result costs an additional intact adjoint and local corrections. On the 6,048-coordinate beam the median Taylor query took 0.5545 ms of CPU. Occasional long calls raised the mean to 1.2276 ms. The three full-to-Taylor CPU ratios including setup there ranged from 10.85 to 15.28. No outliers were removed.

Measurements used CPU 4, niceness 13, one FLINT thread and one OpenBLAS thread on a shared AMD EPYC 9V74 host. Software versions were Python 3.12.14, python-flint 0.9.0, NumPy 2.3.5 and SciPy 1.17.0. The complete benchmark including all checks and writing the query logs took 187.73 CPU seconds and 214.45 elapsed seconds, with 179.4 MiB peak resident memory.

The timings use the corrected [low-precision root handling](../audit/taylor_rounding.json). An earlier version could safely refuse at 16 bits for a lower bound that straddled zero. This study uses 160-bit ledger arithmetic. For the additional adjoint, setup recomputes the intact displacement and verifies both trial fields on a $2^{-256}$ grid. All timings here are from fresh repetitions after that correction. The output digest was unchanged at every size.

## Reproduce

The [benchmark script](../scripts/taylor_test.py) checks the original uncompressed stream digests in [the reference manifest](reference-check.json). The [180](taylor-180.jsonl.gz), [1,440](taylor-1440.jsonl.gz) and [6,048](taylor-6048.jsonl.gz) logs store the edit, active set, rational and binary64 endpoints, full-solve values, and nanoseconds per query in CPU then wall order. Taylor values are at the top level. The original method is in `ledger`. Identical output records from the three repetitions share storage. Any differences are recorded explicitly in `changed`. The summary contains setup timings, per-run output digests and adjoint diagnostics.

From the repository root, run

```bash
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
.venv/bin/python -m scripts.taylor_test --check
taskset -c 4 nice -n 13 .venv/bin/python -m scripts.taylor_test --pilot 64
```

The check command rescores the stored results and timings. The pilot performs all three repetitions on a short prefix of each stream without writing files. For fresh timings, use a folder containing the input archives and reference manifest with no preexisting Taylor outputs. The commands below create such a directory and pass it via `--folder`.

```bash
d=$(mktemp -d)
for f in results/{dispersed,dispersed-*,ledger-*,reference-dispersed-*,audit-dispersed-*}.jsonl.gz results/reference-check.json
do
    ln -s "$PWD/$f" "$d/"
done
taskset -c 4 nice -n 13 .venv/bin/python -m scripts.taylor_test --folder "$d"
.venv/bin/python -m scripts.taylor_test --folder "$d" --check
```

Use an available CPU on another host. Timings will vary with the machine and load.
