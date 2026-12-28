"""Bundle the deliverables with a reproducible, checked SHA-256 manifest.

Run with 'python -m scripts.package'. Only project sources, checked-in inputs
and results are included. No Lean build, caches or environments are required.
"""

from __future__ import annotations

import argparse
import hashlib
import os
import stat
import subprocess
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LEAN_ROOT = {
    "LocalEdit.lean",
    "lean-toolchain",
    "lake-manifest.json",
    "lakefile.toml",
    "scripts/Theorems.lean",
    "scripts/bwrap-empty-run.py",
    "scripts/compare.py",
    "scripts/integrity.py",
    "scripts/supplement.py",
    "results/comparator.json",
    "results/kernel-all.json",
    "results/kernel-examples.json",
    "results/kernel-grid.json",
    "results/kernel-weights.json",
    "results/kernel-transfer.json",
    "continuum/Transfer.lean",
    "scripts/transfer_proofs.py",
    "scripts/inspect_exports.py",
    "results/statement-recovery.json",
    "results/tiny.jsonl.gz",
    "results/walk-replay.json",
    "results/walk-choice.json",
    "results/walk-leanchecker-paranoid.json",
    "results/walk-nanoda_bin.json",
    "results/frontier.json",
    "results/frontier-nanoda.json",
    "scripts/grid_proofs.py",
    "scripts/geometry_proofs.py",
    "scripts/walk_proofs.py",
    "scripts/walk_choice.py",
    "scripts/frontier_proofs.py",
    "scripts/replay_lean.py",
    "certificates/Walk.lean",
    "geometry/Prepared.lean",
    "search/Full.lean",
}
REQUIRE = LEAN_ROOT | {
    "results/verification.json",
    "scripts/verify_walks.py",
    "results/clean-walks.json",
    "results/grid-ranked.json",
    "certificates/CutResult.lean",
    "audit/grid_trials.jsonl.gz",
    "audit/raw_vs_display.csv",
    "audit/raw_vs_display.json",
    "results/tiny.md",
    "scripts/layers.py",
    "results/layers.jsonl.gz",
    "results/layers.json",
    "continuum.md",
    "PROOFS.md",
    "grid.md",
    "diagonal.md",
    "output/pdf/elasticity-bounds.pdf",
    "editbounds/patch_search.py",
    "README.md",
    "LEAN.md",
    "REPRODUCE.md",
    "scripts/package.py",
}
EXEC = {"scripts/bwrap-empty-run.py", "bricks/bench/final_exam.sh"}
LEAN_README = """# LocalEdit in Lean 4

This edition includes the formal library, examples, axiom inventory,
compressed input for the 1,024-edit walk and proof replay tools. For the
numerical solvers, timings, 9,216-cut residual batches, CutResult.lean
and detailed proof guide use the complete edition.

## Build from this directory

Install elan and git, then run the following commands. Lake reads the toolchain
and dependency pins from this directory. A first build downloads dependencies.

```sh
lake exe cache get
lake build LocalEdit
lake env lean scripts/Theorems.lean > inventory.tsv
```

## Where to start

* `LocalEdit/VerifiedQuery.lean` proves `LocalEdit.Port.guaranteed` for the
  discrete prepared-interface system. `Radius.lean` specifies the small tests.
* `LocalEdit/Alternative.lean` deals with singular systems after removals.
* `LocalEdit/SolidProbe.lean` and `LocalEdit/RandomProbe.lean` prove lower bounds
  for remote data access in the absence of a prepared response.
* `LocalEdit/Chains.lean` covers incremental errors and safe pruning.
* `LocalEdit/Taylor.lean` and `examples/Patch.lean` give stress bounds.
* `examples/LocalCuts.lean` and `examples/SingleCut.lean` check two tables
  independently. They prove the same unique optimum given enclosure hypotheses.
  `examples/CutMargins.lean` supplies the theorem connecting such comparisons
  with residual data for a full discrete equilibrium under `Instance.Matches`.

## From the grid to a decision

After the Lake build, use Python 3.12 from this directory. No extra Python
packages are needed. The first command reproduces the 66 generated source
digests. Run the rest in order to check all 1,024 assembled systems and
derive the design choices. Use --jobs 1 on machines with limited memory.

```sh
python3 -m scripts.walk_proofs --check-source
python3 -m scripts.grid_proofs --build-only
python3 -m scripts.walk_proofs --jobs 2
python3 -m scripts.walk_choice
python3 -m scripts.frontier_proofs
python3 -m scripts.geometry_proofs --build-only
python3 -m scripts.transfer_proofs --build-only
```

* `certificates/Affine.lean` derives the element strains from the paths.
  `certificates/Stability.lean` proves support and an energy bound.
  `certificates/Walk.lean` defines the statement for each record and the walk.
* `search/Verdict.lean` proves strict optimality at the chosen constraint
  and a change of winner as it varies. `search/Full.lean` extends the result
  to every real tip limit using extra measurements.
* `geometry/Prepared.lean` proves an alternative using the intact inverse
  diagonal on all admissible masks. `geometry/Sharp.lean` proves a supremum
  in an algebraic relaxation.

* `continuum/Transfer.lean` gives a conditional bridge to continuous work,
  bounded linear goals and smooth stress from finite bounded observations.
  The admissible stresses must balance all tests in the actual space.

## Optional extra checks

On Linux with Python 3.12 and Bubblewrap, run sequentially after building.
The first command builds the auxiliary examples and exports their proofs.
The others use checkers in the pinned Lean toolchain. Allow for
hours of computation, several GB of scratch disk and over 16 GiB of memory.
Some ZIP extractors need the executable bit restored as shown.

```sh
chmod u+x scripts/bwrap-empty-run.py
python3 -m scripts.supplement --build-only
python3 -m scripts.supplement --reuse
python3 -m scripts.compare
python3 -m scripts.integrity --scope all
python3 -m scripts.grid_proofs --reuse
python3 -m scripts.geometry_proofs --reuse
python3 -m scripts.transfer_proofs
python3 -m scripts.walk_choice --checker nanoda_bin
python3 -m scripts.walk_choice --checker leanchecker-paranoid
python3 -m scripts.frontier_proofs --nanoda
```

`scripts.compare` creates placeholder statements as a separate challenge.
They are outside the solution imports. `scripts/Theorems.lean` rejects any
transitive axiom beyond propext, Classical.choice and Quot.sound in the
public theorem inventory. The inventories include generated equation lemmas. The checker reports under `results` record the original runs.
Local replay replaces them. Use `sha256sum -c SHA256SUMS` before regeneration.

All physical applications require the stated input assumptions. General
geometry translation, numerical code and continuum discretization error
remain outside these proofs. The structured example includes the grid
and the element action directly.
"""


def inventory():
    if (ROOT / ".git").exists():
        raw = subprocess.check_output(
            ["git", "ls-files", "-co", "--exclude-standard", "-z"], cwd=ROOT
        )
        paths = {
            os.fsdecode(n)
            for n in raw.split(b"\x00")
            if n and not n.startswith(b"tmp/")
        }
    else:
        paths = {
            r.split("  ", 1)[1] for r in (ROOT / "SHA256SUMS").read_text().splitlines()
        }
    if not REQUIRE <= paths:
        raise ValueError(f"missing files {sorted(REQUIRE - paths)}")
    for p in paths:
        q = ROOT / p
        if (
            q.is_symlink()
            or q.resolve() != q
            or not q.is_relative_to(ROOT)
            or not q.is_file()
            or p.startswith((".", "tmp/"))
            and p != ".gitignore"
            or p.endswith((".partial", ".olean", ".pyc", ".so", ".zip"))
            or any(c in p for c in ("\n", "\r", "\\"))
        ):
            raise ValueError(f"unexpected path {p!r}")
    return paths


def bundle(dest, paths, lean=False):
    if lean:
        paths = (
            LEAN_ROOT
            | {"README.md"}
            | {
                p
                for p in paths
                if p.startswith(
                    ("LocalEdit/", "examples/", "certificates/", "geometry/", "search/")
                )
                and p != "certificates/CutResult.lean"
            }
        )
    name = "elasticity-lean" if lean else "elasticity-bounds"
    out = dest / (name + ".zip")
    temp = out.with_suffix(".zip.partial")
    manifest = {}

    def add(package, p, data):
        meta = zipfile.ZipInfo(f"{name}/{p}", (2026, 12, 28, 0, 0, 0))
        meta.create_system = 3
        mode = 0o755 if p in EXEC else 0o644
        meta.external_attr = (stat.S_IFREG | mode) << 16
        package.writestr(
            meta, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=6
        )

    with zipfile.ZipFile(temp, "w") as pack:
        for p in sorted(paths):
            data = (
                LEAN_README.encode()
                if lean and p == "README.md"
                else (ROOT / p).read_bytes()
            )
            manifest[p] = hashlib.sha256(data).hexdigest()
            add(pack, p, data)
        index = "".join(f"{value}  {p}\n" for p, value in manifest.items())
        add(pack, "SHA256SUMS", index.encode())
    with zipfile.ZipFile(temp) as pack:
        if len(pack.namelist()) != len(manifest) + 1:
            raise ArithmeticError("archive size mismatch")
        if pack.read(name + "/SHA256SUMS") != index.encode():
            raise ArithmeticError("manifest mismatch")
        for p, expected in manifest.items():
            if hashlib.sha256(pack.read(name + "/" + p)).hexdigest() != expected:
                raise ArithmeticError(p)
    temp.replace(out)
    with out.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    print(f"{out}   {len(manifest)} files, {out.stat().st_size} bytes   {digest}")
    return f"{digest}  {out.name}\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / ".work/packages")
    args = parser.parse_args()
    paths = inventory()
    args.out.mkdir(exist_ok=True, parents=True)
    checks = "".join(bundle(args.out, paths, lean) for lean in (False, True))
    proof = args.out / "elasticity-proofs.tar.xz"
    if proof.is_file():
        with proof.open("rb") as f:
            checks += f"{hashlib.file_digest(f, 'sha256').hexdigest()}  {proof.name}\n"
    (args.out / "elasticity-sha256.txt").write_text(checks)


if __name__ == "__main__":
    main()
