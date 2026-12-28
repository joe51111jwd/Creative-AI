module
public import Frontier
public import Verdict
import Mathlib.Tactic.NormNum
public import WalkRun
import all WalkRun
import all WalkBatch0
import all WalkBatch16
import all WalkBatch32
import all WalkBatch48
import all WalkBatch64
import all WalkBatch80
import all WalkBatch96
import all WalkBatch112
import all WalkBatch128
import all WalkBatch144
import all WalkBatch160
import all WalkBatch176
import all WalkBatch192
import all WalkBatch208
import all WalkBatch224
import all WalkBatch240
import all WalkBatch256
import all WalkBatch272
import all WalkBatch288
import all WalkBatch304
import all WalkBatch320
import all WalkBatch336
import all WalkBatch352
import all WalkBatch368
import all WalkBatch384
import all WalkBatch400
import all WalkBatch416
import all WalkBatch432
import all WalkBatch448
import all WalkBatch464
import all WalkBatch480
import all WalkBatch496
import all WalkBatch512
import all WalkBatch528
import all WalkBatch544
import all WalkBatch560
import all WalkBatch576
import all WalkBatch592
import all WalkBatch608
import all WalkBatch624
import all WalkBatch640
import all WalkBatch656
import all WalkBatch672
import all WalkBatch688
import all WalkBatch704
import all WalkBatch720
import all WalkBatch736
import all WalkBatch752
import all WalkBatch768
import all WalkBatch784
import all WalkBatch800
import all WalkBatch816
import all WalkBatch832
import all WalkBatch848
import all WalkBatch864
import all WalkBatch880
import all WalkBatch896
import all WalkBatch912
import all WalkBatch928
import all WalkBatch944
import all WalkBatch960
import all WalkBatch976
import all WalkBatch992
import all WalkBatch1008

public section
noncomputable section
namespace BeamCert.Walk.Run
open Choice

set_option maxRecDepth 65536
set_option maxHeartbeats 64000000

theorem exhaustion : exhaustive samples = true := by decide +kernel

theorem actual_positions :
    (samples[372]?).map Input.design = some strictest ∧
    (samples[690]?).map Input.design = some selected ∧
    (samples[370]?).map Input.design = some fourth ∧
    (samples[366]?).map Input.design = some loose := by
  have h : (samples[372]?).map Input.design = some sample372.design ∧
      (samples[370]?).map Input.design = some sample370.design := by
    constructor <;> rfl
  have h₁ : sample372.design = strictest := funext (by decide +kernel)
  have h₂ : sample370.design = fourth := funext (by decide +kernel)
  rw [h₁,h₂] at h
  exact ⟨h.1,positions.1,h.2,positions.2⟩

def Enclosed (p : Design) (n : ℤ) :=
    (n:ℝ)/100000000 < cap p ∧ cap p < ((n:ℝ)+1)/100000000

/-- Complete decision for all real tip limits. Each cap belongs to an
open interval of length 10⁻⁸. The exact cut points use the field. -/
theorem three_winners : Frontier samples ∧
    Enclosed strictest 14439170 ∧ Enclosed selected 14477963 ∧
    Enclosed fourth 14617205 ∧ Enclosed loose 14779499 := by
  have p := info walk1024 sample372 372 (by rfl) strictest (by decide +kernel)
    (by decide +kernel) (by decide +kernel) 14439170 (by decide +kernel) (by decide +kernel)
  have q := info walk1024 sample690 690 (by rfl) selected (by decide +kernel)
    (by decide +kernel) (by decide +kernel) 14477963 (by decide +kernel) (by decide +kernel)
  have r := info walk1024 sample370 370 (by rfl) fourth (by decide +kernel)
    (by decide +kernel) (by decide +kernel) 14617205 (by decide +kernel) (by decide +kernel)
  have s := info walk1024 sample366 366 (by rfl) loose (by decide +kernel)
    (by decide +kernel) (by decide +kernel) 14779499 (by decide +kernel) (by decide +kernel)
  refine ⟨finish walk1024 exhaustion limit_change p.1 q.1 r.1 s.1 ?_ ?_ ?_,p.2,q.2,r.2,s.2⟩
  · exact p.2.2.trans (lt_trans (by norm_num) q.2.1)
  · exact q.2.2.trans (lt_trans (by norm_num) r.2.1)
  · exact r.2.2.trans (lt_trans (by norm_num) s.2.1)

#print axioms exhaustion
#print axioms actual_positions
#print axioms three_winners
end BeamCert.Walk.Run
