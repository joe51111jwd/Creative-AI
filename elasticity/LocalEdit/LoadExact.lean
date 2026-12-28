module

public import LocalEdit.LoadData

/-! Three exact force balances for each of the two competing operators. -/
@[expose] public section
namespace LocalEdit.Robust
open Beam Beam.Broken Trial

set_option maxRecDepth 65536
set_option maxHeartbeats 64000000

theorem best_pos : 0 < bestDen := by decide +kernel
theorem next_pos : 0 < nextDen := by decide +kernel
theorem best_valid : bestLoad.solves winner₁ bestDen :=
  ⟨by decide +kernel,by decide +kernel,by decide +kernel⟩
theorem next_valid : nextLoad.solves Beam.next nextDen :=
  ⟨by decide +kernel,by decide +kernel,by decide +kernel⟩
theorem change_eq : nextLoad.force.delta bestLoad.force bestDen nextDen = change := by
  decide +kernel

end LocalEdit.Robust
