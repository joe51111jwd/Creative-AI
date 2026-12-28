"""Compare separately stated goals against the proof exports, then replay.

The temporary challenge contains standard placeholder theorem bodies. Those
bodies are never imported by the solution. Comparator checks the actual theorem
bodies in the solution and constrains dependencies to the standard axioms.
"""
from __future__ import annotations

import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess
import time

TARGETS = [
    "Condensation", "Update", "Patch", "Packed", "StressTail", "StressEnergy",
    "Screening", "Impossibility", "Brick",
]
AXIOMS = ["propext", "Quot.sound", "Classical.choice"]
# See the pinned toolchain's src/lean/lake/Lake/CLI/Check.lean, primitiveTargets.
PRIMITIVES = """Nat.add Nat.sub Nat.mul Nat.pow Nat.gcd Nat.div Nat.mod Nat.beq
Nat.ble Nat.land Nat.lor Nat.xor Nat.shiftLeft Nat.shiftRight String.ofList
Char.ofNat List eagerReduce Nat String String.mk Char optParam autoParam
semiOutParam outParam""".split()
BUILTINS = ["Quot", "Quot.mk", "Quot.lift", "Quot.ind"]
ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / ".work" / "comparator"


def fingerprint(path):
    with path.open("rb") as f:
        import hashlib
        return hashlib.file_digest(f, "sha256").hexdigest()


def setup():
    os.chdir(ROOT)
    OUTPUT.mkdir(exist_ok=True, parents=True)
    names = ["VerifiedEdit."+name[0].lower()+name[1:] for name in TARGETS]
    config = dict(challenge_module="Challenge", solution_module="LocalEdit.Main",
                  theorem_names=names, definition_names=[], permitted_axioms=AXIOMS)
    (OUTPUT/"comparator.json").write_text(json.dumps(config, indent=2)+"\n")
    return config


def export(config):
    subprocess.run(["lake", "build", "LocalEdit.Main"], check=True)
    env = os.environ.copy()
    env["LEAN_PATH"] = subprocess.check_output(["lake","env","printenv","LEAN_PATH"],
                                               text=True).strip()
    prefix = Path(subprocess.check_output(["lean", "--print-prefix"], text=True).strip())
    names = config["theorem_names"]
    # This placeholder is solely a reference for statement matching. The
    # challenge's directory is never added to the solution's search path.
    challenge = ["import LocalEdit.Goals"] + [
        f"theorem {target} : EditGoals.{name} := by sorry"
        for target, name in zip(names, TARGETS, strict=True)]
    (OUTPUT/"Challenge.lean").write_text("\n".join(challenge)+"\n")
    subprocess.run([str(prefix/"bin/lean"), "-o", "Challenge.olean", "Challenge.lean"],
                   cwd=OUTPUT, env=env, check=True)
    metadata = dict(lean=subprocess.check_output(["lean", "--version"], text=True).strip(),
                    axioms=AXIOMS, targets=names, files={})
    decls = [*BUILTINS, *names, *AXIOMS, *PRIMITIVES]
    for role, name in [("solution", "LocalEdit.Main"), ("challenge", "Challenge")]:
        dest = OUTPUT/(role+".ndjson")
        start = time.monotonic()
        local = env.copy()
        if role == "challenge":
            local["LEAN_PATH"] = str(OUTPUT) + os.pathsep + env["LEAN_PATH"]
        with dest.open("wb") as f:
            subprocess.run([str(prefix/"bin/leanexport"), name, "--", *decls],
                           env=local, stdout=f, check=True)
        metadata["files"][role] = dict(bytes=dest.stat().st_size, sha256=fingerprint(dest),
                                       seconds=time.monotonic()-start)
        print(role, metadata["files"][role], flush=True)
    for path in [ROOT/"LocalEdit/Goals.lean", ROOT/"LocalEdit/Main.lean", OUTPUT/"Challenge.lean"]:
        metadata["files"][path.name] = {"sha256": sha256(path.read_bytes()).hexdigest()}
    (OUTPUT/"exports.json").write_text(json.dumps(metadata, indent=2)+"\n")


def compare(paranoid=True):
    args = ["lake", "comparator", "--config", str(OUTPUT/"comparator.json"), "--json",
            "--solution-from-export", str(OUTPUT/"solution.ndjson"),
            "--challenge-from-export", str(OUTPUT/"challenge.ndjson")]
    if paranoid:
        args.append("--paranoid")
    env = os.environ.copy()
    if (not Path("/run/user").is_dir() and Path("/usr/bin/bwrap").is_file()
            and "COMPARATOR_BWRAP" not in env):
        env["COMPARATOR_BWRAP"] = str(ROOT/"scripts/bwrap-empty-run.py")
    start = time.monotonic()
    run = subprocess.run(args, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    (OUTPUT/"report.json").write_text(run.stdout)
    (OUTPUT/"report.err").write_text(run.stderr)
    print("Comparator returned", run.returncode, "in", round(time.monotonic()-start, 1), "s")
    if run.returncode:
        print(run.stderr[:1500], run.stdout[:2000])
        raise SystemExit(run.returncode)
    result = json.loads(run.stdout)
    if result["judgement"] != "accepted":
        raise RuntimeError("export rejected")
    print("Kernels", list(result["report"]["kernel_reports"]))
    print("Sandboxed", result.get("sandboxed"))
    result["extra_empty_run_mount"] = env.get("COMPARATOR_BWRAP", "").endswith("bwrap-empty-run.py")
    result["exports"] = json.loads((OUTPUT/"exports.json").read_text())
    (ROOT/"results/comparator.json").write_text(json.dumps(result, indent=2)+"\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--export-only", action="store_true")
    parser.add_argument("--reuse-exports", action="store_true")
    parser.add_argument("--default-kernel-only", action="store_true")
    args = parser.parse_args()
    conf = setup()
    if not args.reuse_exports:
        export(conf)
    if not args.export_only:
        compare(not args.default_kernel_only)

