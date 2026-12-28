# Single-core brick timings

| Method | Set | Children | ms/child incl. seeds | ms/child alone | ms/seed | Speedup | Failed / calls |
|---|---|---:|---:|---:|---:|---:|---:|
| judge | h12 | 10000 | 1.590 | 0.625 | 0.965 | — | 0 / 60000 |

Each time is the median of 3 run means. The first timing column charges the initial design to the children of each wish. Speedup uses that column. Failed calls include wrong verdicts, unproved decisions, reference misses beyond 1e-7 relative and initial intervals wider than 1.05. The raw table also records interval misses with zero tolerance.
