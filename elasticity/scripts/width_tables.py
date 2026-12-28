"""Generate the human-readable width and rounded-reference tables."""
from __future__ import annotations

import json
from pathlib import Path

DIR = Path("results")
ORDER = [
    ("exact", "Anchored cap, 160 bits"),
    ("fast", "Fixed-point cap, Arb setup"),
    ("quick", "Fixed-point cap, residual setup"),
    ("dispersed", "Dispersed deletions, Arb setup"),
    ("ledger", "Dispersed deletions, residual setup"),
    ("interaction/1", "Dispersed, Atlas step 1"),
    ("interaction/2", "Dispersed, Atlas step 2"),
    ("interaction/3", "Dispersed, Atlas step 3"),
    ("green/one", "Mixed sites, one bucket"),
    ("green/four", "Mixed sites, four buckets"),
    ("green/four_near", "Mixed sites, nearby samples"),
    ("green/projected", "Mixed sites, projected"),
    ("green/two_anchors", "Mixed sites, two anchors"),
    ("port", "Checked transfer"),
    ("merge", "Checked transfer, merged rows"),
    ("correct", "Checked transfer, one correction"),
    ("quartic/projected", "Quartic study, projected"),
    ("quartic/grouped", "Quartic study, grouped terms"),
    ("quartic/gram", "Quartic study, Gram"),
]
COLUMNS = ("Work", "Reading 1", "Reading 2", "Stress")


def fmt(x):
    return f"{x:.4g}"


def table():
    j = json.loads((DIR / "diagnostics.json").read_text())
    stages = json.loads((DIR / "correction.json").read_text())["stages"]
    studies = j["exact_series"]
    if stages.pop("base") != studies["port"]:
        raise ValueError("different raw port data")
    studies.update(stages)
    if set(studies) != {x[0] for x in ORDER}:
        raise ValueError("unexpected method list")
    out = [
        "# Interval widths against exact re-solves",
        "",
        "The width is the full upper minus lower difference, before rounding to binary64 unless specified. "
        "Relative widths use the absolute value of the exact output, including the fourth root for stress. "
        "They are fractions. Multiply by 100 for percent. "
        "Quantiles are linearly interpolated on the sorted list at index $q(n-1)$ starting at zero. "
        "Only these descriptive statistics use floating approximations.",
        "",
        "Reading 1 is usually vertical tip displacement and reading 2 a transverse midspan component. "
        "The transfer study also contains general signed measurements. The studies use different designs. "
        "Use the matched comparisons in [the main results](README.md) when choosing an algorithm.",
        "",
        "## Median relative width",
        "",
        "| Study | Cases | Work | Reading 1 | Reading 2 | Stress | Smallest binary64 brackets |",
        "|---|---:|---:|---:|---:|---:|---:|",
    ]
    for key, name in ORDER:
        d = studies[key]
        n = d["boxes"]
        if d["nonzero_counts"] != [n] * 4 or d["endpoint_misses"]:
            raise ArithmeticError("review nonzero counts and misses before publishing")
        med = [fmt(a[0]) for a in d["raw_relative_nonzero"]]
        shown = f'{sum(d["tightest_binary64"]):,} / {4*n:,}'
        out.append("| " + " | ".join([name, f"{n:,}", *med, shown]) + " |")
    out += [
        "",
        "A smallest bracket has equal binary64 endpoints at a representable truth or two adjacent "
        "numbers with the truth strictly between them. Every reference in these tables was nonzero. "
        "Repeated methods, corrected trials, and repeated designs are separate entries.",
    ]
    for key, title in [
        ("raw_relative_nonzero", "Relative widths"),
        ("raw_absolute", "Absolute widths in model units"),
        ("binary64_absolute", "Absolute widths after outward binary64 conversion"),
    ]:
        out += ["", f"## {title}", "",
                "| Study | Output | Median | 95th percentile | Maximum |",
                "|---|---|---:|---:|---:|"]
        for mode, name in ORDER:
            for label, qs in zip(COLUMNS, studies[mode][key], strict=True):
                out.append("| " + " | ".join([name, label, *map(fmt, qs)]) + " |")
    out += ["", "## Disagreements with ordinary double precision", "",
            "Each row compares 2,048 binary64 full refactorizations with one algorithm's outward "
            "brackets. Rows with identical full solutions are counted separately across algorithms. "
            "Columns count components outside the bracket. "
            "The final column is the largest excess over any endpoint in that row, in model units. "
            "The raw [exception list](double-outside.csv.gz) identifies each such comparison.",
            "", "| Run | Cases affected | Work | Reading 1 | Reading 2 | Stress | Largest excess |",
            "|---|---:|---:|---:|---:|---:|---:|"]
    total = cases = 0
    for k, d in j["display_comparisons"].items():
        fields = [k, str(d["rows"]), *map(str, d["components"]), fmt(max(d["max_excess"]))]
        out.append("| " + " | ".join(fields) + " |")
        total += sum(d["components"])
        cases += d["rows"]
    if total != j["recorded_discrepancies"]:
        raise ValueError("disagreement count mismatch")
    out += ["", f"Across all methods and sizes, {total:,} component differences occurred in "
            f"{cases:,} run/case pairs. Exact or independently enclosed full solutions passed "
            "the associated bound checks. See [diagnostics.json](diagnostics.json) and "
            "[correction.json](correction.json) for the underlying data.", ""]
    return "\n".join(out)


if __name__ == "__main__":
    (DIR / "widths.md").write_text(table())
