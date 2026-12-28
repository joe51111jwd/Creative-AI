module

public import LocalEdit.VectorCuts
import Mathlib.Tactic.FinCases
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Ring
import Mathlib.Tactic.NormNum

/-!
An axial resultant acting at a corner is eccentric. The uniform column
needs a bending trial, whose transverse displacements are quadratic in
the distance j from the supported end. The stress repeats exactly.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Solid
open Column Pressure
set_option maxHeartbeats 1200000

def pattern (j : ℝ) : Section :=
  let a := (-90*j-132*j*(j-1))/573
  let b := (-126*j-162*j*(j-1))/573
  let c := 2+387*j/573
  ![(a,a,a+(6*j-2)/573),(b,b-6*j/573,b-2/573),(c,c-264*j/573,c-324*j/573)]

def P0 : Tensor := ![0,-4/191,-774/191,-2/191,-198/191,-174/191]
def P1 : Tensor := ![0,8/191,-246/191,4/191,72/191,90/191]
def P2 : Tensor := ![0,-4/191,-126/191,-2/191,126/191,84/191]
def PC : Tensor := ![0,-4/191,-12,-2/191,0,0]
def H : Tensor := ![94/191,122/191,0,82/191,0,0]
def D : Tensor := ![0,-4/191,0,-2/191,0,0]

theorem periodA (j : ℝ) : sa 1 (pattern (j+1)) (pattern j) = P0 := by
  funext i
  fin_cases i <;> simp [sa,gradA,g₀,eng,hooke,stress,P0,pattern] <;> ring

theorem periodB (j : ℝ) : sb 1 (pattern (j+1)) (pattern j) = P1 := by
  funext i
  fin_cases i <;> simp [sb,gradB,g₁,eng,hooke,stress,P1,pattern] <;> ring

theorem periodC (j : ℝ) : sc 1 1 (pattern (j+1)) (pattern j) = P2 := by
  funext i
  fin_cases i <;> simp [sc,gradC,g₂,eng,hooke,stress,P2,pattern] <;> ring

theorem periodEnd : endS (-1) (pattern 0) = PC := by
  funext i
  fin_cases i <;> norm_num [endS,gradEnd,eng,hooke,stress,PC,pattern]

def side (x : Section) : ℝ :=
  (88*(x 0).1-47*(x 0).2.1-41*(x 0).2.2+
   102*(x 1).1-41*(x 1).2.1-61*(x 1).2.2)/573

def front (x : Section) := (x 2).1 + side x

theorem one_layer (j : ℝ) (x y : Section) :
    layer 1 1 (pattern (j+1)) (pattern j) x y = front x - front y := by
  rw [layer,periodA,periodB,periodC]
  simp [pair,P0,P1,P2,sa,sb,sc,stress,hooke,eng,gradA,gradB,gradC,g₀,g₁,g₂,front,side]
  ring

theorem one_cost (j : ℝ) :
    layer 1 1 (pattern (j+1)) (pattern j) (pattern (j+1)) (pattern j) = 129/191 := by
  rw [layer,periodA,periodB,periodC]
  norm_num [pair,P0,P1,P2]

theorem end_cost : energy 1 PC = 4 + 24/(36*191^2) := by norm_num [energy,pair,PC]

theorem end_pair (x : Section) :
    pair 1 PC (endS (-1) x) = 2*(x 2).1 + pair 1 D (endS (-1) x) := by
  simp [pair,PC,D,endS,stress,hooke,eng,gradEnd]
  ring

theorem first_fix (x y : Section) : pair 1 H (sa 1 x y) = -side x := by
  simp [H,pair,sa,gradA,g₀,eng,stress,hooke,side]
  ring

theorem last_fix (x y : Section) : pair 1 H (sc 1 1 x y) = -side y := by
  simp [H,pair,sc,gradC,g₂,eng,stress,hooke,side]
  ring

def G : ℝ := 74360/(36*191^2)

theorem correction_cost : energy 1 H + energy 1 H + energy 1 D = G := by
  norm_num [energy,pair,H,D,G]

theorem period_vm : vm2 P0 ≤ 23 ∧ vm2 P1 ≤ 23 ∧ vm2 P2 ≤ 23 ∧ vm2 PC ≤ 144 := by
  norm_num [vm2,P0,P1,P2,PC]

variable {n : ℕ}

def trial (n : ℕ) : Motion n := ⟨fun j => pattern ((n:ℝ)-j.val),by
  change restraints (pattern ((n:ℝ)-n))
  simp [restraints,pattern]⟩

theorem far_trial : far (trial n) = pattern 0 := by simp [far,trial]

theorem along (i : Fin n) :
    ∃ j : ℝ, (trial n).val i.castSucc = pattern (j+1) ∧ (trial n).val i.succ = pattern j := by
  refine ⟨(n:ℝ)-i.val-1,?_,?_⟩ <;> simp [trial]
  congr 1
  ring

def tariff (n : ℕ) : ℝ := 4 + 129*n/191

theorem trial_load : applied n (trial n) = tariff n := by
  change axialStart (trial n) + axialEnd (trial n) = _
  rw [axialEnd,far_trial]
  simp [axialStart,trial,pattern,tariff]
  ring

theorem total_cost : bil (Nominal.unit n) (trial n) (trial n) =
    tariff n + 24/(36*191^2) := by
  have ht (i : Fin n) : layerB (Nominal.unit n) (trial n) (trial n) i = 129/191 := by
    obtain ⟨j,ha,hb⟩ := along i
    rw [layerB,ha,hb]
    exact one_cost j
  have he : rightPair (trial n) (trial n) = 4 + 24/(36*191^2) := by
    rw [rightPair,far_trial,periodEnd]
    exact end_cost
  simp only [bil,he,ht,Finset.sum_const,Finset.card_univ,Fintype.card_fin,nsmul_eq_mul,tariff]
  ring

end LocalEdit.Solid
