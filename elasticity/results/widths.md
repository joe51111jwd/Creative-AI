# Interval widths against exact re-solves

The width is the full upper minus lower difference, before rounding to binary64 unless specified. Relative widths use the absolute value of the exact output, including the fourth root for stress. They are fractions. Multiply by 100 for percent. Quantiles are linearly interpolated on the sorted list at index $q(n-1)$ starting at zero. Only these descriptive statistics use floating approximations.

Reading 1 is usually vertical tip displacement and reading 2 a transverse midspan component. The transfer study also contains general signed measurements. The studies use different designs. Use the matched comparisons in [the main results](README.md) when choosing an algorithm.

## Median relative width

| Study | Cases | Work | Reading 1 | Reading 2 | Stress | Smallest binary64 brackets |
|---|---:|---:|---:|---:|---:|---:|
| Anchored cap, 160 bits | 2,048 | 2.513e-40 | 4.291e-40 | 3.803e-39 | 2.271e-36 | 8,192 / 8,192 |
| Fixed-point cap, Arb setup | 2,048 | 9.707e-12 | 2.465e-11 | 2.511e-10 | 3.054e-10 | 0 / 8,192 |
| Fixed-point cap, residual setup | 2,048 | 9.707e-12 | 2.465e-11 | 2.511e-10 | 3.057e-10 | 0 / 8,192 |
| Dispersed deletions, Arb setup | 2,048 | 0.09664 | 0.2338 | 13.99 | 1.062 | 256 / 8,192 |
| Dispersed deletions, residual setup | 2,048 | 0.09664 | 0.2338 | 13.99 | 1.062 | 256 / 8,192 |
| Dispersed, Atlas step 1 | 2,048 | 0.0004851 | 0.001307 | 0.06982 | 0.07822 | 640 / 8,192 |
| Dispersed, Atlas step 2 | 2,048 | 7.488e-06 | 2.126e-05 | 0.001082 | 0.01136 | 640 / 8,192 |
| Dispersed, Atlas step 3 | 2,048 | 1.657e-07 | 4.6e-07 | 2.16e-05 | 0.003581 | 693 / 8,192 |
| Mixed sites, one bucket | 2,048 | 5.277e-42 | 6.896e-42 | 2.862e-41 | 0.001352 | 6,144 / 8,192 |
| Mixed sites, four buckets | 2,048 | 5.277e-42 | 6.896e-42 | 2.862e-41 | 0.0008337 | 6,144 / 8,192 |
| Mixed sites, nearby samples | 2,048 | 5.277e-42 | 6.896e-42 | 2.862e-41 | 0.0003859 | 6,144 / 8,192 |
| Mixed sites, projected | 2,048 | 5.277e-42 | 6.896e-42 | 2.862e-41 | 0.0002883 | 6,144 / 8,192 |
| Mixed sites, two anchors | 2,048 | 1.255e-42 | 1.844e-42 | 2.401e-41 | 0.0001957 | 6,144 / 8,192 |
| Checked transfer | 2,048 | 1.053e-15 | 2.365e-15 | 2.235e-14 | 3.745e-14 | 29 / 8,192 |
| Checked transfer, merged rows | 2,048 | 1.053e-15 | 2.356e-15 | 2.23e-14 | 3.745e-14 | 30 / 8,192 |
| Checked transfer, one correction | 2,048 | 3.652e-30 | 1.012e-29 | 1.46e-28 | 1.788e-28 | 8,192 / 8,192 |
| Quartic study, projected | 1,024 | 2.274e-43 | 2.732e-43 | 2.073e-42 | 0.001693 | 3,072 / 4,096 |
| Quartic study, grouped terms | 1,024 | 2.274e-43 | 2.732e-43 | 2.073e-42 | 1.236e-41 | 4,096 / 4,096 |
| Quartic study, Gram | 1,024 | 2.274e-43 | 2.732e-43 | 2.073e-42 | 1.242e-41 | 4,096 / 4,096 |

A smallest bracket has equal binary64 endpoints at a representable truth or two adjacent numbers with the truth strictly between them. Every reference in these tables was nonzero. Repeated methods, corrected trials, and repeated designs are separate entries.

## Relative widths

| Study | Output | Median | 95th percentile | Maximum |
|---|---|---:|---:|---:|
| Anchored cap, 160 bits | Work | 2.513e-40 | 2.633e-40 | 2.716e-40 |
| Anchored cap, 160 bits | Reading 1 | 4.291e-40 | 4.298e-40 | 4.303e-40 |
| Anchored cap, 160 bits | Reading 2 | 3.803e-39 | 3.811e-39 | 3.814e-39 |
| Anchored cap, 160 bits | Stress | 2.271e-36 | 3.845e-36 | 4.848e-36 |
| Fixed-point cap, Arb setup | Work | 9.707e-12 | 2.144e-11 | 2.752e-11 |
| Fixed-point cap, Arb setup | Reading 1 | 2.465e-11 | 5.431e-11 | 7.08e-11 |
| Fixed-point cap, Arb setup | Reading 2 | 2.511e-10 | 5.585e-10 | 7.286e-10 |
| Fixed-point cap, Arb setup | Stress | 3.054e-10 | 1.032e-09 | 1.668e-09 |
| Fixed-point cap, residual setup | Work | 9.707e-12 | 2.144e-11 | 2.752e-11 |
| Fixed-point cap, residual setup | Reading 1 | 2.465e-11 | 5.431e-11 | 7.08e-11 |
| Fixed-point cap, residual setup | Reading 2 | 2.511e-10 | 5.585e-10 | 7.286e-10 |
| Fixed-point cap, residual setup | Stress | 3.057e-10 | 1.032e-09 | 1.669e-09 |
| Dispersed deletions, Arb setup | Work | 0.09664 | 0.2438 | 0.3721 |
| Dispersed deletions, Arb setup | Reading 1 | 0.2338 | 0.6111 | 0.9197 |
| Dispersed deletions, Arb setup | Reading 2 | 13.99 | 150.2 | 1.385e+05 |
| Dispersed deletions, Arb setup | Stress | 1.062 | 1.663 | 2.026 |
| Dispersed deletions, residual setup | Work | 0.09664 | 0.2438 | 0.3721 |
| Dispersed deletions, residual setup | Reading 1 | 0.2338 | 0.6111 | 0.9197 |
| Dispersed deletions, residual setup | Reading 2 | 13.99 | 150.2 | 1.385e+05 |
| Dispersed deletions, residual setup | Stress | 1.062 | 1.663 | 2.026 |
| Dispersed, Atlas step 1 | Work | 0.0004851 | 0.007052 | 0.02626 |
| Dispersed, Atlas step 1 | Reading 1 | 0.001307 | 0.01835 | 0.07099 |
| Dispersed, Atlas step 1 | Reading 2 | 0.06982 | 1.588 | 1023 |
| Dispersed, Atlas step 1 | Stress | 0.07822 | 0.2895 | 0.5451 |
| Dispersed, Atlas step 2 | Work | 7.488e-06 | 0.0006068 | 0.005128 |
| Dispersed, Atlas step 2 | Reading 1 | 2.126e-05 | 0.001499 | 0.01728 |
| Dispersed, Atlas step 2 | Reading 2 | 0.001082 | 0.09199 | 75.51 |
| Dispersed, Atlas step 2 | Stress | 0.01136 | 0.08721 | 0.2551 |
| Dispersed, Atlas step 3 | Work | 1.657e-07 | 7.462e-05 | 0.001321 |
| Dispersed, Atlas step 3 | Reading 1 | 4.6e-07 | 0.0002058 | 0.004432 |
| Dispersed, Atlas step 3 | Reading 2 | 2.16e-05 | 0.008183 | 8.206 |
| Dispersed, Atlas step 3 | Stress | 0.003581 | 0.03253 | 0.1345 |
| Mixed sites, one bucket | Work | 5.277e-42 | 4.924e-39 | 6.798e-39 |
| Mixed sites, one bucket | Reading 1 | 6.896e-42 | 8.992e-40 | 1.271e-39 |
| Mixed sites, one bucket | Reading 2 | 2.862e-41 | 1.129e-37 | 7.506e-36 |
| Mixed sites, one bucket | Stress | 0.001352 | 9.756 | 9.864 |
| Mixed sites, four buckets | Work | 5.277e-42 | 4.924e-39 | 6.798e-39 |
| Mixed sites, four buckets | Reading 1 | 6.896e-42 | 8.992e-40 | 1.271e-39 |
| Mixed sites, four buckets | Reading 2 | 2.862e-41 | 1.129e-37 | 7.506e-36 |
| Mixed sites, four buckets | Stress | 0.0008337 | 7.609 | 7.689 |
| Mixed sites, nearby samples | Work | 5.277e-42 | 4.924e-39 | 6.798e-39 |
| Mixed sites, nearby samples | Reading 1 | 6.896e-42 | 8.992e-40 | 1.271e-39 |
| Mixed sites, nearby samples | Reading 2 | 2.862e-41 | 1.129e-37 | 7.506e-36 |
| Mixed sites, nearby samples | Stress | 0.0003859 | 7.391 | 7.627 |
| Mixed sites, projected | Work | 5.277e-42 | 4.924e-39 | 6.798e-39 |
| Mixed sites, projected | Reading 1 | 6.896e-42 | 8.992e-40 | 1.271e-39 |
| Mixed sites, projected | Reading 2 | 2.862e-41 | 1.129e-37 | 7.506e-36 |
| Mixed sites, projected | Stress | 0.0002883 | 0.4813 | 0.5054 |
| Mixed sites, two anchors | Work | 1.255e-42 | 2.368e-40 | 7.537e-40 |
| Mixed sites, two anchors | Reading 1 | 1.844e-42 | 2.724e-40 | 8.69e-40 |
| Mixed sites, two anchors | Reading 2 | 2.401e-41 | 9.967e-40 | 3.23e-38 |
| Mixed sites, two anchors | Stress | 0.0001957 | 0.003228 | 0.01169 |
| Checked transfer | Work | 1.053e-15 | 1.908e-14 | 1.765e-13 |
| Checked transfer | Reading 1 | 2.365e-15 | 4.268e-14 | 1.727e-12 |
| Checked transfer | Reading 2 | 2.235e-14 | 1.374e-13 | 5.63e-12 |
| Checked transfer | Stress | 3.745e-14 | 9.95e-13 | 9.754e-12 |
| Checked transfer, merged rows | Work | 1.053e-15 | 1.908e-14 | 1.765e-13 |
| Checked transfer, merged rows | Reading 1 | 2.356e-15 | 4.21e-14 | 1.694e-12 |
| Checked transfer, merged rows | Reading 2 | 2.23e-14 | 1.374e-13 | 5.63e-12 |
| Checked transfer, merged rows | Stress | 3.745e-14 | 9.95e-13 | 9.754e-12 |
| Checked transfer, one correction | Work | 3.652e-30 | 2.355e-27 | 2.181e-25 |
| Checked transfer, one correction | Reading 1 | 1.012e-29 | 5.899e-27 | 8.947e-25 |
| Checked transfer, one correction | Reading 2 | 1.46e-28 | 2.053e-26 | 8.179e-24 |
| Checked transfer, one correction | Stress | 1.788e-28 | 1.277e-25 | 7.961e-24 |
| Quartic study, projected | Work | 2.274e-43 | 6.741e-40 | 7.136e-40 |
| Quartic study, projected | Reading 1 | 2.732e-43 | 1.156e-40 | 1.212e-40 |
| Quartic study, projected | Reading 2 | 2.073e-42 | 1.259e-38 | 9.231e-36 |
| Quartic study, projected | Stress | 0.001693 | 0.8035 | 0.8347 |
| Quartic study, grouped terms | Work | 2.274e-43 | 6.741e-40 | 7.136e-40 |
| Quartic study, grouped terms | Reading 1 | 2.732e-43 | 1.156e-40 | 1.212e-40 |
| Quartic study, grouped terms | Reading 2 | 2.073e-42 | 1.259e-38 | 9.231e-36 |
| Quartic study, grouped terms | Stress | 1.236e-41 | 2.217e-36 | 2.382e-36 |
| Quartic study, Gram | Work | 2.274e-43 | 6.741e-40 | 7.136e-40 |
| Quartic study, Gram | Reading 1 | 2.732e-43 | 1.156e-40 | 1.212e-40 |
| Quartic study, Gram | Reading 2 | 2.073e-42 | 1.259e-38 | 9.231e-36 |
| Quartic study, Gram | Stress | 1.242e-41 | 2.389e-36 | 2.566e-36 |

## Absolute widths in model units

| Study | Output | Median | 95th percentile | Maximum |
|---|---|---:|---:|---:|
| Anchored cap, 160 bits | Work | 3.251e-39 | 3.358e-39 | 3.379e-39 |
| Anchored cap, 160 bits | Reading 1 | 2.959e-39 | 3.013e-39 | 3.024e-39 |
| Anchored cap, 160 bits | Reading 2 | 1.185e-39 | 1.207e-39 | 1.212e-39 |
| Anchored cap, 160 bits | Stress | 1.331e-35 | 1.985e-35 | 2.343e-35 |
| Fixed-point cap, Arb setup | Work | 1.246e-10 | 2.667e-10 | 3.472e-10 |
| Fixed-point cap, Arb setup | Reading 1 | 1.705e-10 | 3.755e-10 | 4.934e-10 |
| Fixed-point cap, Arb setup | Reading 2 | 7.832e-11 | 1.745e-10 | 2.3e-10 |
| Fixed-point cap, Arb setup | Stress | 1.73e-09 | 5.698e-09 | 9.852e-09 |
| Fixed-point cap, residual setup | Work | 1.246e-10 | 2.667e-10 | 3.472e-10 |
| Fixed-point cap, residual setup | Reading 1 | 1.705e-10 | 3.755e-10 | 4.934e-10 |
| Fixed-point cap, residual setup | Reading 2 | 7.832e-11 | 1.745e-10 | 2.3e-10 |
| Fixed-point cap, residual setup | Stress | 1.731e-09 | 5.7e-09 | 9.853e-09 |
| Dispersed deletions, Arb setup | Work | 0.06805 | 0.1808 | 0.3038 |
| Dispersed deletions, Arb setup | Reading 1 | 0.2874 | 0.802 | 1.366 |
| Dispersed deletions, Arb setup | Reading 2 | 0.07714 | 0.3035 | 0.4703 |
| Dispersed deletions, Arb setup | Stress | 1.107 | 1.804 | 2.319 |
| Dispersed deletions, residual setup | Work | 0.06805 | 0.1808 | 0.3038 |
| Dispersed deletions, residual setup | Reading 1 | 0.2874 | 0.802 | 1.366 |
| Dispersed deletions, residual setup | Reading 2 | 0.07714 | 0.3035 | 0.4703 |
| Dispersed deletions, residual setup | Stress | 1.107 | 1.804 | 2.319 |
| Dispersed, Atlas step 1 | Work | 0.0003471 | 0.005264 | 0.02144 |
| Dispersed, Atlas step 1 | Reading 1 | 0.001586 | 0.02373 | 0.1128 |
| Dispersed, Atlas step 1 | Reading 2 | 0.0003219 | 0.006105 | 0.02728 |
| Dispersed, Atlas step 1 | Stress | 0.08146 | 0.31 | 0.6239 |
| Dispersed, Atlas step 2 | Work | 5.317e-06 | 0.0004575 | 0.003779 |
| Dispersed, Atlas step 2 | Reading 1 | 2.655e-05 | 0.001973 | 0.02339 |
| Dispersed, Atlas step 2 | Reading 2 | 4.599e-06 | 0.0004324 | 0.005911 |
| Dispersed, Atlas step 2 | Stress | 0.01182 | 0.09614 | 0.2697 |
| Dispersed, Atlas step 3 | Work | 1.173e-07 | 5.456e-05 | 0.0009733 |
| Dispersed, Atlas step 3 | Reading 1 | 5.632e-07 | 0.0002735 | 0.006 |
| Dispersed, Atlas step 3 | Reading 2 | 1.004e-07 | 5.216e-05 | 0.00138 |
| Dispersed, Atlas step 3 | Stress | 0.00375 | 0.03517 | 0.1422 |
| Mixed sites, one bucket | Work | 6.843e-41 | 3.881e-39 | 1.008e-38 |
| Mixed sites, one bucket | Reading 1 | 4.755e-41 | 1.89e-39 | 6.092e-39 |
| Mixed sites, one bucket | Reading 2 | 9.086e-42 | 2.029e-40 | 6.563e-40 |
| Mixed sites, one bucket | Stress | 0.007566 | 9.766 | 9.813 |
| Mixed sites, four buckets | Work | 6.843e-41 | 3.881e-39 | 1.008e-38 |
| Mixed sites, four buckets | Reading 1 | 4.755e-41 | 1.89e-39 | 6.092e-39 |
| Mixed sites, four buckets | Reading 2 | 9.086e-42 | 2.029e-40 | 6.563e-40 |
| Mixed sites, four buckets | Stress | 0.004778 | 7.616 | 7.645 |
| Mixed sites, nearby samples | Work | 6.843e-41 | 3.881e-39 | 1.008e-38 |
| Mixed sites, nearby samples | Reading 1 | 4.755e-41 | 1.89e-39 | 6.092e-39 |
| Mixed sites, nearby samples | Reading 2 | 9.086e-42 | 2.029e-40 | 6.563e-40 |
| Mixed sites, nearby samples | Stress | 0.002238 | 7.419 | 7.613 |
| Mixed sites, projected | Work | 6.843e-41 | 3.881e-39 | 1.008e-38 |
| Mixed sites, projected | Reading 1 | 4.755e-41 | 1.89e-39 | 6.092e-39 |
| Mixed sites, projected | Reading 2 | 9.086e-42 | 2.029e-40 | 6.563e-40 |
| Mixed sites, projected | Stress | 0.00166 | 0.4833 | 0.5054 |
| Mixed sites, two anchors | Work | 1.214e-41 | 3.076e-39 | 1.008e-38 |
| Mixed sites, two anchors | Reading 1 | 8.518e-42 | 1.89e-39 | 6.092e-39 |
| Mixed sites, two anchors | Reading 2 | 2.396e-42 | 1.992e-40 | 6.563e-40 |
| Mixed sites, two anchors | Stress | 0.0007095 | 0.0117 | 0.04821 |
| Checked transfer | Work | 6.789e-15 | 2.728e-13 | 6.387e-12 |
| Checked transfer | Reading 1 | 3.543e-15 | 3.331e-13 | 6.006e-12 |
| Checked transfer | Reading 2 | 1.859e-15 | 1.049e-13 | 1.304e-12 |
| Checked transfer | Stress | 2.53e-13 | 1.66e-11 | 1.916e-10 |
| Checked transfer, merged rows | Work | 6.789e-15 | 2.728e-13 | 6.387e-12 |
| Checked transfer, merged rows | Reading 1 | 3.527e-15 | 3.273e-13 | 5.969e-12 |
| Checked transfer, merged rows | Reading 2 | 1.853e-15 | 1.039e-13 | 1.304e-12 |
| Checked transfer, merged rows | Stress | 2.53e-13 | 1.66e-11 | 1.916e-10 |
| Checked transfer, one correction | Work | 2.362e-29 | 2.757e-26 | 4.213e-24 |
| Checked transfer, one correction | Reading 1 | 1.351e-29 | 3.986e-26 | 3.856e-24 |
| Checked transfer, one correction | Reading 2 | 7.743e-30 | 2.065e-26 | 3.125e-24 |
| Checked transfer, one correction | Stress | 1.153e-27 | 2.119e-24 | 1.418e-22 |
| Quartic study, projected | Work | 3.086e-42 | 4.62e-40 | 4.991e-40 |
| Quartic study, projected | Reading 1 | 1.915e-42 | 1.395e-40 | 1.513e-40 |
| Quartic study, projected | Reading 2 | 6.505e-43 | 1.998e-41 | 2.142e-41 |
| Quartic study, projected | Stress | 0.01074 | 0.8073 | 0.8331 |
| Quartic study, grouped terms | Work | 3.086e-42 | 4.62e-40 | 4.991e-40 |
| Quartic study, grouped terms | Reading 1 | 1.915e-42 | 1.395e-40 | 1.513e-40 |
| Quartic study, grouped terms | Reading 2 | 6.505e-43 | 1.998e-41 | 2.142e-41 |
| Quartic study, grouped terms | Stress | 7.967e-41 | 2.263e-36 | 2.49e-36 |
| Quartic study, Gram | Work | 3.086e-42 | 4.62e-40 | 4.991e-40 |
| Quartic study, Gram | Reading 1 | 1.915e-42 | 1.395e-40 | 1.513e-40 |
| Quartic study, Gram | Reading 2 | 6.505e-43 | 1.998e-41 | 2.142e-41 |
| Quartic study, Gram | Stress | 8.003e-41 | 2.439e-36 | 2.68e-36 |

## Absolute widths after outward binary64 conversion

| Study | Output | Median | 95th percentile | Maximum |
|---|---|---:|---:|---:|
| Anchored cap, 160 bits | Work | 1.776e-15 | 1.776e-15 | 1.776e-15 |
| Anchored cap, 160 bits | Reading 1 | 8.882e-16 | 8.882e-16 | 8.882e-16 |
| Anchored cap, 160 bits | Reading 2 | 5.551e-17 | 5.551e-17 | 5.551e-17 |
| Anchored cap, 160 bits | Stress | 8.882e-16 | 8.882e-16 | 8.882e-16 |
| Fixed-point cap, Arb setup | Work | 1.246e-10 | 2.667e-10 | 3.472e-10 |
| Fixed-point cap, Arb setup | Reading 1 | 1.705e-10 | 3.755e-10 | 4.934e-10 |
| Fixed-point cap, Arb setup | Reading 2 | 7.832e-11 | 1.745e-10 | 2.3e-10 |
| Fixed-point cap, Arb setup | Stress | 1.73e-09 | 5.698e-09 | 9.852e-09 |
| Fixed-point cap, residual setup | Work | 1.246e-10 | 2.667e-10 | 3.472e-10 |
| Fixed-point cap, residual setup | Reading 1 | 1.705e-10 | 3.755e-10 | 4.934e-10 |
| Fixed-point cap, residual setup | Reading 2 | 7.832e-11 | 1.745e-10 | 2.3e-10 |
| Fixed-point cap, residual setup | Stress | 1.731e-09 | 5.7e-09 | 9.853e-09 |
| Dispersed deletions, Arb setup | Work | 0.06805 | 0.1808 | 0.3038 |
| Dispersed deletions, Arb setup | Reading 1 | 0.2874 | 0.802 | 1.366 |
| Dispersed deletions, Arb setup | Reading 2 | 0.07714 | 0.3035 | 0.4703 |
| Dispersed deletions, Arb setup | Stress | 1.107 | 1.804 | 2.319 |
| Dispersed deletions, residual setup | Work | 0.06805 | 0.1808 | 0.3038 |
| Dispersed deletions, residual setup | Reading 1 | 0.2874 | 0.802 | 1.366 |
| Dispersed deletions, residual setup | Reading 2 | 0.07714 | 0.3035 | 0.4703 |
| Dispersed deletions, residual setup | Stress | 1.107 | 1.804 | 2.319 |
| Dispersed, Atlas step 1 | Work | 0.0003471 | 0.005264 | 0.02144 |
| Dispersed, Atlas step 1 | Reading 1 | 0.001586 | 0.02373 | 0.1128 |
| Dispersed, Atlas step 1 | Reading 2 | 0.0003219 | 0.006105 | 0.02728 |
| Dispersed, Atlas step 1 | Stress | 0.08146 | 0.31 | 0.6239 |
| Dispersed, Atlas step 2 | Work | 5.317e-06 | 0.0004575 | 0.003779 |
| Dispersed, Atlas step 2 | Reading 1 | 2.655e-05 | 0.001973 | 0.02339 |
| Dispersed, Atlas step 2 | Reading 2 | 4.599e-06 | 0.0004324 | 0.005911 |
| Dispersed, Atlas step 2 | Stress | 0.01182 | 0.09614 | 0.2697 |
| Dispersed, Atlas step 3 | Work | 1.173e-07 | 5.456e-05 | 0.0009733 |
| Dispersed, Atlas step 3 | Reading 1 | 5.632e-07 | 0.0002735 | 0.006 |
| Dispersed, Atlas step 3 | Reading 2 | 1.004e-07 | 5.216e-05 | 0.00138 |
| Dispersed, Atlas step 3 | Stress | 0.00375 | 0.03517 | 0.1422 |
| Mixed sites, one bucket | Work | 1.776e-15 | 1.776e-15 | 1.776e-15 |
| Mixed sites, one bucket | Reading 1 | 8.882e-16 | 8.882e-16 | 8.882e-16 |
| Mixed sites, one bucket | Reading 2 | 5.551e-17 | 5.551e-17 | 1.11e-16 |
| Mixed sites, one bucket | Stress | 0.007566 | 9.766 | 9.813 |
| Mixed sites, four buckets | Work | 1.776e-15 | 1.776e-15 | 1.776e-15 |
| Mixed sites, four buckets | Reading 1 | 8.882e-16 | 8.882e-16 | 8.882e-16 |
| Mixed sites, four buckets | Reading 2 | 5.551e-17 | 5.551e-17 | 1.11e-16 |
| Mixed sites, four buckets | Stress | 0.004778 | 7.616 | 7.645 |
| Mixed sites, nearby samples | Work | 1.776e-15 | 1.776e-15 | 1.776e-15 |
| Mixed sites, nearby samples | Reading 1 | 8.882e-16 | 8.882e-16 | 8.882e-16 |
| Mixed sites, nearby samples | Reading 2 | 5.551e-17 | 5.551e-17 | 1.11e-16 |
| Mixed sites, nearby samples | Stress | 0.002238 | 7.419 | 7.613 |
| Mixed sites, projected | Work | 1.776e-15 | 1.776e-15 | 1.776e-15 |
| Mixed sites, projected | Reading 1 | 8.882e-16 | 8.882e-16 | 8.882e-16 |
| Mixed sites, projected | Reading 2 | 5.551e-17 | 5.551e-17 | 1.11e-16 |
| Mixed sites, projected | Stress | 0.00166 | 0.4833 | 0.5054 |
| Mixed sites, two anchors | Work | 1.776e-15 | 1.776e-15 | 1.776e-15 |
| Mixed sites, two anchors | Reading 1 | 8.882e-16 | 8.882e-16 | 8.882e-16 |
| Mixed sites, two anchors | Reading 2 | 5.551e-17 | 5.551e-17 | 1.11e-16 |
| Mixed sites, two anchors | Stress | 0.0007095 | 0.0117 | 0.04821 |
| Checked transfer | Work | 7.994e-15 | 2.765e-13 | 6.395e-12 |
| Checked transfer | Reading 1 | 3.886e-15 | 3.363e-13 | 6.011e-12 |
| Checked transfer | Reading 2 | 1.95e-15 | 1.051e-13 | 1.304e-12 |
| Checked transfer | Stress | 2.54e-13 | 1.66e-11 | 1.916e-10 |
| Checked transfer, merged rows | Work | 7.994e-15 | 2.765e-13 | 6.395e-12 |
| Checked transfer, merged rows | Reading 1 | 3.83e-15 | 3.304e-13 | 5.976e-12 |
| Checked transfer, merged rows | Reading 2 | 1.943e-15 | 1.042e-13 | 1.304e-12 |
| Checked transfer, merged rows | Stress | 2.54e-13 | 1.66e-11 | 1.916e-10 |
| Checked transfer, one correction | Work | 8.882e-16 | 3.553e-15 | 2.842e-14 |
| Checked transfer, one correction | Reading 1 | 2.22e-16 | 3.553e-15 | 1.421e-14 |
| Checked transfer, one correction | Reading 2 | 1.388e-17 | 4.441e-16 | 7.105e-15 |
| Checked transfer, one correction | Stress | 8.882e-16 | 3.553e-15 | 7.105e-15 |
| Quartic study, projected | Work | 1.776e-15 | 1.776e-15 | 1.776e-15 |
| Quartic study, projected | Reading 1 | 8.882e-16 | 8.882e-16 | 8.882e-16 |
| Quartic study, projected | Reading 2 | 5.551e-17 | 5.551e-17 | 5.551e-17 |
| Quartic study, projected | Stress | 0.01074 | 0.8073 | 0.8331 |
| Quartic study, grouped terms | Work | 1.776e-15 | 1.776e-15 | 1.776e-15 |
| Quartic study, grouped terms | Reading 1 | 8.882e-16 | 8.882e-16 | 8.882e-16 |
| Quartic study, grouped terms | Reading 2 | 5.551e-17 | 5.551e-17 | 5.551e-17 |
| Quartic study, grouped terms | Stress | 8.882e-16 | 8.882e-16 | 8.882e-16 |
| Quartic study, Gram | Work | 1.776e-15 | 1.776e-15 | 1.776e-15 |
| Quartic study, Gram | Reading 1 | 8.882e-16 | 8.882e-16 | 8.882e-16 |
| Quartic study, Gram | Reading 2 | 5.551e-17 | 5.551e-17 | 5.551e-17 |
| Quartic study, Gram | Stress | 8.882e-16 | 8.882e-16 | 8.882e-16 |

## Disagreements with ordinary double precision

Each row compares 2,048 binary64 full refactorizations with one algorithm's outward brackets. Rows with identical full solutions are counted separately across algorithms. Columns count components outside the bracket. The final column is the largest excess over any endpoint in that row, in model units. The raw [exception list](double-outside.csv.gz) identifies each such comparison.

| Run | Cases affected | Work | Reading 1 | Reading 2 | Stress | Largest excess |
|---|---:|---:|---:|---:|---:|---:|
| cap-180 | 2048 | 2029 | 2039 | 2048 | 1989 | 6.164e-13 |
| quick-180 | 0 | 0 | 0 | 0 | 0 | 0 |
| fast-180 | 0 | 0 | 0 | 0 | 0 | 0 |
| dispersed-180 | 64 | 64 | 64 | 64 | 64 | 2.309e-14 |
| ledger-180 | 64 | 64 | 64 | 64 | 64 | 2.309e-14 |
| cap-1440 | 2048 | 2048 | 2048 | 2048 | 2048 | 3.985e-11 |
| quick-1440 | 0 | 0 | 0 | 0 | 0 | 0 |
| fast-1440 | 0 | 0 | 0 | 0 | 0 | 0 |
| dispersed-1440 | 64 | 64 | 64 | 64 | 64 | 5.655e-12 |
| ledger-1440 | 64 | 64 | 64 | 64 | 64 | 5.655e-12 |
| cap-6048 | 2048 | 2048 | 2048 | 2048 | 2048 | 5.019e-10 |
| quick-6048 | 717 | 717 | 92 | 0 | 0 | 2.806e-10 |
| fast-6048 | 717 | 717 | 92 | 0 | 0 | 2.806e-10 |
| dispersed-6048 | 64 | 64 | 64 | 64 | 64 | 7.924e-11 |
| ledger-6048 | 64 | 64 | 64 | 64 | 64 | 7.924e-11 |

Across all methods and sizes, 27,643 component differences occurred in 7,962 run/case pairs. Exact or independently enclosed full solutions passed the associated bound checks. See [diagnostics.json](diagnostics.json) and [correction.json](correction.json) for the underlying data.
