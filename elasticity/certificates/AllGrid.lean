import Walk
import Switch
import Affine
import Bending
import LargeBeam
import Lean.Util.CollectAxioms

/-! The permanent structured-grid results. The numerical instantiations
    CutResult and the generated walk are checked separately. -/
open Lean

run_cmd do
  let env ← getEnv
  let mut names := #[]
  for (n,ci) in env.constants.toList do
    unless n.getRoot == `BeamCert do continue
    if ci.isAxiom then throwError "local axiom {n}"
    unless ci.isTheorem && !n.isInternal do continue
    names := names.push n
  for n in names.qsort Name.lt do
    let axs ← collectAxioms n
    for ax in axs do
      unless [`propext, `Classical.choice, `Quot.sound].contains ax do
        throwError "unexpected axiom {ax} in {n}"
    IO.println (String.intercalate "\t" (n.toString :: axs.toList.map Name.toString))
