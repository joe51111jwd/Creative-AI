module

public import LocalEdit.LoadData

/-! Seven extra energy tables suffice for all 1,293 non-leading choices. -/
@[expose] public section
namespace LocalEdit.Robust
open Beam Beam.Cert

set_option maxRecDepth 65536
set_option maxHeartbeats 64000000

theorem y0 : tabTip.valid guessTip := by decide +kernel
theorem z0 : tabMid.valid guessMid := by decide +kernel
theorem yz : tabTM.valid (guessTip+guessMid) := by decide +kernel
theorem ty0 : tabT0.valid (x0+guessTip) := by decide +kernel
theorem tz0 : tabM0.valid (x0+guessMid) := by decide +kernel
theorem ty1 : tabT1.valid (x1+guessTip) := by decide +kernel
theorem tz1 : tabM1.valid (x1+guessMid) := by decide +kernel

theorem checked0 : six0.Checked := ⟨profile0,y0,z0,ty0,tz0,yz⟩
theorem checked1 : six1.Checked := ⟨profile1,y0,z0,ty1,tz1,yz⟩

end LocalEdit.Robust
