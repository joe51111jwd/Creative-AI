"""Check the diagonal method, exact norm and masks with concrete witnesses.

Run after scripts.grid_proofs --walk-only. With --build-only, compile,
audit and export. With --reuse, replay the previous export. The default
performs both operations in a single invocation.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess as sp
import time
from pathlib import Path

from .compare import AXIOMS, BUILTINS, PRIMITIVES, ROOT, fingerprint

GRID = ROOT / "geometry"
WORK = ROOT / ".work/weights"
LIB = ROOT / ".work/check-grid"
MODULES = (
    "Lower",
    "Forces",
    "Diagonal",
    "Sharp",
    "Repair",
    "Weights",
    "Prepared",
    "AllWeights",
)
ESSENTIAL = (
    "BeamCert.Response.exact_norm",
    "BeamCert.Response.actual_load",
    "BeamCert.Response.attained",
    "BeamCert.Response.cubic",
    "BeamCert.Response.sharp",
    "BeamCert.Grid.from_diagonal",
    "BeamCert.Rect.stability_lower_bound",
    "BeamCert.Walk.Prepared.every_mask",
    "BeamCert.Walk.Prepared.upward",
)


def require(ok, why):
    if not ok:
        raise ArithmeticError(why)


def build():
    WORK.mkdir(parents=True, exist_ok=True)
    env = os.environ.copy()
    lean = sp.check_output(["lake", "env", "which", "lean"], text=True).strip()
    exporter = sp.check_output(
        ["lake", "env", "which", "leanexport"], text=True
    ).strip()
    env["LEAN_PATH"] = (
        str(WORK)
        + os.pathsep
        + str(LIB)
        + os.pathsep
        + sp.check_output(["lake", "env", "printenv", "LEAN_PATH"], text=True).strip()
    )

    lib = json.loads((LIB / "walk-libs.json").read_text())
    for f, h in lib["files"].items():
        require(fingerprint(ROOT / f) == h, f)
    meta = dict(files={}, dependencies=lib["files"], logs={}, seconds={})
    for name in MODULES:
        f = GRID / (name + ".lean")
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
    names = {
        n: xs
        for n, *xs in (
            line.split("\t")
            for line in (WORK / "AllWeights.log").read_text().splitlines()
        )
    }
    require(set(ESSENTIAL) <= names.keys(), "missing theorem")
    for n, xs in names.items():
        require(
            n.startswith("BeamCert.") and set(xs) <= set(AXIOMS),
            "unexpected " + n,
        )
    export = WORK / "proofs.ndjson"
    print("Exporting", len(names), "diagonal method theorem constants", flush=True)
    with export.open("wb") as out:
        sp.run(
            [exporter, "AllWeights", "--", *BUILTINS, *names, *AXIOMS, *PRIMITIVES],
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


def main():
    p = argparse.ArgumentParser(description=__doc__)
    m = p.add_mutually_exclusive_group()
    m.add_argument("--build-only", action="store_true")
    m.add_argument("--reuse", action="store_true")
    args = p.parse_args()
    if not args.reuse:
        build()
    if args.build_only:
        return
    meta = json.loads((WORK / "inventory.json").read_text())
    export = WORK / "proofs.ndjson"
    require(fingerprint(export) == meta["export_sha256"], "proof digest")
    for f, h in (meta["files"] | meta["dependencies"]).items():
        require(fingerprint(ROOT / f) == h, f)
    env = os.environ.copy()
    if not Path("/run/user").is_dir() and Path("/usr/bin/bwrap").is_file():
        env.setdefault("COMPARATOR_BWRAP", str(ROOT / "scripts/bwrap-empty-run.py"))
    cmd = ["lake", "check", "--from-export", str(export), "--json"]
    cmd.append("--paranoid")
    print("Replaying", meta["count"], "targets", flush=True)
    t = time.monotonic()
    run = sp.run(cmd, env=env, cwd=ROOT, capture_output=True, text=True)
    duration = time.monotonic() - t
    (WORK / "report.json").write_text(run.stdout)
    (WORK / "report.err").write_text(run.stderr)
    require(run.returncode == 0, "see .work/weights/report.*")
    report = json.loads(run.stdout)
    require(report["judgement"] == "accepted", "judgement")
    report.update(inventory=meta, seconds=duration)
    name = "kernel-weights"
    (ROOT / f"results/{name}.json").write_text(json.dumps(report, indent=2) + "\n")
    print("Accepted by", list(report["report"]["kernel_reports"]))


if __name__ == "__main__":
    main()
