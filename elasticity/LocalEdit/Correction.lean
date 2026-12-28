module

public import LocalEdit.Signed
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring

/-!
One residual update improves every local coordinate radius and remains a
valid certificate. The new box lies inside the old one. Iteration converges
at the defect's maximum absolute row sum in exact arithmetic.
-/
@[expose] public section
noncomputable section
open Matrix
namespace LocalEdit.Correction
open Radius

variable {N : Type*} [Fintype N] [DecidableEq N]
variable {A R : Matrix N N ℝ} {f v ρ : N → ℝ}

def step (A R : Matrix N N ℝ) (f v : N → ℝ) := v + R *ᵥ (f - A *ᵥ v)

def shrink (A R : Matrix N N ℝ) (ρ : N → ℝ) := radius (defect A R) ρ

theorem step_error (A R : Matrix N N ℝ) (f v : N → ℝ) :
    R *ᵥ (f - A *ᵥ step A R f v) = defect A R *ᵥ (R *ᵥ (f - A *ᵥ v)) := by
  rw [step,mulVec_add,← sub_sub,mulVec_sub R (f - _),defect_action]

theorem remains_valid (ok : Valid A R f v ρ) :
    Valid A R f (step A R f v) (shrink A R ρ) := by
  refine ⟨ok.1,?_⟩
  intro i
  rw [step_error]
  let b := R *ᵥ (f - A *ᵥ v)
  have h : |(defect A R) i ⬝ᵥ b| ≤ spread ((defect A R) i) (fun j => |b j|) :=
    weighted _ (fun _ => le_rfl)
  refine (add_le_add le_rfl h).trans ?_
  unfold spread
  rw [← Finset.sum_add_distrib]
  refine Finset.sum_le_sum (fun j _ => ?_)
  rw [← mul_add]
  exact mul_le_mul_of_nonneg_left (ok.2 j) (abs_nonneg _)

theorem nested (ok : Valid A R f v ρ) {x : N → ℝ}
    (inside : Near x (step A R f v) (shrink A R ρ)) : Near x v ρ := by
  intro i
  have hi := inside i
  let b := R *ᵥ (f - A *ᵥ v)
  have ht : |x i - v i| ≤ |x i - step A R f v i| + |b i| := by
    have add : x i - v i = (x i - step A R f v i) + b i := by
      simp only [step,b,Pi.add_apply]
      ring
    rw [add]
    exact abs_add_le _ _
  exact ht.trans ((add_le_add hi le_rfl).trans (ok.2 i))

theorem smaller (ok : Valid A R f v ρ) (i : N) : shrink A R ρ i ≤ ρ i :=
  (le_add_of_nonneg_right (abs_nonneg _)).trans (ok.2 i)

theorem nonneg (ok : Valid A R f v ρ) (i : N) : 0 ≤ ρ i :=
  (abs_nonneg _).trans ((enclosure ok).2 i)

/-- No nonempty-index hypothesis is needed, including for t = 0. -/
theorem iterate_valid (ok : Valid A R f v ρ) (t : ℕ) :
    Valid A R f ((step A R f)^[t] v) ((shrink A R)^[t] ρ) := by
  induction t with
  | zero => exact ok
  | succ t ih =>
    rw [Function.iterate_succ_apply', Function.iterate_succ_apply']
    exact remains_valid ih

theorem geometric {q b : ℝ} (h : ∀ i, ∑ j, |defect A R i j| ≤ q)
    (hq : 0 ≤ q) (hb : 0 ≤ b) (hρ : ∀ i, ρ i ≤ b) (t : ℕ) :
    ∀ i, (shrink A R)^[t] ρ i ≤ q^t * b := by
  induction t with
  | zero => simpa using hρ
  | succ t ih =>
    intro i
    rw [Function.iterate_succ_apply']
    have hg : ∑ j, |defect A R i j| * ((shrink A R)^[t] ρ j) ≤
        ∑ j, |defect A R i j| * (q^t * b) :=
      Finset.sum_le_sum fun j _ => mul_le_mul_of_nonneg_left (ih j) (abs_nonneg _)
    rw [← Finset.sum_mul] at hg
    have hh := mul_le_mul_of_nonneg_right (h i)
      (mul_nonneg (pow_nonneg hq t) hb)
    rw [pow_succ', mul_assoc]
    exact hg.trans hh

end LocalEdit.Correction
