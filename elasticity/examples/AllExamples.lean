import Patch
import CutMargins
import SingleCut
import LocalCuts
import Lean.Util.CollectAxioms

/-! Inventory for the four independent examples. Use scripts.supplement
to build them in a clean auxiliary directory and replay their proofs. -/
open Lean

run_cmd do
  let env ← getEnv
  let roots := [`LocalEdit.Patch, `CutMargins, `SingleCut, `LocalCuts]
  let mut names := #[]
  for (n,ci) in env.constants.toList do
    unless roots.any (fun p => p.isPrefixOf n) do continue
    if ci.isAxiom then throwError "example declares an axiom {n}"
    unless ci.isTheorem && !n.isInternal do continue
    names := names.push n
  for n in names.qsort Name.lt do
    let axs ← collectAxioms n
    for ax in axs do
      unless [`propext, `Classical.choice, `Quot.sound].contains ax do
        throwError "unexpected axiom {ax} in {n}"
    IO.println (String.intercalate "\t" (n.toString :: axs.toList.map Name.toString))
