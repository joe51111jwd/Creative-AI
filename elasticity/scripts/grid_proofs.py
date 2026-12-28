"""Build the structured-grid proofs, then replay in the six checkers.

Run with --build-only for the ordinary build, inventory and export. The
--reuse option uses an existing export. For the 9216-row application use
--ranked after scripts.patch_margins. The walk uses scripts.walk_proofs.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess as sp
import time
from pathlib import Path

from .compare import AXIOMS, BUILTINS, PRIMITIVES, ROOT, fingerprint

WORK = ROOT / ".work/check-grid"
GRID = ROOT / "certificates"
MODULES = (
    "CutMargins",
    "CubeNorm",
    "Bending",
    "Rows",
    "BeamGrid",
    "Stability",
    "GridIndex",
    "LocalInt",
    "GridAssembly",
    "GridEvidence",
    "Walk",
    "Rule",
    "Switch",
    "Affine",
    "BeamRecords",
    "LargeBeam",
    "AllGrid",
)
WALK_MODULES = (
    "CubeNorm",
    "Rows",
    "BeamGrid",
    "Stability",
    "GridIndex",
    "LocalInt",
    "GridAssembly",
    "GridEvidence",
    "Walk",
    "Rule",
    "Switch",
)
ESSENTIAL = (
    "BeamCert.Walk.Choice.transitions",
    "BeamCert.Walk.Choice.solve",
    "BeamCert.Affine.matrix_eq",
    "BeamCert.Affine.reproduce",
    "BeamCert.Affine.volume_eq",
    "BeamCert.Grid.stable",
    "BeamCert.Grid.only_solution",
    "BeamCert.Grid.certified",
    "BeamCert.Bending.exponent_lower_bound",
    "BeamCert.Large.from_summaries",
    "BeamCert.Grid.assembled_action",
    "BeamCert.Grid.assembled_peak",
    "BeamCert.Walk.complete",
    "BeamCert.Grid.valid",
    "BeamCert.IntCell.force_sound",
    "BeamCert.IntCell.moment_sound",
)


def require(ok, why):
    if not ok:
        raise ArithmeticError(why)


def build(walk_only=False):
    WORK.mkdir(parents=True, exist_ok=True)
    env = os.environ.copy()
    lean = sp.check_output(["lake", "env", "which", "lean"], text=True).strip()
    exporter = sp.check_output(
        ["lake", "env", "which", "leanexport"], text=True
    ).strip()
    env["LEAN_PATH"] = (
        str(WORK)
        + os.pathsep
        + sp.check_output(["lake", "env", "printenv", "LEAN_PATH"], text=True).strip()
    )
    meta = dict(files={}, logs={}, seconds={})
    for name in WALK_MODULES if walk_only else MODULES:
        src = ROOT / "examples" if name == "CutMargins" else GRID
        if name in ("Rule", "Switch"):
            src = ROOT / "search"
        f = src / (name + ".lean")
        meta["files"][str(f.relative_to(ROOT))] = fingerprint(f)
        dest = WORK / (name + ".olean")
        log = WORK / (name + ".log")
        t = time.monotonic()
        with log.open("w") as stream:
            result = sp.run(
                [
                    lean,
                    "-j1",
                    "-s65536",
                    "-DautoImplicit=false",
                    "-DwarningAsError=true",
                    f"--root={f.parent}",
                    "-o",
                    str(dest),
                    str(f),
                ],
                cwd=ROOT,
                env=env,
                stdout=stream,
                stderr=sp.STDOUT,
            )
        meta["seconds"][name] = time.monotonic() - t
        meta["logs"][name] = fingerprint(log)
        require(result.returncode == 0, "inspect " + str(log))
        print("Checked", name, f"{meta['seconds'][name]:.1f}s", flush=True)
    subset = {
        "files": {
            p: h for p, h in meta["files"].items() if Path(p).stem in WALK_MODULES
        },
        "lean": sp.check_output([lean, "--version"], text=True).strip(),
    }
    require({Path(p).stem for p in subset["files"]} == set(WALK_MODULES), "walk files")
    (WORK / "walk-libs.json").write_text(json.dumps(subset, indent=2) + "\n")
    if walk_only:
        return
    names = {
        n: xs
        for n, *xs in (
            line.split("\t") for line in (WORK / "AllGrid.log").read_text().splitlines()
        )
    }
    require(set(ESSENTIAL) <= names.keys(), "missing theorem")
    for n, xs in names.items():
        require(
            n.startswith("BeamCert.") and set(xs) <= set(AXIOMS),
            "unexpected " + n,
        )
    export = WORK / "proofs.ndjson"
    print("Exporting", len(names), "structured-grid theorem constants", flush=True)
    with export.open("wb") as out:
        sp.run(
            [exporter, "AllGrid", "--", *BUILTINS, *names, *AXIOMS, *PRIMITIVES],
            cwd=ROOT,
            env=env,
            stdout=out,
            check=True,
        )
    meta.update(
        count=len(names),
        axioms=names,
        export_bytes=export.stat().st_size,
        export_sha256=fingerprint(export),
        lean=sp.check_output([lean, "--version"], text=True).strip(),
    )
    (WORK / "inventory.json").write_text(json.dumps(meta, indent=2) + "\n")
    print("Exported", meta["export_bytes"], "bytes", flush=True)


def ranked():
    src = GRID / "CutResult.lean"
    wd = ROOT / ".work/patch-replay"
    env = os.environ.copy()
    env["LEAN_PATH"] = os.pathsep.join(
        [
            str(WORK),
            str(wd),
            sp.check_output(
                ["lake", "env", "printenv", "LEAN_PATH"], text=True
            ).strip(),
        ]
    )
    lean = sp.check_output(["lake", "env", "which", "lean"], text=True).strip()
    t = time.monotonic()
    run = sp.run(
        [
            lean,
            "-j1",
            "-s65536",
            "-DautoImplicit=false",
            "-DwarningAsError=true",
            f"--root={GRID}",
            "-o",
            str(WORK / "CutResult.olean"),
            str(src),
        ],
        capture_output=True,
        env=env,
        text=True,
        cwd=ROOT,
    )
    seconds = time.monotonic() - t
    log = WORK / "CutResult.log"
    log.write_text(run.stdout + run.stderr)
    expected = [
        "'BeamCert.Large.constants_correct' does not depend on any axioms",
        "'BeamCert.Large.ranked' depends on axioms: [propext, Classical.choice, Quot.sound]",
    ]
    require(
        run.returncode == 0 and log.read_text().splitlines() == expected,
        "inspect " + str(log),
    )
    for s in expected:
        print(s)
    inputs = [
        src,
        ROOT / "results/kernel-grid.json",
        ROOT / "results/patch-margins.json",
        Path(__file__),
    ]
    proof = dict(
        checked=expected,
        seconds=seconds,
        files={str(f.relative_to(ROOT)): fingerprint(f) for f in inputs},
        log=fingerprint(log),
    )
    (ROOT / "results/grid-ranked.json").write_text(json.dumps(proof, indent=2) + "\n")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    m = p.add_mutually_exclusive_group()
    m.add_argument("--build-only", action="store_true")
    m.add_argument(
        "--walk-only",
        action="store_true",
        help="just build dependencies of the walking example",
    )
    m.add_argument("--ranked", action="store_true")
    m.add_argument("--reuse", action="store_true")
    p.add_argument("--default-only", action="store_true")
    args = p.parse_args()
    if args.ranked:
        ranked()
        return
    if not args.reuse:
        build(args.walk_only)
    if args.build_only or args.walk_only:
        return
    meta = json.loads((WORK / "inventory.json").read_text())
    export = WORK / "proofs.ndjson"
    require(fingerprint(export) == meta["export_sha256"], "proof digest")
    for f, h in meta["files"].items():
        require(fingerprint(ROOT / f) == h, f)
    env = os.environ.copy()
    if not Path("/run/user").is_dir() and Path("/usr/bin/bwrap").is_file():
        env.setdefault("COMPARATOR_BWRAP", str(ROOT / "scripts/bwrap-empty-run.py"))
    cmd = ["lake", "check", "--from-export", str(export), "--json"]
    if not args.default_only:
        cmd.append("--paranoid")
    print("Replaying", meta["count"], "targets", flush=True)
    t = time.monotonic()
    run = sp.run(cmd, env=env, cwd=ROOT, capture_output=True, text=True)
    duration = time.monotonic() - t
    (WORK / "report.json").write_text(run.stdout)
    (WORK / "report.err").write_text(run.stderr)
    require(run.returncode == 0, "see .work/check-grid/report.*")
    report = json.loads(run.stdout)
    require(report["judgement"] == "accepted", "judgement")
    report.update(inventory=meta, seconds=duration)
    name = "kernel-grid-default" if args.default_only else "kernel-grid"
    (ROOT / f"results/{name}.json").write_text(json.dumps(report, indent=2) + "\n")
    print("Accepted by", list(report["report"]["kernel_reports"]))


if __name__ == "__main__":
    main()
