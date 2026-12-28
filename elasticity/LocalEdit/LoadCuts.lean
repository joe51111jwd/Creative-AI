module

public import LocalEdit.LoadData

/-! One test for each of the 6⁴ discrete choices. -/
@[expose] public section
namespace LocalEdit.Robust
open Beam

set_option maxRecDepth 65536
set_option maxHeartbeats 64000000

theorem allCuts : checkAll (pass six0 six1 bestLoad.force bestDen) := by
  decide +kernel

theorem change_inc : change.increasing := by decide +kernel

theorem left_sign : 0 < change.diagonal 8079315485070909 (10^18) := by decide +kernel
theorem right_sign : change.diagonal 8079315485070910 (10^18) < 0 := by decide +kernel

end LocalEdit.Robust
