"""Axiom inventory, transitive Lean export and independent kernel replay.

The author builds the .oleans normally. Only the exported statements, bodies
and dependencies are independently rechecked by lake check --from-export.
The JSON evidence records source hashes to make the boundary explicit.
"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import subprocess as sp
from time import monotonic

from .compare import AXIOMS, BUILTINS, PRIMITIVES, ROOT, fingerprint


def run(directory, default_only=False, reuse=False, scope="core"):
    export = directory / "proofs.ndjson"
    inventory = directory / "inventory.json"
    directory.mkdir(exist_ok=True, parents=True)
    if not reuse:
        sp.run(["lake", "build", "LocalEdit"], check=True)
        output = sp.check_output(
            ["lake", "env", "lean", "scripts/Theorems.lean"], text=True
        )
        lines = (line.split("\t") for line in output.splitlines())
        axioms = {n: a for n, *a in lines}
        if not axioms or not all(
            n.startswith(("LocalEdit.", "VerifiedEdit.", "EditGoals."))
            and set(a) <= set(AXIOMS)
            for n, a in axioms.items()
        ):
            raise ValueError("unexpected constant or axioms")
        # Scopes may be exported separately. All remaining declarations,
        # including generated equation theorems, form the core library.
        def part(n):
            if n.startswith("LocalEdit.Ranking."):
                return "ranking"
            if n.startswith("LocalEdit.Taylor."):
                return "taylor"
            if n.startswith(("LocalEdit.Blocks.", "LocalEdit.Cut.")):
                return "cut"
            # Unfolding the gap test in ResidualBox also exported its equation lemma.
            if n == "LocalEdit.Binary64.test.eq_1" or n.startswith(
                ("LocalEdit.ResidualField.", "LocalEdit.ResidualBox.")
            ):
                return "residual"
            if n.startswith("LocalEdit.P1."):
                return "p1"
            # LoadTriple also causes equation lemmas for two definitions in
            # earlier namespaces to be exported. Include them separately
            # from the earlier replay of those namespaces.
            if n in ("LocalEdit.Trial.FieldData.u.eq_1", "LocalEdit.Beam.Broken.val.eq_1"):
                return "equations"
            if n.startswith(("LocalEdit.OneSided.", "LocalEdit.Joint.")):
                return "joint"
            if n.startswith("LocalEdit.Envelope."):
                return "envelope"
            if n.startswith("LocalEdit.Alternative."):
                return "compatibility"
            if n.startswith("LocalEdit.Pointwise."):
                return "points"
            if n.startswith("LocalEdit.Robust."):
                return "robust"
            if n.startswith(("LocalEdit.Column.Nominal.", "LocalEdit.Column.FiniteWidths.",
                             "LocalEdit.Solid.", "LocalEdit.Binary64.")):
                return "solid"
            if n.startswith("LocalEdit.Column."):
                return "column"
            if n.startswith(("LocalEdit.Pressure.", "LocalEdit.Observed.", "LocalEdit.Signed.", "LocalEdit.Correction.")):
                return "extra"
            return "core"

        if scope != "all":
            axioms = {n: a for n, a in axioms.items() if part(n) == scope}
        if not axioms:
            raise ValueError("no targets in requested scope")
        paths = [
            Path("LocalEdit.lean"),
            *sorted(Path("LocalEdit").glob("*.lean")),
            Path("lean-toolchain"),
            Path("lake-manifest.json"),
            Path("lakefile.toml"),
            Path("scripts/Theorems.lean"),
        ]
        info = dict(
            lean=sp.check_output(["lean", "--version"], text=True).strip(),
            scope=scope,
            count=len(axioms),
            axioms=axioms,
            files={str(p): fingerprint(p) for p in paths},
        )
        print("Declaration inventory", scope, len(axioms), flush=True)
        start = monotonic()
        with export.open("wb") as f:
            sp.run(
                [
                    "lake",
                    "env",
                    "leanexport",
                    "LocalEdit",
                    "--",
                    *BUILTINS,
                    *axioms,
                    *AXIOMS,
                    *PRIMITIVES,
                ],
                stdout=f,
                check=True,
            )
        info.update(
            export_bytes=export.stat().st_size,
            export_sha256=fingerprint(export),
            export_seconds=monotonic() - start,
        )
        inventory.write_text(json.dumps(info, indent=2) + "\n")
    info = json.loads(inventory.read_text())
    if info["export_sha256"] != fingerprint(export) or scope != info["scope"]:
        raise ValueError("mismatched proof export")
    env = os.environ.copy()
    if (
        not Path("/run/user").is_dir()
        and Path("/usr/bin/bwrap").is_file()
        and "COMPARATOR_BWRAP" not in env
    ):
        env["COMPARATOR_BWRAP"] = str(ROOT / "scripts/bwrap-empty-run.py")
    args = ["lake", "check", "--from-export", str(export), "--json"]
    if not default_only:
        args.append("--paranoid")
    print("Replaying", info["export_bytes"], "bytes via", args, flush=True)
    start = monotonic()
    result = sp.run(args, env=env, capture_output=True, text=True)
    elapsed = monotonic() - start
    (directory / "report.json").write_text(result.stdout)
    (directory / "report.err").write_text(result.stderr)
    if result.returncode:
        print(result.stderr[:800], result.stdout[:1200])
        raise SystemExit(result.returncode)
    report = json.loads(result.stdout)
    if report["judgement"] != "accepted":
        raise ValueError(report["judgement"])
    names = report["report"]["kernel_reports"]
    print(
        "Accepted",
        info["count"],
        "by",
        list(names),
        "in",
        elapsed,
        "seconds",
        flush=True,
    )
    report["inventory"] = info
    report["seconds"] = elapsed
    report["extra_empty_run_mount"] = env.get("COMPARATOR_BWRAP", "").endswith(
        "bwrap-empty-run.py"
    )
    suffix = "-default" if default_only else ""
    dest = ROOT / "results" / f"kernel-{scope}{suffix}.json"
    dest.write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    os.chdir(ROOT)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reuse", action="store_true")
    parser.add_argument("--scope", choices=("core", "robust", "column", "extra", "solid", "compatibility", "points", "envelope", "joint", "equations", "p1", "residual", "cut", "taylor", "ranking", "all"), default="core")
    parser.add_argument("--default-only", action="store_true")
    args = parser.parse_args()
    run(
        ROOT / ".work" / f"check-{args.scope}",
        args.default_only,
        args.reuse,
        args.scope,
    )
