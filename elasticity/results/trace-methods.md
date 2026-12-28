# What the cached stress calculation saves

On the 6,048-DOF beam, scanning every exterior stress used **66× as much CPU time** as evaluating the cached stress polynomial. Including setup and all other work in the 1,024 queries, that ratio fell to **1.98×**. At both smaller sizes one of three repeats favored scanning.

On the largest beam, the certified implementation cost 5.71× as much as the floating-point calculation with cached stresses. A full DPBSV solve cost 14.25× as much as the certified implementation. These are medians of paired CPU time ratios for this experiment with compiled code ready.

## Controlled comparison

Each method saw the same first 1,024 archived cap queries for each size, in order. The prefix contains 909 distinct designs. The 115 repeats were kept and every solver recomputed every query. The cases include 113, 200, 256, 283 and 172 queries with zero, one, two, three and four fins respectively. The beams contain 180, 1,920 and 9,216 tetrahedra. Each cap contributes another two to six tetrahedra and three to fifteen private displacement components. The four outputs are compliance, two signed displacements and the smooth fourth-root stress. Full, Rebuild, Scan and Gram return **uncertified binary64 estimates**.

* **Full** uses [BandedFull](../editbounds/reference.py). It copies a fixed exterior assembly into a fresh band, assembles the cap, refactors the entire matrix by DPBSV and scans all stresses.
* **Rebuild** repeats the entire BandedFull constructor on every query, including the fixed exterior assembly. Its answers must match Full.
* **Scan** and **Gram** use the same floating-point trace elimination, local cap assembly, Cholesky solve and observation rows. Scan reconstructs each beam displacement and traverses every tetrahedron. Gram contracts a precomputed fourth-moment polynomial.
* **Quick** uses [QuickCache](../editbounds/quick.py), including residual-based setup, checked fixed-point evaluation, rational bounds and outward binary64 export.

For trace indices \(t\) and all other free indices \(r\), solve \(K_{rr}[c,H]=[f_r,-K_{rt}]\) with one banded factorization and 13 right-hand sides. The implementation keeps identity rows for the 12 prescribed trace coordinates. Extend the response by \(c_t=0,\ H_t=I\). The displacement is \(c+Hx\) for trace vector \(x\). Both floating trace methods store the Schur complement, condensed load, compliance constant and two observation rows. Gram shifts \(x\) by the trace displacement of the fixed anchor before evaluating the exterior moment \(z^TGz\). Here \(z\) holds the 91 upper-triangular products of the 13 augmented coordinates and \(G\) is the sum of outer products of the squared von Mises coefficients. The added cap stress is evaluated directly in every method.

## Timings

Each cell is the median of its statistic over three fresh preparations and passes. Setup and query columns use process CPU time. Totals include setup and 1,024 queries. Elapsed totals sum those same timed regions. The final column also charges one warm-up call and the initial compiler CPU cost. Taking medians separately means columns need not add exactly.

| Beam DOFs | Method | Setup ms | Query mean µs | Query median µs | Query p95 µs | Total CPU s | Total elapsed s | CPU s with compilation |
|---:|:---|---:|---:|---:|---:|---:|---:|---:|
| 180 | Full | 1.14 | 482 | 422 | 576 | 0.495 | 0.653 | 0.495 |
| | Rebuild | 0.025 | 1,242 | 1,072 | 1,405 | 1.272 | 1.722 | 1.273 |
| | Scan | 1.77 | 38.3 | 27.5 | 62.4 | 0.041 | 0.056 | 6.741 |
| | Gram | 3.02 | 33.1 | 28.6 | 56.2 | 0.036 | 0.058 | 7.367 |
| | Quick | 26.2 | 217 | 184 | 310 | 0.248 | 0.320 | 2.229 |
| 1,440 | Full | 7.24 | 2,435 | 2,151 | 2,718 | 2.499 | 3.203 | 2.501 |
| | Rebuild | 0.006 | 8,279 | 7,721 | 9,846 | 8.478 | 10.882 | 8.487 |
| | Scan | 10.0 | 101 | 88.4 | 156 | 0.115 | 0.139 | 6.815 |
| | Gram | 16.3 | 91.0 | 56.7 | 107 | 0.109 | 0.155 | 7.440 |
| | Quick | 172 | 339 | 302 | 429 | 0.502 | 0.748 | 2.483 |
| 6,048 | Full | 41.0 | 19,467 | 18,982 | 22,351 | 19.976 | 25.404 | 19.996 |
| | Rebuild | 0.007 | 60,169 | 57,809 | 71,133 | 61.613 | 76.702 | 61.695 |
| | Scan | 67.1 | 384 | 244 | 467 | 0.461 | 0.574 | 7.161 |
| | Gram | 90.1 | 142 | 84.2 | 185 | 0.235 | 0.325 | 7.566 |
| | Quick | 802 | 516 | 410 | 713 | 1.357 | 1.704 | 3.338 |

The isolated measurements replayed the same precomputed trace vectors in a separate batch. They include the calls, reconstruction or contraction, and collection of the exterior moments. Each reproduced its corresponding timed stress. Online ratios include every step of each query. Total ratios include setup. Each ratio is calculated within a repeat before taking the median.

| DOFs | Isolated Scan µs | Isolated Gram µs | Isolated Scan / Gram | Online Scan / Gram | Total Scan / Gram | Online Quick / Gram | Total Quick / Gram | Total Full / Quick |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 180 | 3.67 | 1.57 | 2.08 | 1.07 | 1.04 | 6.30 | 6.63 | 1.98 |
| 1,440 | 36.3 | 2.10 | 17.66 | 1.30 | 1.20 | 4.72 | 5.98 | 4.49 |
| 6,048 | 141 | 1.83 | 66.20 | 2.67 | 1.98 | 4.20 | 5.71 | 14.25 |

For each repeat, start with setup time and add the actual CPU cost of each query. On the largest beam, Gram stayed ahead of Scan through the last query starting from queries 85, 1 and 84 in the three repeats. At 1,440 DOFs the results were 270, never and 60. At 180 DOFs they were 642, never and 199. These crossings depend on timing noise and the order of the inputs.

Gram retained 67,808 bytes of numerical data, versus 54,848, 519,968 and 2,400,032 bytes respectively for Scan as beam size increased. Quick stored 32,240 bytes of interval coefficients and other online numerical data. These counts exclude object overhead, diagnostics, scratch space and compiler state.

The process used one CPU on a shared AMD EPYC 9V74 host, pinned to logical CPU 3 at nice 16. OpenBLAS, Numba and FLINT each used one thread. No other large benchmark ran on that CPU during measurement. All five methods were interleaved for each input, covering every ordering in each complete cycle of 120 queries. This exposes even the small methods to cache and memory effects from the full solves. The isolated batch and the interleaved measurements therefore answer different questions.

The measured Numba startup CPU cost was 6.280 s for the common local solve, 0.419 s for Scan and 1.050 s for Gram. Quick compiled its native library in 1.980 CPU seconds, including the compiler subprocess. The final column of the first table charges those costs once for each method and size. With these startup charges, scanning finished ahead of Gram at every size. Imports, input loading, checks and logging are excluded. Quick also differs in implementation language, coefficient layout, numerical arithmetic and interval export. The Quick / Gram ratio compares complete implementations and cannot isolate the cost of certification alone.

## Numerical checks

All 9,216 recorded queries reproduced the same outputs across repeats at their respective size and input index. Full agreed with the archived DPBSV results, and Rebuild agreed with Full. Scan and Gram gave identical compliance and point displacements. Their stress outputs differed by at most \(5.33\times10^{-15}\).

The table gives upper limits rounded up for the largest relative error across all four outputs and for the largest absolute stress error. Every reference excluded zero. The last column counts how many of 4,096 point estimates fell outside even the reference interval rounded outward to binary64.

| DOFs | Method | Max relative error | Max absolute stress error | Outside rounded reference |
|---:|:---|---:|---:|---:|
| 180 | Full, Rebuild | 1.67e−13 | 1.27e−13 | 4,057 |
| | Scan, Gram | 1.73e−13 | 1.09e−13 | 4,096 |
| 1,440 | Full, Rebuild | 1.43e−12 | 2.68e−12 | 4,096 |
| | Scan, Gram | 1.46e−12 | 2.50e−12 | 4,096 |
| 6,048 | Full, Rebuild | 1.09e−11 | 1.55e−11 | 4,096 |
| | Scan, Gram | 1.07e−11 | 1.53e−11 | 4,096 |

All four floating methods had every component outside the unrounded, much narrower archive. Quick matched its own archived interval endpoints. Each of its 12,288 component intervals contained the corresponding tight reference and lay inside its own outward binary64 export. The maximum exported Quick stress widths for the three sizes were approximately 9.85e−9, 5.14e−8 and 1.06e−7.

At 180 DOFs we also checked all 1,024 independent rational full solutions, testing the fourth power for stress. At the larger sizes the comparison used the existing narrow cap enclosures with a separate [full-system residual audit](audit-cap.json).

A high-precision archive supplies a dyadic enclosure \([l,h]\). For a binary64 point \(y\), the exact absolute error lies between \(\max(0,l-y,y-h)\) and \(\max(|y-l|,|y-h|)\). The script compares exact rationals and rounds these reported bounds outwards. For intervals excluding zero, the latter bound divided by \(\min(|l|,|h|)\) bounds the relative error. These are retrospective comparisons with the reference. They provide no online certificate for the floating solvers.

## Reproduction

[Code](../scripts/float_trace.py) · [Tests](../tests/test_float_trace.py) · [Summary and digests](trace-summary.json) · Raw runs for [180](trace-180.jsonl.gz), [1,440](trace-1440.jsonl.gz) and [6,048](trace-6048.jsonl.gz) beam DOFs.

From the repository root, verify the recorded outputs, timings and input hashes or rerun in a fresh directory.

```sh
.venv/bin/python -m scripts.float_trace --check
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 NUMBA_NUM_THREADS=1 \
  taskset -c 3 nice -n 16 .venv/bin/python -m scripts.float_trace --out results/trace-repeat
```
