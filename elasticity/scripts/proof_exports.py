"""Bundle the checked proof inputs separately from the solver and sources.

Run in the original proof workspace after all builds. The earlier proof
snapshot is historical. A fresh extraction can supply it with --prior.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import subprocess
import tarfile
from pathlib import Path

from .compare import ROOT, fingerprint
from .inspect_exports import check, require

WORK = ROOT / ".work"
STAGE = WORK / "dist-proof" / "elasticity-proofs"


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--out", type=Path, default=WORK / "packages")
    p.add_argument(
        "--prior", type=Path, default=WORK / "before-selector-1495/proofs.ndjson"
    )
    args = p.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    STAGE.mkdir(parents=True, exist_ok=True)
    paths = set()
    proof = {}

    def put(path, src):
        paths.add(path)
        f = STAGE / path
        f.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, f)
        return f

    def dump(path, data):
        paths.add(path)
        f = STAGE / path
        f.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")

    def report(name):
        path = put(f"reports/{name}.json", ROOT / f"results/{name}.json")
        return json.loads(path.read_text())

    def register(label, source, sha, targets, role="solution"):
        file = label + ".ndjson"
        out = put(file, source)
        entry = dict(
            file=file,
            role=role,
            sha256=sha,
            bytes=out.stat().st_size,
            targets=list(targets),
        )
        check(STAGE, entry)
        proof[label] = entry

    # Preserve the historical input, which is used only as a reference.
    recovery = report("statement-recovery")
    prior = recovery["report"]["config"]["theorem_names"]
    register("prior", args.prior, recovery["exports"]["before"], prior, "historical")
    dump(
        "recovery.json",
        dict(
            challenge_module="Archive",
            solution_module="LocalEdit",
            theorem_names=prior,
            permitted_axioms=["propext", "Quot.sound", "Classical.choice"],
        ),
    )
    for label, folder, scope in (
        ("core", "check-all", "all"),
        ("grid", "check-grid", "grid"),
        ("weights", "weights", "weights"),
        ("examples", "check-examples", "examples"),
    ):
        d = report("kernel-" + scope)
        require(d["judgement"] == "accepted", label)
        inv = d["inventory"]
        register(
            label, WORK / folder / "proofs.ndjson", inv["export_sha256"], inv["axioms"]
        )
    require(proof["core"]["sha256"] == recovery["exports"]["final"], "core")
    goal = report("comparator")["exports"]
    put("comparator.json", WORK / "comparator/comparator.json")
    for label in ["challenge", "solution"]:
        register(
            label,
            WORK / f"comparator/{label}.ndjson",
            goal["files"][label]["sha256"],
            goal["targets"],
            label,
        )
    v = report("walk-choice")
    register("walk", WORK / "search/proofs.ndjson", v["export_sha256"], v["targets"])
    for exe in ("nanoda_bin", "leanchecker-paranoid"):
        rep = report("walk-" + exe)
        require(rep["status"] == 0 and rep["export_sha256"] == v["export_sha256"], exe)
    w = report("frontier")
    register(
        "frontier",
        WORK / "frontier/proofs.ndjson",
        w["export_sha256"],
        w["targets"] + v["targets"],
    )
    last = report("frontier-nanoda")
    require(
        last["status"] == 0 and last["export_sha256"] == w["export_sha256"],
        "frontier check",
    )
    transfer = report("kernel-transfer")
    require(transfer["judgement"] == "accepted", "transfer")
    inc = transfer["inventory"]
    register(
        "transfer",
        WORK / "transfer/proofs.ndjson",
        inc["export_sha256"],
        inc["targets"],
    )
    dump("exports.json", proof)
    put("inspect_exports.py", ROOT / "scripts/inspect_exports.py")
    put("bwrap-empty-run.py", ROOT / "scripts/bwrap-empty-run.py").chmod(0o755)
    put("README.md", ROOT / "PROOFS.md")
    put("lean-toolchain", ROOT / "lean-toolchain")
    put("dependencies.json", ROOT / "lake-manifest.json")
    lean = Path(
        subprocess.check_output(["lean", "--print-prefix"], text=True, cwd=ROOT).strip()
    )
    for name in ["LICENSE", "LICENSES"]:
        put("licenses/lean-" + name, lean / name)
    for f in sorted((ROOT / ".lake/packages").glob("*/LICENSE")):
        put("licenses/" + f.parent.name + "-LICENSE", f)
    lines = "".join(f"{fingerprint(STAGE / path)}  {path}\n" for path in sorted(paths))
    (STAGE / "SHA256SUMS").write_text(lines)
    paths.add("SHA256SUMS")
    out = args.out / "elasticity-proofs.tar.xz"
    tmp = out.with_suffix(".xz.partial")
    print(
        "Compressing",
        sum(i["bytes"] for i in proof.values()),
        "bytes of proof data",
        flush=True,
    )
    with tarfile.open(tmp, "w:xz", preset=3, format=tarfile.USTAR_FORMAT) as tar:
        for name in sorted(paths):
            obj = tarfile.TarInfo(STAGE.name + "/" + name)
            path = STAGE / name
            obj.size = path.stat().st_size
            obj.mode = 0o755 if name == "bwrap-empty-run.py" else 0o644
            with path.open("rb") as f:
                tar.addfile(obj, f)
    with tarfile.open(tmp, "r|xz") as tar:
        found = set()
        for m in tar:
            label = m.name.removeprefix(STAGE.name + "/")
            require(label in paths and label not in found and m.isfile(), label)
            with tar.extractfile(m) as f:
                h = hashlib.sha256()
                while block := f.read(1024 * 1024):
                    h.update(block)
            require(h.hexdigest() == fingerprint(STAGE / label), label)
            found.add(label)
        require(found == paths, "incomplete")
    tmp.replace(out)
    print(out, out.stat().st_size, fingerprint(out), flush=True)


if __name__ == "__main__":
    main()
