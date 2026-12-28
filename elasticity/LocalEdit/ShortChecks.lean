module

public import LocalEdit.Tables
public import LocalEdit.Complementary

/-!
Integer checks of a complementary witness, a conforming trial on the
same candidate and a strict separation from the most competitive rival.
This module imports no multi-hole equilibrium witness.
-/
@[expose] public section
namespace LocalEdit.Beam.Cert
open LocalEdit.Trial LocalEdit.Witness

noncomputable def recovery : Plan :=
  .pair (.field common commonNum) (.pair
    (.pair (.field (cube 0 3) aNum) (.field (cube 5 0) bNum))
    (.pair (.field (cube 12 4) cNum) (.field (cube 29 2) dNum)))

theorem recovery_body : recovery.body = model winner₁ := rfl

set_option maxRecDepth 65536
set_option maxHeartbeats 64000000

theorem dual_balanced : recovery.balanced dualDen load = true := by decide +kernel

theorem dual_small : 10^8 * recovery.effort < 67670936 * 60 * dualDen^2 := by
  decide +kernel

theorem primal_large : 67670899 * 60 * dualDen^2 <
    10^8 * (2 * dualDen * dot commonNum load - cost commonNum (model winner₁)) := by
  decide +kernel

theorem competitor : 67674557 * 60 * denom^2 < 10^8 * data0.value Beam.next := by
  decide +kernel

end LocalEdit.Beam.Cert
