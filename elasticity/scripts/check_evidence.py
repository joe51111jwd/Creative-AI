"""Cross-check the manifests, the independently regenerated data and the Lean sources.

This script checks archive consistency. Rebuilding or kernel replay are distinct
operations (see REPRODUCE.md). --scratch additionally compares the local
exports, generated Lean files and proof-check logs with the recorded digests.
It needs the large intermediate files from the original or a matching rerun.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AXIOMS = {"Classical.choice", "Quot.sound", "propext"}
KERNELS = {
    "Lean default",
    "Lean paranoid",
    "lean4lean",
    "nanoda",
    "con-ron",
    "con-leche",
}
GROUPS = {
    "green": 2048,
    "quick": 2048,
    "ledger": 2048,
    "mapped": 1024,
    "portcap": 1024,
    "fast": 2048,
    "interaction": 2048,
    "quartic": 1024,
}


def require(test, message):
    if not test:
        raise ValueError(message)


def digest(path):
    with (ROOT / path).open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def data(name, base="results"):
    return json.loads((ROOT / base / f"{name}.json").read_text())


def kernels(report, expected):
    require(report["judgement"] == "accepted", "comparator rejected a proof export")
    actual = report["report"]["kernel_reports"]
    require(set(actual) == expected, f"unexpected checkers {list(actual)}")
    for k, v in actual.items():
        require(v["judgement"] == "success", f"{k} did not accept")
    require(
        report["report"]["check_axioms"]["judgement"] == "success", "axiom audit failed"
    )


def challenge(scratch):
    d = data("comparator")
    kernels(d, KERNELS)
    require(
        d["report"]["compare_statements"]["judgement"] == "success", "goal mismatch"
    )
    exports = d["exports"]
    require(set(exports["axioms"]) == AXIOMS, "unexpected challenge axioms")
    for name in ("Goals.lean", "Main.lean"):
        require(digest(f"LocalEdit/{name}") == exports["files"][name]["sha256"], name)
    if scratch:
        for name, ext in (
            ("solution", ".ndjson"),
            ("challenge", ".ndjson"),
            ("Challenge.lean", ""),
        ):
            want = exports["files"][name]["sha256"]
            require(digest(f".work/comparator/{name}{ext}") == want, name)
    require(len(set(exports["targets"])) == 9, "incomplete challenge")
    return exports["targets"]


def library(scratch):
    """Require the same whole-library export to pass all six checkers."""
    report = data("kernel-all")
    kernels(report, KERNELS)
    meta = report["inventory"]
    require(meta["scope"] == "all", "partial proof inventory")
    names = meta["axioms"]
    require(meta["count"] == len(names), "invalid theorem count")
    for theorem, axioms in names.items():
        require(
            theorem.startswith(("LocalEdit.", "EditGoals.", "VerifiedEdit.")), theorem
        )
        require(set(axioms) <= AXIOMS, "unexpected axioms for " + theorem)
    for name in (
        "LocalEdit.Port.guaranteed",
        "LocalEdit.Taylor.guaranteed",
        "LocalEdit.Beam.Cert.minimal",
        "LocalEdit.Ranking.unique",
        "LocalEdit.Beam.optimal",
        "LocalEdit.Solid.inspect_two_thirds",
        "LocalEdit.Alternative.classify",
        "LocalEdit.Cut.ellipse_decision",
    ):
        require(name in names, "missing theorem " + name)
    for name, sha in meta["files"].items():
        require(digest(name) == sha, "source mismatch " + name)
    files = {str(p.relative_to(ROOT)) for p in (ROOT / "LocalEdit").rglob("*.lean")}
    required = files | {
        "LocalEdit.lean",
        "lean-toolchain",
        "lake-manifest.json",
        "lakefile.toml",
        "scripts/Theorems.lean",
    }
    require(set(meta["files"]) == required, "source inventory mismatch")
    if scratch:
        base = ROOT / ".work/check-all"
        require(
            digest(base / "proofs.ndjson") == meta["export_sha256"],
            "whole proof export",
        )
        require(
            (base / "proofs.ndjson").stat().st_size == meta["export_bytes"],
            "export size",
        )
        require(json.loads((base / "inventory.json").read_text()) == meta, "inventory")
        original_report = json.loads((base / "report.json").read_text())
        require(
            all(report[k] == v for k, v in original_report.items()), "checker output"
        )
    return {
        "theorem_count": len(names),
        "modules": len(files),
        "lean": meta["lean"],
        "checkers": sorted(KERNELS),
        "allowed_axioms": sorted(AXIOMS),
        "export_bytes": meta["export_bytes"],
        "export_sha256": meta["export_sha256"],
    }


def cut_selection(scratch):
    d = data("one-hole-lean")
    for source, sha in d["sources"].items():
        require(digest(source) == sha, source)
    require(
        d["log"]
        == "'SingleCut.optimal' depends on axioms: [propext, Classical.choice, Quot.sound]",
        "unexpected proof axioms",
    )
    if scratch:
        require(
            (ROOT / ".work/single-cut.log").read_text().splitlines()[0] == d["log"],
            "cut log",
        )
    truth = data("one-hole")
    require(
        d["rows"] == truth["count"] == 9216
        and d["winner"] == truth["winner"]["id"] == 8889,
        "one-hole selection",
    )
    require(
        not truth["method_failures"]
        and not truth["binary64_failures"]
        and not truth["repeat_differences"],
        "one-hole replay",
    )
    for name in ("one-hole-full", "one-hole-search"):
        info = data(name)
        require(digest(f"results/{name}.jsonl.gz") == info["sha256"], name)
    return {
        "rows": d["rows"],
        "winning_id": d["winner"],
        "verified_refinements": truth["full_solves"],
    }


def taylors():
    report = data("taylor")
    total = narrower = 0
    for entry in report["results"]:
        require(digest("results/" + entry["file"]) == entry["sha256"], entry["file"])
        require(not entry["checks"]["issues"], entry["file"])
        rows = entry["checks"]["raw_by_holes"]
        require(rows["0"]["narrower"] == 0, "restoration")
        for size, r in rows.items():
            if size != "0":
                require(r["narrower"] == r["count"], "width comparison")
            total += r["count"]
            narrower += r["narrower"]
    require(total == 6144 and narrower == 5952, "Taylor counts")
    return {"boxes": total, "strict_stress_width_improvements": narrower}


def batch(source, info, names, scratch):
    require(info["seconds"] > 0 and len(info["sha256"]) == 64, source)
    if not scratch:
        return
    base = ROOT / ".work" / source
    require(digest(base.with_suffix(".lean")) == info["sha256"], "source " + source)
    suffix = " depends on axioms: [propext, Classical.choice, Quot.sound]"
    require(
        base.with_suffix(".log").read_text().splitlines()
        == ["'" + name + "'" + suffix for name in names],
        "log " + source,
    )


def sequential(name, groups, counts):
    for label in counts:
        indices = [
            i for q in groups if q.get("dataset", label) == label for i in q["ids"]
        ]
        require(
            indices == list(range(counts[label])),
            f"missing or duplicate rows {name}/{label}",
        )


def original(scratch):
    first = data("lean-replay")
    second = data("field-replay")
    counts = {"exact": 2048, "dispersed": 2048}
    indices = []
    for case in first:
        start, rows = case["start"], case["rows"]
        nums = range(start, start + rows)
        require(case["dataset"] in counts, "unknown replay")
        indices.append({"ids": nums, "dataset": case["dataset"]})
        names = [f"checked{k}" for k in nums[::16]]
        require(len(names) == case["theorems"], "wrong block size")
        batch(f"replay/{case['dataset']}_{start}", case, names, scratch)
    sequential("endpoints", indices, counts)
    sequential("fields", second["batches"], counts)
    for case in second["batches"]:
        ids = case["ids"]
        require(set(case["axioms"]) == AXIOMS, "unexpected full field axioms")
        batch(
            f"fields/{case['dataset']}_{ids[0]}_{ids[-1]}",
            case,
            [f"Case{k}.verified" for k in ids],
            scratch,
        )
    for key in ("equations", "elements"):
        require(sum(b[key] for b in second["batches"]) == second[key], key)
    require(sum(counts.values()) == second["rows"], "primary replay totals")


def group(name, scratch):
    d = data(name + "-fields")
    audit = data(name + "_batches", "audit")
    require(set(d["axioms"]) == AXIOMS, name)
    require(d["dataset"] == audit["dataset"] == name, name)
    require(d["labels"] == audit["labels"], name)
    n = GROUPS[name]
    require(d["fields"] == n, name)
    sequential(name, d["batches"], {name: n})
    for b, control in zip(d["batches"], audit["batches"], strict=True):
        ids = b["ids"]
        require(
            {k: v for k, v in b.items() if k != "seconds"} == control,
            f"mismatch with independent reconstruction {name}/{ids[0]}",
        )
        names = [
            f"Mapped{k}.fullCheck" if name == "mapped" else f"Case{k}.allVerified"
            for k in ids
        ]
        batch(f"groups/{name}_{ids[0]}_{ids[-1]}", b, names, scratch)
    for key in ("equations", "elements", "boxes"):
        require(sum(b[key] for b in d["batches"]) == d[key], key)
    require(d["boxes"] == n * len(d["labels"]), name)
    return {k: d[k] for k in ("fields", "boxes", "equations", "elements")}


def displayed(name, scratch):
    d = data("display-" + name)
    require(set(d["axioms"]) == AXIOMS and d["dataset"] == name, name)
    n = 0
    for b in d["batches"]:
        require(n == b["offset"], "nonconsecutive " + name)
        ids = range(n, n + b["count"])
        if name == "archive":
            names = [f"best{k}" for k in ids[::8]]
        else:
            prefix = "Transfer" if name == "mapped" else "Cap"
            names = [f"{prefix}{k}.narrowest" for k in ids]
        require(b["checks"] == len(names), name)
        batch(f"display/{name}_{n}_{ids[-1]}", b, names, scratch)
        n += b["count"]
    require(d["rows"] == n == (4096 if name == "archive" else GROUPS[name]), name)
    require(d["optimal_intervals"] == 4 * n, name)
    for key in ("checks", "equations", "elements"):
        require(sum(b[key] for b in d["batches"]) == d[key], name + " " + key)
        if key != "checks":
            expected = 0 if name == "archive" else data(name + "-fields")[key]
            require(expected == d[key], name + " " + key)
    return d["optimal_intervals"]


def independent_report(d, expected):
    reconstructed = {
        **d,
        "batches": [
            {k: v for k, v in b.items() if k != "seconds"} for b in d["batches"]
        ],
    }
    require(reconstructed == expected, "independent assembly mismatch: " + d["dataset"])


def envelope_fields(scratch):
    d, source = data("envelope-fields"), data("envelope")
    audit = data("envelope_fields_audit", "audit")["audit"]
    independent_report(d, audit["expected"])
    sha = digest("results/envelope.jsonl.gz")
    require(sha == source["sha256"] == d["archive_sha256"], "changed envelope inputs")
    require(
        not source["misses"]
        and not source["algebraic_misses"]
        and audit["truth_checks"] == 4608
        and audit["finite_endpoints"] == 18488
        and [(row["i"], row["output"]) for row in audit["escapes"]]
        == [(544, "stress"), (941, "stress")],
        "envelope failure",
    )
    require(
        set(d["axioms"]) == AXIOMS and d["dataset"] == "envelope", "envelope manifest"
    )
    n = 0
    for b in d["batches"]:
        require(n == b["offset"] and b["checks"] == b["count"], "envelope checks")
        ids = range(n, n + b["count"])
        batch(
            f"envelope-fields/envelope_{n}_{ids[-1]}",
            b,
            [f"Partial{i}.allThree" for i in ids],
            scratch,
        )
        n += b["count"]
    require(n == source["cases"] == d["fields"] == 1152, "envelope field count")
    require(3 * n == d["boxes"], "envelope box count")
    for key in ("checks", "equations", "elements"):
        require(sum(b[key] for b in d["batches"]) == d[key], "envelope " + key)
    return {k: d[k] for k in ("fields", "equations", "elements", "boxes")}


def probe_fields(scratch):
    d, source = data("points-fields"), data("points")
    independent_report(d, data("point_fields_audit", "audit")["expected"])
    sha = digest("results/points.jsonl.gz")
    require(
        sha == source["archive_sha256"] == d["archive_sha256"], "changed point inputs"
    )
    require(not source["misses"] and not source["binary64_misses"], "point failure")
    require(
        sum(source["tightest_binary64"].values()) == d["optimal_intervals"] == 10240,
        "point minimality count",
    )
    require(set(d["axioms"]) == AXIOMS and d["dataset"] == "points", "point manifest")
    n = 0
    for b in d["batches"]:
        require(n == b["offset"] and b["checks"] == b["count"], "point checks")
        ids = range(n, n + b["count"])
        batch(
            f"point-fields/points_{n}_{ids[-1]}",
            b,
            [f"Probe{i}.allTen" for i in ids],
            scratch,
        )
        n += b["count"]
    require(n == source["count"] == d["fields"] == 1024, "point field count")
    for key in ("checks", "equations", "elements"):
        require(sum(b[key] for b in d["batches"]) == d[key], "points " + key)
    return {k: d[k] for k in ("fields", "equations", "elements", "optimal_intervals")}


def large_receipts(scratch):
    d = data("reference-check")
    counts = dict(queries=0, boxes=0, batch_theorems=0, reference_binary64=0)
    for size in (1440, 6048):
        for mode in ("cap", "dispersed"):
            key = f"{mode}-{size}"
            summary = data("receipts-" + key)
            require(summary["dataset"] == key, key)
            require(set(summary["axioms"]) == AXIOMS, key)
            index = 0
            for b in summary["batches"]:
                n = b["count"]
                end = index + n
                require(b["offset"] == index and n > 0, key)
                names = [f"large{i}" for i in range(index, end, 8)]
                require(b["checks"] == len(names), key)
                batch(f"receipts/{key}_{index}_{end - 1}", b, names, scratch)
                counts["batch_theorems"] += b["checks"]
                index = end
            methods = d[key]["methods"]
            require(index == summary["rows"] == d[key]["count"] == 2048, key)
            require(
                not d[key]["ambiguous"]
                and all(not v["failures"] for v in methods.values()),
                key,
            )
            require(summary["boxes"] == index * len(methods), key)
            require(summary["optimal_intervals"] == 4 * index, key)
            counts["queries"] += index
            counts["boxes"] += summary["boxes"]
            counts["reference_binary64"] += summary["optimal_intervals"]
    require(counts["boxes"] == 20480, "conditional reference total")
    return counts


def sparse_receipts(scratch):
    import gzip

    d = data("receipts-sparse")
    require(set(d["axioms"]) == AXIOMS, "retained field axioms")
    batches = d["batches"]
    with gzip.open(ROOT / "audit/large_edges_fields.jsonl.gz", "rt") as source:
        meta = [json.loads(x)["record"] for x in source]
    sizes = {(s, n): 0 for s in ("cap", "dispersed") for n in (1440, 6048)}
    expected = {}
    for rec in meta:
        s, n, i = rec["mode"], rec["n"], rec["i"]
        sizes[s, n] += 1
        expected[f"{s}-{n}-{i}"] = (rec["dofs"], rec["elements"])
    require(
        len(batches) == len(expected) == 16 and set(sizes.values()) == {4},
        "retained sample sizes",
    )
    for b in batches:
        key = b["dataset"]
        require(expected.pop(key) == (b["equations"], b["elements"]), "sparse size")
        require(b["checks"] == 1, key)
        batch(
            "sparse-receipts/" + key,
            b,
            ["wholeVerified" if "-6048-" in key else "checked"],
            scratch,
        )
    for key in ("checks", "boxes", "equations", "elements"):
        require(sum(k[key] for k in batches) == d[key], key)
    require(d["boxes"] == 40, "retained boxes")
    return {k: d[k] for k in ("checks", "boxes", "equations", "elements")}


def additional_library(scratch):
    d = data("kernel-examples")
    kernels(d, KERNELS)
    items = d["inventory"]
    names = items["axioms"]
    require(
        items["count"] == len(names)
        and all(set(xs) <= AXIOMS for xs in names.values()),
        "auxiliary theorem inventory",
    )
    for theorem in (
        "LocalEdit.Patch.single_loss_approx",
        "LocalEdit.Patch.guaranteed",
        "LocalEdit.Patch.compliance",
        "CutMargins.conclude",
        "SingleCut.optimal",
        "LocalCuts.optimal",
    ):
        require(theorem in names, "missing auxiliary theorem " + theorem)
    files = items["files"]
    require(
        set(files)
        == {str(p.relative_to(ROOT)) for p in (ROOT / "examples").rglob("*.lean")},
        "example files",
    )
    for path, h in files.items():
        require(digest(path) == h, path)
    if scratch:
        work = ROOT / ".work/check-examples"
        for name, sha in items["logs"].items():
            require(digest(work / (name + ".log")) == sha, "example " + name)
        require(
            digest(work / "proofs.ndjson") == items["export_sha256"]
            and (work / "proofs.ndjson").stat().st_size == items["export_bytes"],
            "example export",
        )
        require(
            json.loads((work / "inventory.json").read_text()) == items,
            "example inventory",
        )
        require(
            all(
                d[k] == v
                for k, v in json.loads((work / "report.json").read_text()).items()
            ),
            "example report",
        )
    return dict(
        theorem_count=len(names),
        modules=len(files) - 1,
        checkers=sorted(KERNELS),
        export_sha256=items["export_sha256"],
        export_bytes=items["export_bytes"],
    )


def new_receipts(scratch):
    d = data("receipts-taylor")
    require(
        set(d["axioms"]) == AXIOMS
        and digest("scripts/taylor_receipts.py") == d["generator"],
        "Taylor generator",
    )
    info = data("receipts-random")
    require(
        set(info["axioms"]) == AXIOMS
        and digest("scripts/random_receipts.py") == info["generator"],
        "random generator",
    )
    require(info["sha256"] == digest("results/patch-random.jsonl.gz"), "random data")
    files = {**d["groups"], "random": info}
    expected = {
        "taylor-180": 2048,
        "taylor-1440": 2048,
        "taylor-6048": 2048,
        "random": 1280,
    }
    require(set(files) == set(expected), "receipt groups")
    totals = {}
    for key, record in files.items():
        for name, sha in record.get("sources", {}).items():
            require(
                digest("results/" + name + ".jsonl.gz") == sha, "Taylor input " + name
            )
        nwords = end = 0
        for evidence in record["batches"]:
            first = evidence["offset"]
            require(first == end and evidence["count"] > 0, key)
            end += evidence["count"]
            names = [f"large{i}" for i in range(first, end, 8)]
            require(evidence["checks"] == len(names), key)
            batch(f"extra-receipts/{key}_{first}_{end - 1}", evidence, names, scratch)
            nwords += len(names)
        require(
            end == expected[key] == record["rows"]
            and record["optimal_intervals"] == 4 * end,
            key,
        )
        totals[key] = dict(
            rows=end,
            boxes=end * (3 if key == "random" else 1),
            trial_display_intervals=4 * end,
            batch_theorems=nwords,
        )
    require(totals["random"]["boxes"] == info["boxes"], "holdout box count")
    return totals


def margins(which, scratch):
    is_patch = which == "patch"
    cert = data(which + "-margins")
    selection = data(which + "-lean")
    for src, h in cert["sources"].items():
        require(digest(src) == h, src)
    require(cert["rows"] == selection["rows"] == 9216, "selection coverage")
    goal = cert["goal"]
    require(
        goal[:3] == [8889, 2566870000000, 7342880000000] and goal[-1] == 10**12,
        "limits",
    )
    require(
        set(cert["axioms"]) == AXIOMS
        and set(cert["group_axioms"]) == {"propext", "Quot.sound"},
        "margin axioms",
    )
    if is_patch:
        require(goal == selection["goal"], "inconsistent local-only selection")
        require(cert["boxes"] == 9216 + 779, "intermediate boxes")
    else:
        require(goal[3] == selection["cut"], "inconsistent selective threshold")
    work = ROOT / (".work/patch-replay" if is_patch else ".work/cut-replay")
    namespace = "PatchResults" if is_patch else "FullCuts"

    def module(m, lemma):
        name = m["module"]
        require(
            m["lemma"] == lemma and len(m["sha256"]) == 64 and m["seconds"] > 0, name
        )
        if scratch:
            require(digest(work / (name + ".lean")) == m["sha256"], "source " + name)
            require(
                digest(work / (name + ".olean")) == m["olean"],
                "compiled record " + name,
            )
            ax = cert["axioms"] if lemma == "fullOptimal" else cert["group_axioms"]
            log = (
                f"'{namespace}.{lemma}' depends on axioms: [{', '.join(ax)}]\n"
                if lemma
                else ""
            )
            require((work / (name + ".log")).read_text() == log, "margin log " + name)

    module(cert["bridge"], None)
    module(cert["setting"], None)
    end = 0
    for b in cert["batches"]:
        require(b["first"] == end < b["past"], "margin coverage")
        module(b, f"accepted{end}")
        end = b["past"]
    require(end == cert["rows"], "incomplete margins")
    module(cert["conclusion"], "fullOptimal")
    return dict(
        theorem=namespace + ".fullOptimal",
        rows=end,
        boxes=cert.get("boxes", end),
        chunks=len(cert["batches"]),
        scale=goal[-1],
        stress_cut=goal[3],
    )


def local_selection(scratch):
    record = data("patch-lean")
    for path, h in record["sources"].items():
        require(digest(path) == h, path)
    require(
        record["log"]
        == "'LocalCuts.optimal' depends on axioms: [propext, Classical.choice, Quot.sound]",
        "local table axiom check",
    )
    if scratch:
        require(
            (ROOT / ".work/local-cuts.log").read_text().strip() == record["log"],
            "local table",
        )
    d = data("patch-check")
    require(
        d["winner"] == 8889 and d["cut_count"] == 9216 and not d["failures"],
        "adaptive result",
    )
    require(
        d["visits"] == [[2, 705], [3, 73], [4, 1]] and d["gap_display"] > 0,
        "local stages",
    )
    for name, sha in d["digests"].items():
        require(digest(name if "/" in name else "results/" + name) == sha, name)
    trials = data("patch-runs")
    for name, sha in trials["sources"].items():
        require(digest(name) == sha, name)
    require(
        len(trials["runs"]) == 3
        and len({q["trace_sha256"] for q in trials["runs"]}) == 1,
        "repeat traces",
    )
    holdout = data("patch-random")
    info = data("patch-random-timing")
    require(
        holdout["count"] == holdout["distinct"] == 1280
        and not holdout["failures"]
        and info["sha256"] == digest("results/patch-random.jsonl.gz")
        and holdout["timing_sha256"] == digest("results/patch-random-timing.json"),
        "holdout",
    )
    for name, sha in info["sources"].items():
        require(digest(name) == sha, name)
    fp = data("patch-double-check")
    info = data("patch-double-runs")
    require(
        info["sha256"] == digest("results/patch-double.jsonl.gz")
        and fp["runs_sha256"] == digest("results/patch-double-runs.json")
        and fp["full_sha256"] == digest("results/one-hole-full.jsonl.gz"),
        "floating audit",
    )
    for name, sha in info["sources"].items():
        require(digest(name) == sha, name)
    return dict(
        rows=d["cut_count"],
        winning_id=d["winner"],
        visits=d["visits"],
        local_checks=sum(n for _, n in d["visits"]),
        holdout=holdout["count"],
        holdout_misses=len(holdout["failures"]),
        control_misses=len(d["failures"]),
    )


def compared_statements():
    old = data("statement-recovery")
    kernels(old, {"Lean default"})
    require(
        old["report"]["compare_statements"]["judgement"] == "success",
        "recovery statements",
    )
    exp = old["exports"]
    fresh = data("kernel-all")["inventory"]
    prev = set(old["report"]["config"]["theorem_names"])
    require(len(prev) == exp["checked"] == 1495, "recovered theorem count")
    require(set(fresh["axioms"]) == prev | set(exp["new"]), "statement inventory")
    require(
        len(exp["new"]) == 16
        and all(n.startswith("LocalEdit.Ranking.") for n in exp["new"]),
        "new names",
    )
    require(fresh["export_sha256"] == exp["final"], "solution export")
    return dict(
        compared=len(prev), added=len(exp["new"]), preceding_export_sha256=exp["before"]
    )


def verify_files(paths):
    for path, sha in paths.items():
        require(digest(path) == sha, "digest " + path)


def grid_library(scratch):
    from .grid_proofs import ESSENTIAL

    d = data("kernel-grid")
    kernels(d, KERNELS)
    inv = d["inventory"]
    names = inv["axioms"]
    require(
        set(ESSENTIAL) <= names.keys() and len(names) == inv["count"], "grid inventory"
    )
    require(
        all(n.startswith("BeamCert.") and set(a) <= AXIOMS for n, a in names.items()),
        "grid axiom",
    )
    paths = {
        str(p.relative_to(ROOT))
        for p in (ROOT / "certificates").glob("*.lean")
        if p.name != "CutResult.lean"
    }
    paths.update({"examples/CutMargins.lean", "search/Rule.lean", "search/Switch.lean"})
    require(set(inv["files"]) == paths, "grid source inventory")
    verify_files(inv["files"])
    grid = ROOT / ".work/check-grid"
    if scratch:
        for n, h in inv["logs"].items():
            require(digest(grid / (n + ".log")) == h, "grid build " + n)
        f = grid / "proofs.ndjson"
        require(
            digest(f) == inv["export_sha256"]
            and f.stat().st_size == inv["export_bytes"],
            "grid export",
        )
        require(data("inventory", grid) == inv, "grid inventory")
        require(all(d[k] == v for k, v in data("report", grid).items()), "grid report")
    return dict(
        theorem_count=len(names),
        files=len(paths),
        checkers=sorted(KERNELS),
        export_sha256=inv["export_sha256"],
        export_bytes=inv["export_bytes"],
    )


def geometry_checks(scratch):
    from .geometry_proofs import ESSENTIAL, MODULES

    d = data("kernel-weights")
    kernels(d, KERNELS)
    inv = d["inventory"]
    names = inv["axioms"]
    require(
        set(ESSENTIAL) <= names.keys() and len(names) == inv["count"],
        "diagonal inventory",
    )
    require(
        all(n.startswith("BeamCert.") and set(a) <= AXIOMS for n, a in names.items()),
        "diagonal axiom",
    )
    paths = {"geometry/" + n + ".lean" for n in MODULES}
    require(
        set(inv["files"]) == paths and set(inv["logs"]) == set(MODULES),
        "diagonal sources",
    )
    verify_files(inv["files"])
    require(
        inv["dependencies"] == data("walk-replay")["sources"], "diagonal dependencies"
    )
    verify_files(inv["dependencies"])
    if scratch:
        base = ROOT / ".work/weights"
        for n, h in inv["logs"].items():
            require(digest(base / (n + ".log")) == h, "diagonal logs")
        f = base / "proofs.ndjson"
        require(
            digest(f) == inv["export_sha256"]
            and f.stat().st_size == inv["export_bytes"],
            "diagonal export",
        )
        require(
            data("inventory", base) == inv
            and all(d[k] == v for k, v in data("report", base).items()),
            "diagonal report",
        )
    record = data("diagonal")
    verify_files(record["source_sha256"])
    require(
        record["tiny_summary_sha256"] == digest("results/tiny.json")
        and record["tiny_archive_sha256"] == digest("results/tiny.jsonl.gz"),
        "diagonal archive",
    )
    s = record["summary"]
    require(
        not s["issues"]
        and s["roundtrip_exact"]
        and record["fresh_exact_comparisons"] == 3072
        and record["rows"] == 1024,
        "diagonal validation",
    )
    require(
        s["checks_per_format"]
        == dict(work=1024, stress=1024, component=55296, signed_pair=1024)
        and s["component_intervals_covering_zero"] == 55296
        and s["zero_stress_lower"] == 1024,
        "diagonal widths",
    )
    require(
        len(s["diagonal_weights"]) == len(s["intact_displacement"]) == 54
        and record["order_constant"] == 11
        and record["stress_radius_multiplier"] == 15
        and record["root_bits"] == 160,
        "diagonal data",
    )
    return dict(
        theorem_count=len(names),
        files=len(paths),
        checkers=sorted(KERNELS),
        export_sha256=inv["export_sha256"],
        export_bytes=inv["export_bytes"],
        mask_space=7**8,
        fixed_fields=55,
        tested_walk_states=record["rows"],
        checks_per_format=s["checks_per_format"],
    )


def frontier_checks(scratch):
    import gzip
    from fractions import Fraction as Q

    from .frontier_proofs import EXPECTED, NAMES, TARGETS

    d = data("frontier")
    verify_files(d["files"])
    require(
        d["targets"] == TARGETS
        and d["expected"] == EXPECTED
        and set(d["logs"]) == set(d["oleans"]) == set(NAMES),
        "frontier metadata",
    )
    check = data("frontier-nanoda")
    require(
        check["checker"] == "nanoda_bin"
        and check["status"] == 0
        and check["export_bytes"] == d["export_bytes"]
        and check["export_sha256"] == d["export_sha256"],
        "frontier checker",
    )
    require(
        set(check["settings"]["permitted_axioms"]) == AXIOMS
        and check["settings"]["unpermitted_axiom_hard_error"],
        "frontier axioms",
    )
    if scratch:
        base = ROOT / ".work/frontier"
        f = base / "proofs.ndjson"
        require(
            digest(f) == d["export_sha256"] and f.stat().st_size == d["export_bytes"],
            "frontier export",
        )
        require(
            (base / "nanoda_bin.log").read_text() == check["stdout"] + check["stderr"],
            "frontier checker log",
        )
        for n in NAMES:
            log = base / (n + ".log")
            require(
                digest(log) == d["logs"][n]
                and log.read_text().splitlines() == (EXPECTED if n == "Full" else []),
                "frontier log",
            )
            require(
                digest(base / (n + ".olean")) == d["oleans"][n], "frontier object file"
            )
    # Derive the lower envelope of the compliance values afresh.
    eligible = []
    with gzip.open(ROOT / "results/tiny.jsonl.gz") as g:
        for line in g:
            row = json.loads(line)
            if row["mask"].count(6) != 1:
                continue
            w, z, y, m = map(Q, row["truth"])
            if abs(y) <= Q(3, 100) and 0 <= m <= Q(9, 10) ** 4:
                eligible.append((abs(z), w, row["i"]))
    eligible.sort()
    within = [i for t, _, i in eligible if t <= Q(1483, 10000)]
    require(within == [372, 690, 370, 366], "feasible designs")
    best = None
    frontier = []
    for t, w, i in eligible:
        if best is None or w < best:
            frontier.append([i, str(t), str(w)])
            best = w
        else:
            require(w > best, "unexpected tie")
    require([i for i, _, _ in frontier] == [372, 690, 366], "displacement intervals")
    require(
        [int(Q(t) * 10**8) for _, t, _ in frontier] == [14439170, 14477963, 14779499],
        "threshold floors",
    )
    return dict(
        targets=TARGETS,
        external=[check["checker"]],
        export_sha256=d["export_sha256"],
        eligible_at_01483=within,
        step_tip_work=frontier,
    )


def floating_comparisons():
    from audit.raw_vs_display import replay

    original = data("raw_vs_display", "audit")
    report, extra = replay()
    require(report == original, "raw and display recount")
    require(
        (ROOT / "audit/raw_vs_display.csv").read_bytes() == extra,
        "additional floating comparisons",
    )
    require(
        report["display_only"] == 0
        and report["total"]["display_outside"]
        == data("diagnostics")["recorded_discrepancies"],
        "outside count",
    )
    return report["total"]


def continuum_checks(scratch):
    import gzip
    from fractions import Fraction as Q

    from .transfer_proofs import EXPECTED, TARGETS

    d = data("kernel-transfer")
    kernels(d, KERNELS)
    inv = d["inventory"]
    verify_files(inv["files"])
    require(
        inv["targets"] == TARGETS and inv["expected"] == EXPECTED, "transfer statements"
    )
    if scratch:
        base = ROOT / ".work/transfer"
        for name, key in (
            ("proofs.ndjson", "export_sha256"),
            ("Transfer.olean", "olean"),
            ("Transfer.log", "log"),
        ):
            require(digest(base / name) == inv[key], name)
        require(
            (base / "Transfer.log").read_text().splitlines() == EXPECTED, "transfer log"
        )
        require(
            data("inventory", base) == inv
            and all(d[k] == v for k, v in data("report", base).items()),
            "transfer replay",
        )
    raw = gzip.decompress((ROOT / "results/layers.jsonl.gz").read_bytes())
    log = data("layers")
    require(
        log["generator_sha256"] == digest("scripts/layers.py")
        and log["raw_sha256"] == hashlib.sha256(raw).hexdigest(),
        "layered sample",
    )
    summary = log["summary"]
    rows = [json.loads(line) for line in raw.splitlines()]
    require(
        len(rows) == summary["rows"] == 1024
        and not summary["continuous_misses"]
        and summary["q1_mismatches"] == 0,
        "layered outputs",
    )
    require(
        summary["operations"] == {"move": 355, "remove": 331, "add": 338}
        and summary["equations"] == 127980
        and summary["distinct"] == 630,
        "layered scope",
    )
    for i, row in enumerate(rows):
        require(i == row["i"] and len(row["truth"]) == 4, "layered index")
        for j, (box, t, h) in enumerate(
            zip(row["bounds"], row["truth"], row["trial"], strict=True)
        ):
            a, b = map(Q, box)
            y = Q(t)
            if j == 3:
                require(
                    0 <= a <= b and a**4 <= y <= b**4 and Q(h) < y, "layered stress"
                )
            else:
                require(
                    a == Q(h) <= y == b and ((a == b) == (j == 1)), "layered linear"
                )
    return dict(
        theorem_count=len(TARGETS),
        checkers=sorted(KERNELS),
        export_sha256=inv["export_sha256"],
        trial_count=len(rows),
        equations=summary["equations"],
        true_intervals_per_format=summary["bounds_per_format"],
        analytic_misses=len(summary["continuous_misses"]),
        q1_mismatches=summary["q1_mismatches"],
        q1_differs_from_continuum=summary["q1_differs_from_continuum"],
    )


def ranked_grid(scratch):
    d = data("grid-ranked")
    verify_files(d["files"])
    expected = [
        "'BeamCert.Large.constants_correct' does not depend on any axioms",
        "'BeamCert.Large.ranked' depends on axioms: [propext, Classical.choice, Quot.sound]",
    ]
    require(d["checked"] == expected, "ranking proof")
    if scratch:
        f = ROOT / ".work/check-grid/CutResult.log"
        require(
            f.read_text().splitlines() == expected and digest(f) == d["log"],
            "cut result log",
        )
    trials = data("grid_trials", "audit")
    verify_files(trials["sources"])
    a = trials["audit"]
    require(
        digest("audit/grid_trials.jsonl.gz") == trials["log_sha256"], "grid trial log"
    )
    require(trials["lean_source_rows_compared"] == a["rows"] == 9216, "grid trial rows")
    require(
        trials["free_coordinates"] == 6048 and trials["bits"] == 288, "grid trial setup"
    )
    require(
        a["matches"]
        == dict.fromkeys(["residual", "work", "tip", "mid", "moment"], 9216)
        and a["identities"] == 46080,
        "grid trial values",
    )
    require(
        a["distinct_fields"] == 9168
        and a["duplicated_groups"] == [[6 * c + 3, 6 * c + 5] for c in range(48)],
        "clamped duplicates",
    )
    return dict(
        theorem="BeamCert.Large.ranked",
        trial_equalities_outside_lean=a["identities"],
        cuts=a["rows"],
        distinct_fields=a["distinct_fields"],
        field_chain_sha256=a["field_chain_sha256"],
    )


def checked_walk(scratch):
    import gzip

    from .walk_choice import EXPECTED, TARGETS
    from .walk_proofs import verify_sources

    old = data("tiny")
    verify_files(old["source_sha256"])
    archive = ROOT / "results/tiny.jsonl.gz"
    w = data("walk-replay")
    require(
        w["input_sha256"] == old["archive_sha256"] == digest(archive), "walk archive"
    )
    verify_files(w["sources"])
    require(w["generator"] == digest("scripts/walk_proofs.py"), "walk proof generator")
    rows = [json.loads(line) for line in gzip.open(archive)]
    # A portable digest audit of the exact generated Lean source.
    import contextlib
    import io

    with contextlib.redirect_stdout(io.StringIO()):
        verify_sources(rows)
    s = old["summary"]
    require(
        w["rows"] == s["distinct_masks"] == s["rows"] == len(rows) == 1024
        and not s["issues"],
        "walk rows",
    )
    require(s["removals"] == 515 and s["restorations"] == 509, "edits")
    require(
        w["checks"] == 16384
        and w["retained"] == 42560
        and w["equations"] == 55296
        and w["mutation_tests"] == 8
        and w["slots"] == 49152,
        "walk scope",
    )
    mods = [f"WalkBatch{i}" for i in range(0, 1024, 16)] + ["WalkReject", "WalkRun"]
    require([e["module"] for e in w["files"]] == mods, "walk file list")
    for i, item in enumerate(w["files"]):
        label = f"checked{i * 16}" if i < 64 else ("rejects" if i == 64 else "walk1024")
        expected = f"'BeamCert.Walk.Run.{label}' depends on axioms: [propext, Classical.choice, Quot.sound]"
        require(item["expected"] == expected, "walk theorem label")
        if scratch:
            base = ROOT / ".work/walk-replay" / item["module"]
            require(base.with_suffix(".log").read_text().strip() == expected, str(base))
            for ext, key in ((".lean", "sha256"), (".olean", "olean")):
                require(digest(base.with_suffix(ext)) == item[key], str(base) + ext)
    selected = data("tiny-choice")["outcome"]
    verify_files(selected["files"])
    require(
        selected["winner"] == 690
        and selected["unconstrained"] == 366
        and not selected["unsafe_prunes"],
        "walk choice",
    )
    require(
        selected["counts"]["pruned"] == 350
        and selected["counts"]["eligible"] == 359
        and len(selected["full_ids"]) == 9,
        "small choice",
    )
    d = data("walk-choice")
    verify_files(d["files"])
    require(d["targets"] == TARGETS and d["expected"] == EXPECTED, "walk verdict")
    if scratch:
        base = ROOT / ".work/search"
        require(
            digest(base / "proofs.ndjson") == d["export_sha256"]
            and digest(base / "Verdict.log") == d["log"]
            and digest(base / "Verdict.olean") == d["olean"],
            "walk verdict output",
        )
        require(
            (base / "Verdict.log").read_text().splitlines() == EXPECTED,
            "walk verdict log",
        )
    replay = []
    for exe in ("nanoda_bin", "leanchecker-paranoid"):
        check = data("walk-" + exe)
        require(check["checker"] == exe and check["status"] == 0, "walk kernel")
        require(
            check["export_sha256"] == d["export_sha256"]
            and check["export_bytes"] == d["export_bytes"],
            "walk export mismatch",
        )
        if exe == "nanoda_bin":
            require(
                set(check["settings"]["permitted_axioms"]) == AXIOMS
                and check["settings"]["unpermitted_axiom_hard_error"],
                "nanoda configuration",
            )
        else:
            require("kernel accepts" in check["stdout"], "independent checker")
        if scratch:
            require(
                (base / (exe + ".log")).read_text()
                == check["stdout"] + check["stderr"],
                "walk external log",
            )
        replay.append(exe)
    return dict(
        edits=w["rows"],
        equations=w["equations"],
        retained=w["retained"],
        scalar_checks=w["checks"],
        mutation_tests=w["mutation_tests"],
        eligible=359,
        pruned=350,
        selected=690,
        next=366,
        targets=TARGETS,
        external=replay,
        export_sha256=d["export_sha256"],
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--scratch", action="store_true", help="also check .work contents"
    )
    parser.add_argument(
        "--save", action="store_true", help="write results/verification.json"
    )
    args = parser.parse_args()
    report = {"challenge": challenge(args.scratch), "library": library(args.scratch)}
    report["auxiliary_library"] = additional_library(args.scratch)
    report["earlier_statements"] = compared_statements()
    report["grid_library"] = grid_library(args.scratch)
    report["large_grid_selection"] = ranked_grid(args.scratch)
    report["walk"] = checked_walk(args.scratch)
    report["diagonal"] = geometry_checks(args.scratch)
    report["tip_limits"] = frontier_checks(args.scratch)
    report["continuous_transfer"] = continuum_checks(args.scratch)
    report["ordinary_float_comparison"] = floating_comparisons()
    report["extra_receipts"] = new_receipts(args.scratch)
    report["cut_margins"] = {g: margins(g, args.scratch) for g in ("one-hole", "patch")}
    report["local_selection"] = local_selection(args.scratch)
    original(args.scratch)
    report["stress_adjoint"] = taylors()
    report["selection"] = cut_selection(args.scratch)
    report["large_trial_summaries"] = large_receipts(args.scratch)
    report["large_sparse_sample"] = sparse_receipts(args.scratch)
    report["non_nodal"] = probe_fields(args.scratch)
    report["optional_endpoints"] = envelope_fields(args.scratch)
    groups = {g: group(g, args.scratch) for g in GROUPS}
    overall = {k: sum(g[k] for g in groups.values()) for k in groups["green"]}
    displays = {g: displayed(g, args.scratch) for g in ("archive", "mapped", "portcap")}
    diag, cor = data("diagnostics"), data("correction")
    require(
        overall["boxes"] == sum(v["boxes"] for v in diag["exact_series"].values()),
        "diagnostics box count",
    )
    require(
        not diag["exact_misses"] and not diag["witness_or_nesting_failures"], "miss"
    )
    require(
        not cor["misses"] and not any(cor["not_subset"].values()), "correction miss"
    )
    for key, path in [("base", "port"), ("archive", "correction")]:
        require(cor[key + "_sha256"] == digest(f"results/{path}.jsonl.gz"), path)
    additional = 2 * (GROUPS["mapped"] + GROUPS["portcap"])
    report.update(
        grouped_full_fields=groups,
        grouped_totals=overall,
        correction_boxes=additional,
        total_boxes=overall["boxes"] + additional,
        optimal_binary64=displays,
    )
    print(json.dumps(report, indent=2))
    if args.save:
        if not args.scratch:
            parser.error("--save needs --scratch to include the local audit")
        report["local_export_source_log_comparison"] = "passed"
        (ROOT / "results/verification.json").write_text(
            json.dumps(report, indent=2) + "\n"
        )


if __name__ == "__main__":
    main()
