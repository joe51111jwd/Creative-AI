module

public import LocalEdit.RoundedData

/-! Check assembled forces, primal and dual work, cross terms and radii. -/
@[expose] public section
namespace LocalEdit.Beam.Broken.Witnesses

set_option maxRecDepth 65536
set_option maxHeartbeats 64000000

theorem positive : 0 < D := by decide +kernel

theorem balance0 : (board.dual w0.y).balanced D load = true := by decide +kernel
theorem lo00 : Lower board D load load w0 w0 = L00 := by decide +kernel
theorem hi00 : Upper board w0 w0 = U00 := by decide +kernel
theorem balance1 : (board.dual w1.y).balanced D tip = true := by decide +kernel
theorem lo01 : Lower board D load tip w0 w1 = L01 := by decide +kernel
theorem hi01 : Upper board w0 w1 = U01 := by decide +kernel
theorem lo11 : Lower board D tip tip w1 w1 = L11 := by decide +kernel
theorem hi11 : Upper board w1 w1 = U11 := by decide +kernel
theorem balance2 : (board.dual w2.y).balanced D middle = true := by decide +kernel
theorem lo02 : Lower board D load middle w0 w2 = L02 := by decide +kernel
theorem hi02 : Upper board w0 w2 = U02 := by decide +kernel
theorem lo22 : Lower board D middle middle w2 w2 = L22 := by decide +kernel
theorem hi22 : Upper board w2 w2 = U22 := by decide +kernel

theorem tip_radius : 0 ≤ tipRadius ∧ (U00-L00)*(U11-L11) ≤ tipRadius^2 := by decide +kernel
theorem mid_radius : 0 ≤ midRadius ∧ (U00-L00)*(U22-L22) ≤ midRadius^2 := by decide +kernel

end LocalEdit.Beam.Broken.Witnesses
