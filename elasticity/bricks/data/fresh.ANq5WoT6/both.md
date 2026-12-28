# Single-core brick timings

| Method | Set | Children | ms/child incl. seeds | ms/child alone | ms/seed | Speedup | Failed / calls |
|---|---|---:|---:|---:|---:|---:|---:|
| baseline | small | 200 | 203.731 | 195.847 | 197.083 | 1.00× | 0 / 624 |
| baseline | large | 60 | 2344.729 | 2048.371 | 2849.738 | 1.00× | 0 / 198 |
| baseline | nasty | 100 | 61.723 | 54.490 | 69.897 | 1.00× | 0 / 330 |
| judge | small | 200 | 3.725 | 3.488 | 5.932 | 54.70× | 0 / 624 |
| judge | large | 60 | 38.266 | 32.594 | 53.239 | 61.27× | 0 / 198 |
| judge | nasty | 100 | 1.952 | 1.642 | 2.790 | 31.63× | 0 / 330 |

Each time is the median of 3 run means. The first timing column charges the initial design to the children of each wish. Speedup uses that column. Failed calls include wrong verdicts, unproved decisions, reference misses beyond 1e-7 relative and initial intervals wider than 1.05. The raw table also records interval misses with zero tolerance.
