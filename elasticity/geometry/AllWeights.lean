import Prepared
import Sharp
import Lean.Util.CollectAxioms

/-! Permanent theorems for diagonal response bounds and the prepared example. -/
open Lean

run_cmd do
  let env ← getEnv
  let mut names := #[]
  for (n,ci) in env.constants.toList do
    unless n.getRoot == `BeamCert do continue
    if ci.isAxiom then throwError "local axiom {n}"
    unless ci.isTheorem && !n.isInternal do continue
    let some idx := env.getModuleIdxFor? n | continue
    let mod := env.header.moduleNames[idx.toNat]!
    unless [`Lower,`Forces,`Diagonal,`Sharp,`Repair,`Weights,`Prepared].contains mod do continue
    names := names.push n
  for n in names.qsort Name.lt do
    let axs ← collectAxioms n
    for ax in axs do
      unless [`propext, `Classical.choice, `Quot.sound].contains ax do
        throwError "unexpected axiom {ax} in {n}"
    IO.println (String.intercalate "\t" (n.toString :: axs.toList.map Name.toString))
