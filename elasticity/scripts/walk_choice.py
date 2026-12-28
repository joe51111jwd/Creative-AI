"""Prove the retrospective constrained choice and the sharp tip-limit switch.

Run after scripts.grid_proofs --walk-only and scripts.walk_proofs.
An optional external check replays the exported proofs, including all
1,024 assembled systems. The final Lean propositions do not assume the
Python performance data or any claim from the optimizer.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess as sp
import time
from pathlib import Path

from .compare import AXIOMS, BUILTINS, PRIMITIVES, ROOT, fingerprint
from .walk_proofs import AXIOMS as ALLOWED
from .walk_proofs import DEST, GRID, INP, WORK, require

HERE = ROOT / ".work/search"
OUT = ROOT / "results/walk-choice.json"
SRC = ROOT / "search/Verdict.lean"
NAMESPACE = "BeamCert.Walk.Run."
TARGETS = [
    NAMESPACE + t
    for t in ("verified_minimum", "positions", "limit_change", "decisions")
]
EXPECTED = [
    f"'{NAMESPACE}{n}' depends on axioms: {ALLOWED}"
    for n in ("decisions", "positions", "limit_change", "verified_minimum")
]


def build():
    HERE.mkdir(parents=True, exist_ok=True)
    env = os.environ.copy()
    env["LEAN_PATH"] = os.pathsep.join(
        [
            str(GRID),
            str(WORK),
            sp.check_output(
                ["lake", "env", "printenv", "LEAN_PATH"], text=True
            ).strip(),
        ]
    )
    walk = json.loads(DEST.read_text())
    libs = json.loads((GRID / "walk-libs.json").read_text())
    require(
        walk["lean"] == libs["lean"] and walk["sources"] == libs["files"],
        "dependencies",
    )
    require(walk["input_sha256"] == fingerprint(INP), "data")
    for path, digest in libs["files"].items():
        require(fingerprint(ROOT / path) == digest, path)
    for item in walk["files"]:
        base = WORK / item["module"]
        require(fingerprint(base.with_suffix(".lean")) == item["sha256"], str(base))
        require(fingerprint(base.with_suffix(".olean")) == item["olean"], str(base))
    lean = Path(sp.check_output(["lean", "--print-prefix"], text=True).strip()) / "bin"
    obj = HERE / "Verdict.olean"
    t = time.monotonic()
    result = sp.run(
        [
            str(lean / "lean"),
            "-j1",
            "-s65536",
            "-DautoImplicit=false",
            "-DwarningAsError=true",
            f"--root={SRC.parent}",
            "-o",
            str(obj),
            str(SRC),
        ],
        env=env,
        cwd=ROOT,
        text=True,
        capture_output=True,
    )
    elapsed = time.monotonic() - t
    log = HERE / "Verdict.log"
    log.write_text(result.stdout + result.stderr)
    require(
        result.returncode == 0 and log.read_text().splitlines() == EXPECTED,
        "inspect " + str(log),
    )
    for line in EXPECTED:
        print(line, flush=True)
    export = HERE / "proofs.ndjson"
    env["LEAN_PATH"] = str(HERE) + os.pathsep + env["LEAN_PATH"]
    with export.open("wb") as out:
        sp.run(
            [
                str(lean / "leanexport"),
                "Verdict",
                "--",
                *BUILTINS,
                *TARGETS,
                *AXIOMS,
                *PRIMITIVES,
            ],
            env=env,
            cwd=ROOT,
            check=True,
            stdout=out,
        )
    files = [Path(__file__).resolve(), SRC, DEST, INP]
    report = dict(
        targets=TARGETS,
        expected=EXPECTED,
        files={str(p.relative_to(ROOT)): fingerprint(p) for p in files},
        seconds=elapsed,
        lean=libs["lean"],
        olean=fingerprint(obj),
        log=fingerprint(log),
        export_bytes=export.stat().st_size,
        export_sha256=fingerprint(export),
    )
    OUT.write_text(json.dumps(report, indent=2) + "\n")
    print(
        "Walk proof export", report["export_bytes"], report["export_sha256"], flush=True
    )


def independent(exe, export):
    """Invoke a checker with the installed toolchain's usual integer primitives."""
    HERE.mkdir(parents=True, exist_ok=True)
    exe_dir = (
        Path(sp.check_output(["lean", "--print-prefix"], text=True).strip()) / "bin"
    )
    boolean = exe == "nanoda_bin"
    config = dict(
        use_stdin=False,
        export_file_path=str(export.resolve()),
        permitted_axioms=AXIOMS,
        unpermitted_axiom_hard_error=True,
        num_threads=1,
        nat_extension=True,
        string_extension=True,
    )
    cmd = [str(exe_dir / exe)]
    if boolean:
        cfg = HERE / "nanoda.json"
        cfg.write_text(json.dumps(config))
        cmd.append(str(cfg))
    else:
        cmd.extend(["--from-export", str(export.resolve())])
    pre = fingerprint(export)
    t = time.monotonic()
    run = sp.run(cmd, cwd=ROOT, capture_output=True, text=True)
    secs = time.monotonic() - t
    print(exe, run.returncode, secs, flush=True)
    log = HERE / (exe + ".log")
    log.write_text(run.stdout + run.stderr)
    require(run.returncode == 0, "inspect " + str(log))
    if not boolean:
        require("kernel accepts" in run.stdout, "checker output")
    require(pre == fingerprint(export), "proof changed during replay")
    item = dict(
        checker=exe,
        tool_sha256=fingerprint(exe_dir / exe),
        status=run.returncode,
        settings={k: v for k, v in config.items() if k != "export_file_path"}
        if boolean
        else {},
        stdout=run.stdout,
        stderr=run.stderr,
        seconds=secs,
        export_sha256=pre,
        export_bytes=export.stat().st_size,
    )
    return item


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checker", choices=["nanoda_bin", "leanchecker-paranoid"])
    args = parser.parse_args()
    if not args.checker:
        build()
        return
    choice = json.loads(OUT.read_text())
    for path, h in choice["files"].items():
        require(fingerprint(ROOT / path) == h, "input changed " + path)
    export = HERE / "proofs.ndjson"
    require(fingerprint(export) == choice["export_sha256"], "different proof")
    record = independent(args.checker, export)
    require(record["export_sha256"] == choice["export_sha256"], "stale proof")
    (ROOT / "results" / ("walk-" + args.checker + ".json")).write_text(
        json.dumps(record, indent=2) + "\n"
    )


if __name__ == "__main__":
    main()
