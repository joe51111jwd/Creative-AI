import LocalEdit
import Lean.Util.CollectAxioms

/-! List public theorem constants and all reachable axioms. -/
open Lean

run_cmd do
  let env ← getEnv
  let roots := [`LocalEdit, `VerifiedEdit, `EditGoals]
  let mut names := #[]
  for (n,ci) in env.constants.toList do
    unless roots.contains n.getRoot do continue
    if ci.isAxiom then throwError "project declares an axiom {n}"
    unless ci.isTheorem && !n.isInternal do continue
    names := names.push n
  for n in names.qsort Name.lt do
    let axs ← collectAxioms n
    for ax in axs do
      unless [`propext, `Classical.choice, `Quot.sound].contains ax do
        throwError "unexpected axiom {ax} in {n}"
    IO.println (String.intercalate "\t" (n.toString :: axs.toList.map Name.toString))
