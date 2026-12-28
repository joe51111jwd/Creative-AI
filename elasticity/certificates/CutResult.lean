module
public import LargeBeam
public import PatchConclusion
import all PatchConclusion
import all PatchData0
import all PatchData128
import all PatchData256
import all PatchData384
import all PatchData512
import all PatchData640
import all PatchData768
import all PatchData896
import all PatchData1024
import all PatchData1152
import all PatchData1280
import all PatchData1408
import all PatchData1536
import all PatchData1664
import all PatchData1792
import all PatchData1920
import all PatchData2048
import all PatchData2176
import all PatchData2304
import all PatchData2432
import all PatchData2560
import all PatchData2688
import all PatchData2816
import all PatchData2944
import all PatchData3072
import all PatchData3200
import all PatchData3328
import all PatchData3456
import all PatchData3584
import all PatchData3712
import all PatchData3840
import all PatchData3968
import all PatchData4096
import all PatchData4224
import all PatchData4352
import all PatchData4480
import all PatchData4608
import all PatchData4736
import all PatchData4864
import all PatchData4992
import all PatchData5120
import all PatchData5248
import all PatchData5376
import all PatchData5504
import all PatchData5632
import all PatchData5760
import all PatchData5888
import all PatchData6016
import all PatchData6144
import all PatchData6272
import all PatchData6400
import all PatchData6528
import all PatchData6656
import all PatchData6784
import all PatchData6912
import all PatchData7040
import all PatchData7168
import all PatchData7296
import all PatchData7424
import all PatchData7552
import all PatchData7680
import all PatchData7808
import all PatchData7936
import all PatchData8064
import all PatchData8192
import all PatchData8320
import all PatchData8448
import all PatchData8576
import all PatchData8704
import all PatchData8832
import all PatchData8960
import all PatchData9088

/-!
Postprocess the entire archived selection after 'scripts.patch_margins'.
The private imports give kernel reduction access to every generated row.
-/
public section
noncomputable section
open PatchResults LocalEdit CutMargins

namespace BeamCert.Large

set_option maxRecDepth 65536
set_option maxHeartbeats 64000000

theorem constants_correct : allCuts.all (fun s => numbers s.control) = true := by
  decide +kernel

/-- Only five identities for each trial field remain to identify the recorded
data. The grid, removal pattern, forces, point probes, support, stability,
stress estimate, caps and comparisons are all fixed or derived here. -/
theorem ranked (v : ℕ → g.Field)
    (trials : ∀ s ∈ allCuts, Trial s.selection.id (v s.selection.id) s.control) :
    (∀ s ∈ allCuts, output s.selection.id s.control) ∧ Optimal :=
  from_summaries (goal := goal) (by rfl) (by rfl) (by rfl) (by rfl)
    checkedAll (List.all_eq_true.mp constants_correct) v trials

#print axioms constants_correct
#print axioms ranked

end BeamCert.Large
