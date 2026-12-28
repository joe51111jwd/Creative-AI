"""Translate the three-load witness to Lean expressions, with zero-based DOFs.

This translator is outside the trusted checker. The resulting data are
tested directly against the geometry, loads and output definitions in Lean.
The certificate is prepared by audit.rounded and audit.rounded_outputs.
"""

from __future__ import annotations

import json
from itertools import product
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def scatter(blocks):
    all_values = []
    points = product(range(5), range(3), range(2))
    for (x, y, z), row in zip(points, blocks, strict=True):
        v = [0] * 180
        for i, j, k in product(range(2), repeat=3):
            for a in range(3):
                value = row[3 * (4 * i + 2 * j + k) + a]
                if x + i:
                    v[36 * (x + i - 1) + 9 * (y + j) + 3 * (z + k) + a] = value
                elif value:
                    raise ValueError("nonzero displacement on fixed coordinate")
        all_values += v
    return all_values


def nodal(values):
    return 'nodal% "' + " ".join(map(str, values)) + '"'


def generate(data):
    cert = data["certificate"]
    lines = [
        """module

public import LocalEdit.Board
public import LocalEdit.ReadData

/-!
Proposed integers, with no force, geometry or solution assumptions.
Translate audit/rounded_three.json with python -m scripts.rounded_lean.
-/
@[expose] public section
namespace LocalEdit.Beam.Broken.Witnesses
"""
    ]
    for k, v in (
        ("D", data["denominator"]),
        ("M", cert["moment_numerator"]),
        ("ml", cert["midpoint_roots"][0]),
        ("mh", cert["midpoint_roots"][1]),
        ("ms", cert["stress_radius"]),
        ("tipRadius", cert["point_radii"][0]),
        ("midRadius", cert["point_radii"][1]),
    ):
        lines.append(f"def {k} : ℤ := {v}")
    for j, field in enumerate(data["fields"]):
        x = nodal(field["primal"])
        y = nodal(scatter(field["cubes"]))
        lines.extend(
            [
                f"noncomputable def yy{j} : Z := {y}",
                f"noncomputable def w{j} : Field := ⟨{x}, fun c i => yy{j} (c*180+i)⟩",
            ]
        )
        for label, key in (("L", "linear_numerators"), ("U", "effort_numerators")):
            for i in sorted({0, j}):
                lines.append(f"def {label}{i}{j} : ℤ := {cert[key][i][j]}")
    for j, (lo, hi, den) in enumerate(cert["bounds"]):
        lines.append(f"def limit{j} : ℤ × ℤ × ℤ := ({lo}, {hi}, {den})")
    lines.append("end LocalEdit.Beam.Broken.Witnesses\n")
    return "\n".join(lines)


if __name__ == "__main__":
    data = json.loads((ROOT / "audit/rounded_three.json").read_text())
    (ROOT / "LocalEdit/RoundedData.lean").write_text(generate(data))
