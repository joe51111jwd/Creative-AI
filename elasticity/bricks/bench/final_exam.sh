#!/usr/bin/env bash
# Build, freeze and evaluate a new fixed-size suite from one integer seed.
set -euo pipefail
if [[ "$#" != 1 || ! "$1" =~ ^[0-9]+$ ]]; then
    printf 'Usage  %s NONNEGATIVE_INTEGER_SEED\n' "$0" >&2
    exit 2
fi
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 NUMBA_NUM_THREADS=1
out=$(mktemp -d bricks/data/fresh.XXXXXXXX)
printf 'Seed %s  %s\n' "$1" "$out"
.venv/bin/python -m bricks.bench fresh --seed "$1" --root "$out"
.venv/bin/python -m bricks.bench check --root "$out" --results "$out/both.csv" >/dev/null
printf 'Verified archived results in %s\n' "$out"
