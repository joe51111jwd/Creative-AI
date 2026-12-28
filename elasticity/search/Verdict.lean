module
public import Switch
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

theorem decisions : verified samples = true := by decide +kernel

/-- No algebraic properties of the stiffness, displacement or measured
outputs are additional hypotheses of this optimization result. -/
theorem verified_minimum : Complete samples ∧ Optimum samples :=
  ⟨walk1024, solve walk1024 decisions⟩

theorem positions : (samples[690]?).map Input.design = some selected ∧
    (samples[366]?).map Input.design = some loose := by
  have h : (samples[690]?).map Input.design = some sample690.design ∧
      (samples[366]?).map Input.design = some sample366.design := by
    constructor <;> rfl
  have h₁ : sample690.design = selected := funext (by decide +kernel)
  have h₂ : sample366.design = loose := funext (by decide +kernel)
  rwa [h₁,h₂] at h

theorem limit_change : Exchange samples := by
  apply Choice.transitions (pivot := sample366.adjoint.tip.y) walk1024 verified_minimum.2
  decide +kernel

#print axioms decisions
#print axioms positions
#print axioms limit_change
#print axioms verified_minimum
end BeamCert.Walk.Run
