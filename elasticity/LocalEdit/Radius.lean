module

public import LocalEdit.Condensation
import Mathlib.Tactic.Linarith

/-!
A certificate for a small real solve. An arbitrary matrix R, candidate x
and component radii r are admitted only after both residual inequalities
have been checked. No conditioning bound for the full model is required.
The argument also works when no local degrees of freedom remain.
-/
@[expose] public section
noncomputable section
open Matrix
namespace LocalEdit.Radius
variable {N M : Type*} [Fintype N]

def spread (row r : N → ℝ) : ℝ := ∑ j, |row j| * r j

def radius (A : Matrix M N ℝ) (r : N → ℝ) : M → ℝ := fun i => spread (A i) r

def Near (x c r : N → ℝ) := ∀ i, |x i - c i| ≤ r i

theorem weighted (row : N → ℝ) {v r : N → ℝ} (h : ∀ j, |v j| ≤ r j) :
    |row ⬝ᵥ v| ≤ spread row r := by
  refine (Finset.abs_sum_le_sum_abs _ _).trans ?_
  exact Finset.sum_le_sum fun i _ => by
    rw [abs_mul]
    exact mul_le_mul_of_nonneg_left (h i) (abs_nonneg _)

theorem linear (row : N → ℝ) {v c r : N → ℝ} (h : Near v c r) :
    |row ⬝ᵥ v - row ⬝ᵥ c| ≤ spread row r := by
  rw [← dotProduct_sub]
  exact weighted _ h

theorem mapped (A : Matrix M N ℝ) {v c r : N → ℝ} (h : Near v c r) :
    Near (A *ᵥ v) (A *ᵥ c) (radius A r) := fun i => linear (A i) h

def contracts (H : Matrix N N ℝ) : Prop := ∀ i, ∑ j, |H i j| < 1

theorem error_bound {H : Matrix N N ℝ} {b e r : N → ℝ} (h : contracts H)
    (step : H *ᵥ e + b = e) (ok : ∀ i, spread (H i) r + |b i| ≤ r i) :
    ∀ i, |e i| ≤ r i := by
  intro k
  by_contra! bad
  obtain ⟨i,_,hi⟩ := Finset.exists_max_image (Finset.univ : Finset N)
    (fun j => |e j| - r j) ⟨k,Finset.mem_univ k⟩
  let t := |e i| - r i
  have ht : 0 < t := lt_of_lt_of_le (sub_pos.mpr bad) (hi k (Finset.mem_univ k))
  have hh : ∀ j, |e j| ≤ r j + t := by
    intro j
    exact (sub_le_iff_le_add'.mp (hi j (Finset.mem_univ j)))
  have g := weighted (H i) hh
  unfold spread at g
  simp only [mul_add,Finset.sum_add_distrib,← Finset.sum_mul] at g
  have strict := mul_lt_mul_of_pos_right (h i) ht
  have eq : H i ⬝ᵥ e + b i = e i := congrFun step i
  have u := abs_add_le (H i ⬝ᵥ e) (b i)
  rw [eq] at u
  have p := ok i
  unfold spread at p
  have te : t = |e i| - r i := rfl
  linarith only [g,strict,u,p,te]

variable [DecidableEq N]

def defect (A R : Matrix N N ℝ) := 1 - R*A

def Valid (A R : Matrix N N ℝ) (f c r : N → ℝ) :=
  contracts (defect A R) ∧
  ∀ i, spread (defect A R i) r + |(R *ᵥ (f-A *ᵥ c)) i| ≤ r i

theorem defect_action (A R : Matrix N N ℝ) (v : N → ℝ) :
    defect A R *ᵥ v = v - R *ᵥ (A *ᵥ v) := by
  rw [defect,sub_mulVec,one_mulVec,mulVec_mulVec]

theorem isUnit {A R : Matrix N N ℝ} (h : contracts (defect A R)) : IsUnit A := by
  apply Matrix.mulVec_injective_iff_isUnit.mp
  intro x y eq
  have step : defect A R *ᵥ (x-y) + 0 = x-y := by
    rw [defect_action,mulVec_sub,eq,sub_self,mulVec_zero,sub_zero,add_zero]
  have hb := error_bound (r:=0) h step (by simp [spread])
  funext i
  exact sub_eq_zero.mp (abs_nonpos_iff.mp (hb i))

theorem enclosure {A R : Matrix N N ℝ} {f c r : N → ℝ}
    (valid : Valid A R f c r) :
    IsUnit A ∧ Near (A⁻¹ *ᵥ f) c r := by
  have hu := isUnit valid.1
  have hs : A *ᵥ (A⁻¹ *ᵥ f) = f := (solve_iff hu _ _).mpr rfl
  have step : defect A R *ᵥ (A⁻¹ *ᵥ f-c) + R *ᵥ (f-A *ᵥ c) = A⁻¹ *ᵥ f-c := by
    rw [defect_action,mulVec_sub,hs,sub_add_cancel]
  exact ⟨hu,error_bound valid.1 step valid.2⟩

end LocalEdit.Radius
