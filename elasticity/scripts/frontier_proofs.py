"""Close the tighter tip-limit range using the full verified walk.

Call after scripts.walk_choice. The optional second invocation --nanoda
rechecks a fresh export including the 1,024 equilibrium certificates.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess as sp
import time
from pathlib import Path

from . import walk_choice
from .compare import AXIOMS, BUILTINS, PRIMITIVES, ROOT, fingerprint
from .walk_proofs import AXIOMS as ALLOWED
from .walk_proofs import GRID, WORK, require

HERE = ROOT / ".work/frontier"
OUT = ROOT / "results/frontier.json"
REPLAY = ROOT / "results/frontier-nanoda.json"
NAMES = ("Frontier", "Full")
TARGETS = [
    walk_choice.NAMESPACE + n
    for n in ("exhaustion", "actual_positions", "three_winners")
]
EXPECTED = [f"'{n}' depends on axioms: {ALLOWED}" for n in TARGETS]


def build():
    HERE.mkdir(parents=True, exist_ok=True)
    lean = Path(sp.check_output(["lean", "--print-prefix"], text=True).strip()) / "bin"
    prior = json.loads(walk_choice.OUT.read_text())
    for path, h in prior["files"].items():
        require(fingerprint(ROOT / path) == h, path)
    require(
        fingerprint(walk_choice.HERE / "Verdict.olean") == prior["olean"], "Verdict"
    )
    walk = json.loads(walk_choice.DEST.read_text())
    for path, h in walk["sources"].items():
        require(fingerprint(ROOT / path) == h, path)
    for item in walk["files"]:
        base = WORK / item["module"]
        require(fingerprint(base.with_suffix(".olean")) == item["olean"], str(base))
    env = os.environ.copy()
    env["LEAN_PATH"] = os.pathsep.join(
        [
            str(HERE),
            str(walk_choice.HERE),
            str(GRID),
            str(WORK),
            sp.check_output(
                ["lake", "env", "printenv", "LEAN_PATH"], text=True
            ).strip(),
        ]
    )
    files = [Path(__file__).resolve(), walk_choice.OUT]
    result = dict(
        lean=prior["lean"],
        targets=TARGETS,
        expected=EXPECTED,
        logs={},
        oleans={},
        seconds={},
    )
    for name in NAMES:
        src = ROOT / "search" / (name + ".lean")
        files.append(src)
        log = HERE / (name + ".log")
        obj = HERE / (name + ".olean")
        t = time.monotonic()
        run = sp.run(
            [
                str(lean / "lean"),
                "-j1",
                "-s65536",
                "-DautoImplicit=false",
                "-DwarningAsError=true",
                f"--root={src.parent}",
                "-o",
                str(obj),
                str(src),
            ],
            env=env,
            cwd=ROOT,
            text=True,
            capture_output=True,
        )
        result["seconds"][name] = time.monotonic() - t
        log.write_text(run.stdout + run.stderr)
        require(
            run.returncode == 0
            and log.read_text().splitlines() == (EXPECTED if name == "Full" else []),
            str(log),
        )
        result["logs"][name] = fingerprint(log)
        result["oleans"][name] = fingerprint(obj)
        print("Checked", name, flush=True)
    export = HERE / "proofs.ndjson"
    with export.open("wb") as out:
        sp.run(
            [
                str(lean / "leanexport"),
                "Full",
                "--",
                *BUILTINS,
                *TARGETS,
                *walk_choice.TARGETS,
                *AXIOMS,
                *PRIMITIVES,
            ],
            env=env,
            cwd=ROOT,
            check=True,
            stdout=out,
        )
    result.update(
        files={str(p.relative_to(ROOT)): fingerprint(p) for p in files},
        export_bytes=export.stat().st_size,
        export_sha256=fingerprint(export),
    )
    OUT.write_text(json.dumps(result, indent=2) + "\n")
    print("Proof export", result["export_bytes"], result["export_sha256"], flush=True)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "--nanoda",
        action="store_true",
        help="run an external checker on the resulting export",
    )
    args = p.parse_args()
    if not args.nanoda:
        build()
        return
    meta = json.loads(OUT.read_text())
    for path, h in meta["files"].items():
        require(fingerprint(ROOT / path) == h, path)
    proof = HERE / "proofs.ndjson"
    require(fingerprint(proof) == meta["export_sha256"], "proof digest")
    # Use an isolated config and log for this separate export.
    walk_choice.HERE = HERE
    record = walk_choice.independent("nanoda_bin", proof)
    require(record["export_sha256"] == meta["export_sha256"], "proof digest")
    REPLAY.write_text(json.dumps(record, indent=2) + "\n")


if __name__ == "__main__":
    main()
