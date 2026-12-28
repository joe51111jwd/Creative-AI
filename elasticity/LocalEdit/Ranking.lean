module

public import LocalEdit.Tables
public import LocalEdit.RankData
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.NormNum

/-! Exact field checks for the two minimizing choices, the runner-up
and the mean operator used to rule out a shared trial line. -/
@[expose] public section
namespace LocalEdit.Beam.Cert
open LocalEdit.Trial
set_option maxRecDepth 65536
set_option maxHeartbeats 64000000

theorem first_ok : valid (model winner₁) load best = true := by decide +kernel
theorem second_ok : valid (model winner₂) load best = true := by decide +kernel
theorem third_ok : valid (model Beam.next) load third = true := by decide +kernel

theorem verified_ranking : Ranking := by
  exact rank_of first_ok second_ok third_ok (by decide +kernel) (by decide +kernel)
    (cover_sound all_covered profile0 profile1)

def left : Choice := (3,0,4,1)
def right : Choice := (3,1,4,2)

theorem pair_ok :
    valid (.join (model left) (model right)) (scale 2 load) paired = true := by
  decide +kernel

theorem pair_ub : C paired.u < 676/1000 := by
  have e := endpoints_sound (x:=paired) (l:=0) (h:=676000000000000) (by decide +kernel)
  norm_num [places] at e
  linarith only [e.2]

end LocalEdit.Beam.Cert
