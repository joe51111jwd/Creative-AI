"""Audit proof export hashes, inspect public theorem names and optionally replay.

Use in the extracted elasticity-proofs directory, with Python 3.12.
This lightweight name reader is a diagnostic. Only the kernel checks proofs.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import tempfile
from pathlib import Path

AXIOMS = {"propext", "Classical.choice", "Quot.sound"}


def require(test, label):
    if not test:
        raise ValueError(label)


def signature(path: Path):
    """Read declaration and name records in the pinned NDJSON format."""
    names = {0: ""}
    axioms = set()
    theorems = set()
    with path.open("rb") as f:
        meta = json.loads(next(f))["meta"]
        require(meta["format"]["version"] == "3.1.0", "export format")
        for line in f:
            if line.startswith(b'{"in":'):
                record = json.loads(line)
                if "str" in record:
                    x = record["str"]
                    label = x["str"]
                else:
                    x = record["num"]
                    label = str(x["i"])
                names[record["in"]] = (
                    names[x["pre"]] + "." if x["pre"] else ""
                ) + label
            elif line.startswith(b'{"axiom":'):
                axioms.add(names[json.loads(line)["axiom"]["name"]])
            elif line.startswith(b'{"thm":'):
                theorems.add(names[json.loads(line)["thm"]["name"]])
    return axioms, theorems


def check(directory, entry):
    path = directory / entry["file"]
    with path.open("rb") as f:
        require(
            hashlib.file_digest(f, "sha256").hexdigest() == entry["sha256"], str(path)
        )
    axes, names = signature(path)
    wanted = set(entry["targets"])
    require(wanted <= names, (path.name, "missing", sorted(wanted - names)[:20]))
    require(
        axes == (AXIOMS | ({"sorryAx"} if entry["role"] == "challenge" else set())),
        (path.name, axes),
    )
    print(
        f"{path.name}: {len(wanted)} named theorems, {len(axes)} axiom declarations, {entry['role']}",
        flush=True,
    )
    return path


def replay(directory, path, exe):
    prefix = (
        Path(
            subprocess.check_output(
                ["lean", "--print-prefix"], cwd=directory, text=True
            ).strip()
        )
        / "bin"
    )
    if exe == "nanoda_bin":
        with tempfile.TemporaryDirectory() as tmp:
            cfg = Path(tmp) / "nanoda.json"
            cfg.write_text(
                json.dumps(
                    dict(
                        use_stdin=False,
                        export_file_path=str(path),
                        permitted_axioms=sorted(AXIOMS),
                        unpermitted_axiom_hard_error=True,
                        num_threads=1,
                        nat_extension=True,
                        string_extension=True,
                    )
                )
            )
            subprocess.run([str(prefix / exe), str(cfg)], cwd=directory, check=True)
    else:
        subprocess.run(
            [str(prefix / exe), "--from-export", str(path)], cwd=directory, check=True
        )
    print("Completed", exe, path.name, flush=True)


def compare(directory, key):
    historical = key == "prior"
    config = "recovery.json" if historical else "comparator.json"
    challenge = "prior" if historical else "challenge"
    solution = "core" if historical else "solution"
    env = os.environ.copy()
    if not Path("/run/user").is_dir() and Path("/usr/bin/bwrap").is_file():
        env.setdefault("COMPARATOR_BWRAP", str(directory / "bwrap-empty-run.py"))
    run = subprocess.run(
        [
            "lake",
            "comparator",
            "--config",
            str(directory / config),
            "--challenge-from-export",
            str(directory / (challenge + ".ndjson")),
            "--solution-from-export",
            str(directory / (solution + ".ndjson")),
            "--json",
        ],
        cwd=directory,
        check=True,
        env=env,
        capture_output=True,
        text=True,
    )
    out = json.loads(run.stdout)
    require(
        out["judgement"] == "accepted"
        and out["report"]["compare_statements"]["judgement"] == "success",
        "statements",
    )
    print("Statement comparison accepted", key)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("name", nargs="?")
    p.add_argument("--directory", type=Path, default=Path.cwd())
    g = p.add_mutually_exclusive_group()
    g.add_argument("--kernel", choices=("nanoda_bin", "leanchecker-paranoid"))
    g.add_argument("--compare", choices=("goals", "prior"))
    args = p.parse_args()
    directory = args.directory.resolve()
    files = json.loads((directory / "exports.json").read_text())
    if args.name is not None and args.name not in files:
        p.error("choose from " + ", ".join(files))
    if args.compare and args.name:
        p.error("--compare takes no positional argument")
    if args.kernel and (not args.name or files[args.name]["role"] == "challenge"):
        p.error("choose one non-placeholder file to replay")
    selected = [args.name] if args.name else list(files)
    if args.compare:
        selected = (
            ["prior", "core"] if args.compare == "prior" else ["challenge", "solution"]
        )
    for k in selected:
        path = check(directory, files[k])
        if args.kernel:
            replay(directory, path, args.kernel)
    if args.compare:
        compare(directory, args.compare)


if __name__ == "__main__":
    main()
