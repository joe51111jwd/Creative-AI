"""Deterministic uniqueness check for the integer stiffnesses in grouped Lean inputs.

Requires the generated files, plus the independently regenerated SHA-256
digests in audit/*_batches.json. Uses only the Python standard library.
"""
from __future__ import annotations

from argparse import ArgumentParser
from collections import Counter
from hashlib import sha256
from math import isqrt
from pathlib import Path
import json

from .field_readback import REFERENCE, require, sparse

PRIMES = (134217689, 16777213, 16777199)


def determinant(rows, p):
    """Return a nonzero determinant mod p, or None on any zero pivot.

    Over the prime field eliminate the leading coordinate of each symmetric
    trailing block. After the first step only upper triangles are accessed.
    We leave integer sums unreduced until their row becomes the pivot row.
    A failed attempt has no bearing on invertibility over the rationals.
    """
    n = len(rows)
    M = [[row.get(j, 0) % p for j in range(n)] for row in rows]
    det = 1
    for k, top in enumerate(M):
        pivot = top[k] % p
        if not pivot:
            return None
        det = det * pivot % p
        multiplier = pow(-pivot, -1, p)
        tail = [(j, top[j] % p) for j in range(k+1, n) if top[j] % p]
        for pos, (i, v) in enumerate(tail):
            factor = multiplier * v % p
            row = M[i]
            for j, w in tail[pos:]:
                row[j] += factor * w
    require(0 < det < p, 'unexpected zero product of nonzero pivots')
    return det


def read_matrix(line):
    spec, eq, _ = line.split(b'"', 2)
    require(spec.endswith(b',equations% ') and int(spec.split(b',')[2]) > 0,
            'invalid scale for integer stiffness')
    entries = eq.decode().split(';')
    n = len(entries)
    rows = []
    for i, entry in enumerate(entries):
        index, _, coeffs = entry.split('|')
        require(i == int(index), 'misnumbered equation')
        rows.append(sparse(coeffs, n))
    for i, row in enumerate(rows):
        require(all(rows[j].get(i) == v for j, v in row.items()), 'nonsymmetric input')
    return rows


def check_batches(group, sources):
    for prime in PRIMES:
        require(prime >= 2 and all(prime % d for d in range(2, isqrt(prime)+1)),
                'nonprime modulus')
    prefix = b'noncomputable def model : Field := '
    pivots = Counter()
    successes = Counter()
    digest = sha256()
    fields = 0
    for batch, raw in sources:
        ids = batch['ids']
        require(sha256(raw).hexdigest() == batch['sha256'], 'proof input changed')
        models = (line for line in raw.splitlines() if line.startswith(prefix))
        equations = 0
        for idx, line in zip(ids, models, strict=True):
            require(idx == fields, 'wrong field order')
            rows = read_matrix(line)
            n = len(rows)
            equations += n
            for prime in PRIMES:
                det = determinant(rows, prime)
                if det is not None:
                    successes[prime] += 1
                    pivots[prime] += n
                    digest.update(f'{idx} {n} {prime} {det}\n'.encode())
                    break
            else:
                raise ArithmeticError(f'{group} field {idx} has no modular rank witness')
            fields += 1
        require(equations == batch['equations'], 'wrong equation count')
    return dict(fields=fields, equations=sum(pivots.values()),
                nonzero_determinants_by_prime=successes,
                nonzero_pivots_by_prime=pivots, determinant_sha256=digest.hexdigest())


def check(group, folder, limit=None):
    manifest = json.loads(Path(f'audit/{group}_batches.json').read_text())

    def materialized():
        for batch in manifest['batches'][:limit]:
            ids = batch['ids']
            path = folder / f'{group}_{ids[0]}_{ids[-1]}.lean'
            yield batch, path.read_bytes()

    return check_batches(group, materialized())


def main():
    p = ArgumentParser(description=__doc__)
    p.add_argument('dataset', choices=[*REFERENCE, 'all'])
    p.add_argument('--pilot', action='store_true')
    p.add_argument('--work', type=Path, default=Path('.work/groups'))
    args = p.parse_args()
    names = tuple(REFERENCE) if args.dataset == 'all' else (args.dataset,)
    data = {k: check(k, args.work, 1 if args.pilot else None) for k in names}
    print(json.dumps(data, indent=2))


if __name__ == '__main__':
    main()
