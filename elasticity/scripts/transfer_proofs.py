"""Verify the conditional continuous transfer lemmas after lake build LocalEdit."""

from __future__ import annotations

import argparse
import json
import os
import subprocess as sp
import time
from pathlib import Path

from .compare import AXIOMS, BUILTINS, PRIMITIVES, ROOT, fingerprint
from .inspect_exports import require

WORK = ROOT / ".work/transfer"
SRC = ROOT / "continuum/Transfer.lean"
OUT = ROOT / "results/kernel-transfer.json"
TARGETS = [
    "ElasticTransfer.Form." + t
    for t in ["nn", "cs", "gap", "work", "circle", "reading", "stress", "glue", "lift"]
]
EXPECTED = [
    f"'{n}' depends on axioms: [propext, Classical.choice, Quot.sound]" for n in TARGETS
]


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--build-only", action="store_true")
    args = p.parse_args()
    WORK.mkdir(parents=True, exist_ok=True)
    env = os.environ.copy()
    lean = Path(sp.check_output(["lean", "--print-prefix"], text=True).strip()) / "bin"
    env["LEAN_PATH"] = (
        str(WORK)
        + os.pathsep
        + sp.check_output(["lake", "env", "printenv", "LEAN_PATH"], text=True).strip()
    )
    obj = WORK / "Transfer.olean"
    log = WORK / "Transfer.log"
    tmp = WORK / "proofs.ndjson"
    t = time.monotonic()
    cmd = [
        str(lean / "lean"),
        "-j1",
        "-DautoImplicit=false",
        "-DwarningAsError=true",
        f"--root={SRC.parent}",
        "-o",
        str(obj),
        str(SRC),
    ]
    res = sp.run(cmd, cwd=ROOT, env=env, text=True, capture_output=True)
    log.write_text(res.stdout + res.stderr)
    require(res.returncode == 0 and log.read_text().splitlines() == EXPECTED, str(log))
    print("Checked", len(TARGETS), "transfer statements", flush=True)
    with tmp.open("wb") as f:
        sp.run(
            [
                str(lean / "leanexport"),
                "Transfer",
                "--",
                *BUILTINS,
                *TARGETS,
                *AXIOMS,
                *PRIMITIVES,
            ],
            cwd=ROOT,
            env=env,
            stdout=f,
            check=True,
        )
    inv = dict(
        seconds=time.monotonic() - t,
        targets=TARGETS,
        expected=EXPECTED,
        files={
            str(p.relative_to(ROOT)): fingerprint(p)
            for p in (
                SRC,
                ROOT / "LocalEdit/StressError.lean",
                Path(__file__).resolve(),
            )
        },
        export_sha256=fingerprint(tmp),
        export_bytes=tmp.stat().st_size,
        olean=fingerprint(obj),
        log=fingerprint(log),
        lean=sp.check_output([str(lean / "lean"), "--version"], text=True).strip(),
    )
    (WORK / "inventory.json").write_text(json.dumps(inv, indent=2) + "\n")
    print("Exported", inv["export_bytes"], "bytes", flush=True)
    if args.build_only:
        return
    if not Path("/run/user").is_dir() and Path("/usr/bin/bwrap").is_file():
        env.setdefault("COMPARATOR_BWRAP", str(ROOT / "scripts/bwrap-empty-run.py"))
    t = time.monotonic()
    replay = sp.run(
        ["lake", "check", "--from-export", str(tmp), "--paranoid", "--json"],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
    )
    (WORK / "report.json").write_text(replay.stdout)
    (WORK / "report.err").write_text(replay.stderr)
    require(
        replay.returncode == 0 and fingerprint(tmp) == inv["export_sha256"],
        "inspect .work/transfer/report.*",
    )
    report = json.loads(replay.stdout)
    require(report["judgement"] == "accepted", "replay")
    report.update(inventory=inv, seconds=time.monotonic() - t)
    OUT.write_text(json.dumps(report, indent=2) + "\n")
    print("Accepted by", list(report["report"]["kernel_reports"]))


if __name__ == "__main__":
    main()
