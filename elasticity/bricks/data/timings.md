# Single-core brick timings

| Method | Set | Children | ms/child incl. seeds | ms/child alone | ms/seed | Speedup | Failed / calls |
|---|---|---:|---:|---:|---:|---:|---:|
| baseline | small | 200 | 216.631 | 206.947 | 242.115 | 1.00× | 0 / 624 |
| baseline | large | 60 | 1953.389 | 1737.740 | 2162.014 | 1.00× | 0 / 198 |
| baseline | nasty | 100 | 63.763 | 55.141 | 90.152 | 1.00× | 0 / 330 |
| judge | small | 200 | 4.554 | 4.278 | 6.908 | 47.56× | 0 / 624 |
| judge | large | 60 | 32.544 | 28.027 | 45.176 | 60.02× | 0 / 198 |
| judge | nasty | 100 | 2.076 | 1.690 | 3.841 | 30.72× | 0 / 330 |

Each time is the median of 3 run means. The first timing column charges the initial design to the children of each wish. Speedup uses that column. Failed calls include wrong verdicts, unproved decisions, reference misses beyond 1e-7 relative and initial intervals wider than 1.05. The raw table also records interval misses with zero tolerance.
