module

public import LocalEdit.Taylor
public import LocalEdit.Stress
import Mathlib.Tactic.Abel
import Mathlib.Tactic.FieldSimp
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Ring

/-!
A single removed stiffness and two conforming corrections.

* Global vectors have index type N. The exterior stiffness A acts on them.
* Patch vectors have index type I. R restricts to the patch, whose retained
  stiffness P may have rigid modes. The intact patch stiffness is P + D.
* d and b are global trials with zero exterior energy. Their patch values
  are R d and R b. The Neumann trial z is local, with no trace matching
  required. The shift s is (R d + z)/2 inside the patch and zero outside.
* F is the patch right-hand side D R v. The adjoint load splits into the
  old exterior load gE and p = g₀ - D R y. The new patch gradient gm must
  correspond to the chosen shifted field R v + s, also for inexact z.

The loads gE, g₀ and gm are quarter-gradients of the fourth moment.
Use free coordinates throughout, deleting clamped coordinates from the
patch too. Pins for rigid modes affect only the residual check.
The residual formulas are algebraic. A small Euclidean residual alone is
insufficient for a singular or weakly connected patch. The perturbation
theorem uses bounds on the action against every energy test vector.
-/

@[expose] public section
noncomputable section
open Matrix

namespace LocalEdit.Patch

variable {N I : Type*} [Fintype N] [Fintype I]
variable {A : Matrix N N ℝ} {P D : Matrix I I ℝ} {R : Matrix I N ℝ}
variable {e d b y u v f gE : N → ℝ} {F p g₀ gm n w z q s : I → ℝ}

def assembly (A : Matrix N N ℝ) (P : Matrix I I ℝ) (R : Matrix I N ℝ) :=
  A + Rᵀ * P * R

def mid (j z : I → ℝ) : I → ℝ := (1/2 : ℝ) • (j + z)

/-- Total error energy, including the exterior. The field need not be conforming. -/
def broken (A : Matrix N N ℝ) (P : Matrix I I ℝ) (R : Matrix I N ℝ)
    (e : N → ℝ) (s : I → ℝ) : ℝ :=
  a A e e + a P (R *ᵥ e - s) (R *ᵥ e - s)

/-- First variation at the shifted field, evaluated on the broken error. -/
def target (R : Matrix I N ℝ) (e gE : N → ℝ) (gm s : I → ℝ) : ℝ :=
  gE ⬝ᵥ e + gm ⬝ᵥ (R *ᵥ e - s)

/-- Computable from patch data and restrictions of y and b. -/
def center (P : Matrix I I ℝ) (R : Matrix I N ℝ) (y b : N → ℝ) (F p s : I → ℝ) : ℝ :=
  (R *ᵥ y) ⬝ᵥ F - p ⬝ᵥ s + (F - P *ᵥ s) ⬝ᵥ (R *ᵥ b)

theorem apply_assembly (A : Matrix N N ℝ) (P : Matrix I I ℝ) (R : Matrix I N ℝ) (x : N → ℝ) :
    assembly A P R *ᵥ x = A *ᵥ x + Rᵀ *ᵥ P *ᵥ R *ᵥ x := by
  simp only [assembly, add_mulVec, ← mulVec_mulVec]

/-- Same applied force before and after the loss. -/
theorem primal_of_edit (old : assembly A (P + D) R *ᵥ v = f)
    (new : assembly A P R *ᵥ u = f) :
    assembly A P R *ᵥ (u - v) = Rᵀ *ᵥ D *ᵥ R *ᵥ v := by
  rw [mulVec_sub, new, ← old, apply_assembly, apply_assembly, add_mulVec, mulVec_add]
  abel

theorem adjoint_of_edit (adj : assembly A (P + D) R *ᵥ y = gE + Rᵀ *ᵥ g₀) :
    assembly A P R *ᵥ y = gE + Rᵀ *ᵥ (g₀ - D *ᵥ R *ᵥ y) := by
  rw [apply_assembly, add_mulVec, mulVec_add, ← add_assoc, ← apply_assembly] at adj
  rw [mulVec_sub, ← add_sub_assoc, ← adj, add_sub_cancel_right]

private theorem test (primal : assembly A P R *ᵥ e = Rᵀ *ᵥ F) (x : N → ℝ) :
    a A x e + a P (R *ᵥ x) (R *ᵥ e) = (R *ᵥ x) ⬝ᵥ F := by
  rw [apply_assembly] at primal
  have h := congrArg (fun t => x ⬝ᵥ t) primal
  simp only [dotProduct_add, dotProduct_transpose_mulVec] at h
  rw [dotProduct_comm (P *ᵥ _), dotProduct_comm F] at h
  exact h

private theorem test_supported (hA : A.PosSemidef)
    (primal : assembly A P R *ᵥ e = Rᵀ *ᵥ F) (hd : A *ᵥ d = 0) :
    a P (R *ᵥ d) (R *ᵥ e) = (R *ᵥ d) ⬝ᵥ F := by
  have h := test primal d
  rw [a_symm hA d e, show a A e d = 0 by simp [a, hd], zero_add] at h
  exact h

private theorem transfer (hA : A.PosSemidef) (hP : P.PosSemidef)
    (primal : assembly A P R *ᵥ e = Rᵀ *ᵥ F)
    (adj : assembly A P R *ᵥ y = gE + Rᵀ *ᵥ p) :
    gE ⬝ᵥ e = (R *ᵥ y) ⬝ᵥ F - p ⬝ᵥ (R *ᵥ e) := by
  rw [apply_assembly] at adj
  have h := congrArg (fun t => e ⬝ᵥ t) adj
  simp only [dotProduct_add, dotProduct_transpose_mulVec] at h
  rw [dotProduct_comm (P *ᵥ _), dotProduct_comm e gE] at h
  have k := test primal y
  rw [a_symm hA y e, a_symm hP (R *ᵥ y) (R *ᵥ e)] at k
  unfold a at k
  linarith only [h, k]

/-- The primal midpoint identity with an explicit defect for an arbitrary
local field z. It also holds when z fails the Neumann equation. -/
theorem energy_defect (hA : A.PosSemidef) (hP : P.PosSemidef)
    (primal : assembly A P R *ᵥ e = Rᵀ *ᵥ F) (hd : A *ᵥ d = 0) (z : I → ℝ) :
    broken A P R e (mid (R *ᵥ d) z) =
      a P (z - R *ᵥ d) (z - R *ᵥ d) / 4 +
      (R *ᵥ e - R *ᵥ d) ⬝ᵥ (F - P *ᵥ z) := by
  have he := test primal e
  have hj := test_supported hA primal hd
  have hxj := a_symm hP (R *ᵥ e) (R *ᵥ d)
  have hxz := a_symm hP (R *ᵥ e) z
  have hjz := a_symm hP (R *ᵥ d) z
  unfold broken
  unfold a at he hj hxj hxz hjz ⊢
  simp only [mid, mulVec_sub, mulVec_smul, mulVec_add, sub_dotProduct, smul_dotProduct,
    add_dotProduct, dotProduct_sub, dotProduct_smul, dotProduct_add, smul_eq_mul]
  linarith only [he, hj, hxj, hxz, hjz]

/-- Exact squared distance to the broken midpoint. No optimality condition
on d, matching condition on n or invertibility of P is required. -/
theorem energy_identity (hA : A.PosSemidef) (hP : P.PosSemidef)
    (primal : assembly A P R *ᵥ e = Rᵀ *ᵥ F) (hd : A *ᵥ d = 0) (hn : P *ᵥ n = F) :
    broken A P R e (mid (R *ᵥ d) n) = a P (n - R *ᵥ d) (n - R *ᵥ d) / 4 := by
  rw [energy_defect hA hP primal hd, hn, sub_self, dotProduct_zero, add_zero]

/-- A correction b with zero exterior energy transfers the unknown e into
the broken error. This holds for any shift s and patch gradient gm. -/
theorem variation_defect (hA : A.PosSemidef) (hP : P.PosSemidef)
    (primal : assembly A P R *ᵥ e = Rᵀ *ᵥ F)
    (adj : assembly A P R *ᵥ y = gE + Rᵀ *ᵥ p)
    (hb : A *ᵥ b = 0) (gm s : I → ℝ) :
    target R e gE gm s - center P R y b F p s =
      (R *ᵥ e - s) ⬝ᵥ (gm - p - P *ᵥ R *ᵥ b) := by
  have hc := test_supported hA primal hb
  have hxc := a_symm hP (R *ᵥ e) (R *ᵥ b)
  have hsc := a_symm hP s (R *ᵥ b)
  unfold a at hc hxc hsc
  rw [target, center, transfer hA hP primal adj, dotProduct_comm (_ - _) (R *ᵥ b),
    dotProduct_comm gm (R *ᵥ e - s), dotProduct_comm p s, dotProduct_comm p (R *ᵥ e)]
  simp only [dotProduct_sub, sub_dotProduct]
  linarith only [hc, hxc, hsc]

theorem variation_identity (hA : A.PosSemidef) (hP : P.PosSemidef)
    (primal : assembly A P R *ᵥ e = Rᵀ *ᵥ F)
    (adj : assembly A P R *ᵥ y = gE + Rᵀ *ᵥ p)
    (hb : A *ᵥ b = 0) (hw : P *ᵥ w = gm - p) (s : I → ℝ) :
    target R e gE gm s - center P R y b F p s =
      a P (R *ᵥ e - s) (w - R *ᵥ b) := by
  rw [variation_defect hA hP primal adj hb, a, mulVec_sub, hw]

/-- Squared radius bound for exact local Neumann solutions n and w. -/
theorem variation_sq (hA : A.PosSemidef) (hP : P.PosSemidef)
    (primal : assembly A P R *ᵥ e = Rᵀ *ᵥ F)
    (adj : assembly A P R *ᵥ y = gE + Rᵀ *ᵥ p)
    (hd : A *ᵥ d = 0) (hb : A *ᵥ b = 0) (hn : P *ᵥ n = F) (hw : P *ᵥ w = gm - p) :
    let s := mid (R *ᵥ d) n
    (target R e gE gm s - center P R y b F p s) ^ 2 ≤
      a P (n - R *ᵥ d) (n - R *ᵥ d) * a P (w - R *ᵥ b) (w - R *ᵥ b) / 4 := by
  dsimp only
  rw [variation_identity hA hP primal adj hb hw]
  apply (psd_cs hP _ _).trans
  rw [mul_div_right_comm, ← energy_identity hA hP primal hd hn]
  exact mul_le_mul_of_nonneg_right (le_add_of_nonneg_left (energy_nonneg hA e))
    (energy_nonneg hP _)

/-! ## Inexact local solves -/

def en (P : Matrix I I ℝ) (x : I → ℝ) : ℝ := Real.sqrt (a P x x)

theorem en_nonneg (P : Matrix I I ℝ) (x : I → ℝ) : 0 ≤ en P x :=
  Real.sqrt_nonneg _

theorem en_sq (hP : P.PosSemidef) (x : I → ℝ) : en P x ^ 2 = a P x x :=
  Real.sq_sqrt (energy_nonneg hP _)

private theorem cs (hP : P.PosSemidef) (x l : I → ℝ) :
    |a P x l| ≤ en P x * en P l := by
  unfold en
  rw [← Real.sqrt_mul (energy_nonneg hP x)]
  apply Real.le_sqrt_of_sq_le
  rw [sq_abs]
  exact psd_cs hP _ _

/-- A rigorous dual seminorm bound, hence also compatibility on rigid modes. -/
structure Residual (P : Matrix I I ℝ) (r : I → ℝ) (ε : ℝ) : Prop where
  nonneg : 0 ≤ ε
  bound : ∀ t, |t ⬝ᵥ r| ≤ en P t * ε

variable {ε θ : ℝ}

/-- The exact local solution gives the residual norm by the energy of the error. -/
theorem residual_of_solution (hP : P.PosSemidef) (hn : P *ᵥ n = F) (z : I → ℝ) :
    Residual P (F - P *ᵥ z) (en P (n - z)) := by
  refine ⟨en_nonneg _ _, fun t => ?_⟩
  rw [← hn, ← mulVec_sub]
  exact cs hP t (n - z)

/-- A balanced lift and energy domination suffice to certify a residual.
This option does not need an exact local displacement solve. -/
theorem residual_of_lift {J : Type*} [Fintype J] {L : Matrix J J ℝ}
    {S : Matrix J I ℝ} {x : J → ℝ} {r : I → ℝ}
    (lift : Certificate P r L S x) : Residual P r (en L x) := by
  refine ⟨en_nonneg _ _, fun t => ?_⟩
  rw [lift.balance, dotProduct_transpose_mulVec, dotProduct_comm]
  exact (cs lift.psd (S *ᵥ t) x).trans
    (mul_le_mul_of_nonneg_right (Real.sqrt_le_sqrt (lift.part t)) (en_nonneg _ _))

private theorem local_le_total (hA : A.PosSemidef)
    (P : Matrix I I ℝ) (R : Matrix I N ℝ) (e : N → ℝ) (s : I → ℝ) :
    en P (R *ᵥ e - s) ≤ Real.sqrt (broken A P R e s) :=
  Real.sqrt_le_sqrt (le_add_of_nonneg_left (energy_nonneg hA e))

private theorem residual_work {r : I → ℝ} (hr : Residual P r ε) (x j z : I → ℝ) :
    (x - j) ⬝ᵥ r ≤ (en P (x - mid j z) + en P (z - j) / 2) * ε := by
  have split : (x - j) ⬝ᵥ r =
      (x - mid j z) ⬝ᵥ r + ((z - j) ⬝ᵥ r) / 2 := by
    simp only [mid, sub_dotProduct, smul_dotProduct, add_dotProduct, smul_eq_mul]
    ring
  have h₁ := (le_abs_self _).trans (hr.bound (x - mid j z))
  have h₂ := (le_abs_self _).trans (hr.bound (z - j))
  linarith only [split, h₁, h₂]

private theorem scalar_estimate {B k ε : ℝ} (hB : 0 ≤ B) (hk : 0 ≤ k) (hε : 0 ≤ ε)
    (h : B ≤ k ^ 2 + (Real.sqrt B + k) * ε) : Real.sqrt B ≤ k + ε := by
  by_contra! hl
  have hp := mul_pos (show 0 < Real.sqrt B + k by linarith only [hl, hk, hε])
    (sub_pos.mpr hl)
  linarith only [hp, h, Real.sq_sqrt hB]

/-- A residual allowance ε enters once, without a coercivity constant.
The left side includes the exterior error. -/
theorem energy_approx (hA : A.PosSemidef) (hP : P.PosSemidef)
    (primal : assembly A P R *ᵥ e = Rᵀ *ᵥ F) (hd : A *ᵥ d = 0)
    (hε : Residual P (F - P *ᵥ z) ε) :
    Real.sqrt (broken A P R e (mid (R *ᵥ d) z)) ≤ en P (z - R *ᵥ d) / 2 + ε := by
  apply scalar_estimate (B := broken A P R e (mid (R *ᵥ d) z))
    (add_nonneg (energy_nonneg hA e) (energy_nonneg hP _))
    (div_nonneg (en_nonneg _ _) (by norm_num)) hε.nonneg
  have he := energy_defect hA hP primal hd z
  have hr := residual_work hε (R *ᵥ e) (R *ᵥ d) z
  have ht := mul_le_mul_of_nonneg_right
    (local_le_total hA P R e (mid (R *ᵥ d) z)) hε.nonneg
  linarith only [he, hr, ht, en_sq hP (z - R *ᵥ d)]

/-- An incompatible load cannot pass the residual test. -/
theorem Residual.compatible {r t : I → ℝ} (hr : Residual P r ε)
    (ht : P *ᵥ t = 0) : t ⬝ᵥ r = 0 := by
  have h := hr.bound t
  simpa [en, a, ht] using h

/-- A gauge-fixed residual check, as used by the expanding patch solver.
S contains the unpinned coordinates. One must separately prove compatibility
and a displacement bound for representatives modulo the full kernel of P.
M can include uncertainty in the right-hand side. -/
theorem residual_of_gauge {r : I → ℝ} (S : Finset I) {C M : ℝ} (hC : 0 ≤ C)
    (budget : ∑ i ∈ S, |r i| ≤ M)
    (compat : ∀ k, P *ᵥ k = 0 → k ⬝ᵥ r = 0)
    (gauge : ∀ t, ∃ x : I → ℝ, P *ᵥ (x - t) = 0 ∧ (∀ i ∉ S, x i = 0) ∧
      ∀ i ∈ S, |x i| ≤ C * en P t) : Residual P r (C * M) := by
  have hM := (Finset.sum_nonneg (fun i _ => abs_nonneg (r i))).trans budget
  refine ⟨mul_nonneg hC hM, fun t => ?_⟩
  obtain ⟨x, hk, hz, hx⟩ := gauge t
  have h := compat (x - t) hk
  rw [sub_dotProduct, sub_eq_zero] at h
  have he : t ⬝ᵥ r = ∑ i ∈ S, x i * r i := by
    rw [← h, dotProduct]
    symm
    exact Finset.sum_subset (Finset.subset_univ S) (fun i _ hi => by rw [hz i hi, zero_mul])
  rw [he]
  calc
    _ ≤ ∑ i ∈ S, |x i * r i| := Finset.abs_sum_le_sum_abs _ _
    _ ≤ ∑ i ∈ S, C * en P t * |r i| := by
      apply Finset.sum_le_sum
      intro i hi
      rw [abs_mul]
      exact mul_le_mul_of_nonneg_right (hx i hi) (abs_nonneg _)
    _ = C * en P t * ∑ i ∈ S, |r i| := by rw [Finset.mul_sum]
    _ ≤ C * en P t * M := mul_le_mul_of_nonneg_left budget (mul_nonneg hC (en_nonneg _ _))
    _ = en P t * (C * M) := by ring

private theorem dual_work (hP : P.PosSemidef) {l : I → ℝ}
    (hθ : Residual P (l - P *ᵥ q) θ) (t c : I → ℝ) :
    |t ⬝ᵥ (l - P *ᵥ c)| ≤ en P t * (en P (q - c) + θ) := by
  have split : t ⬝ᵥ (l - P *ᵥ c) =
      a P t (q - c) + t ⬝ᵥ (l - P *ᵥ q) := by
    rw [a, mulVec_sub, dotProduct_sub, dotProduct_sub, dotProduct_sub]
    ring
  rw [split, mul_add]
  exact (abs_add_le _ _).trans (add_le_add (cs hP _ _) (hθ.bound t))

/-- Both local solvers may be inexact. The center uses only the chosen
primal shift and the conforming dual trial. The approximate local dual q
and its residual certificate enter only through the uncertainty radius. -/
theorem variation_approx (hA : A.PosSemidef) (hP : P.PosSemidef)
    (primal : assembly A P R *ᵥ e = Rᵀ *ᵥ F)
    (adj : assembly A P R *ᵥ y = gE + Rᵀ *ᵥ p)
    (hd : A *ᵥ d = 0) (hb : A *ᵥ b = 0)
    (hε : Residual P (F - P *ᵥ z) ε) (hθ : Residual P (gm - p - P *ᵥ q) θ) :
    let s := mid (R *ᵥ d) z
    |target R e gE gm s - center P R y b F p s| ≤
      (en P (z - R *ᵥ d) / 2 + ε) * (en P (q - R *ᵥ b) + θ) := by
  dsimp only
  rw [variation_defect hA hP primal adj hb]
  apply (dual_work hP hθ _ (R *ᵥ b)).trans
  exact mul_le_mul_of_nonneg_right
    ((local_le_total hA P R e _).trans (energy_approx hA hP primal hd hε))
    (add_nonneg (en_nonneg _ _) hθ.nonneg)

/-- In particular, the errors n-z and w-q need only be measured modulo
rigid modes. The exact dual w here uses gm at the approximate shift. -/
theorem perturbed (hA : A.PosSemidef) (hP : P.PosSemidef)
    (primal : assembly A P R *ᵥ e = Rᵀ *ᵥ F)
    (adj : assembly A P R *ᵥ y = gE + Rᵀ *ᵥ p)
    (hd : A *ᵥ d = 0) (hb : A *ᵥ b = 0) (hn : P *ᵥ n = F) (hw : P *ᵥ w = gm - p)
    (z q : I → ℝ) :
    let s := mid (R *ᵥ d) z
    let E := en P (z - R *ᵥ d) / 2 + en P (n - z)
    Real.sqrt (broken A P R e s) ≤ E ∧
    |target R e gE gm s - center P R y b F p s| ≤
      E * (en P (q - R *ᵥ b) + en P (w - q)) := by
  have hε := residual_of_solution hP hn z
  have hθ := residual_of_solution hP hw q
  exact ⟨energy_approx hA hP primal hd hε, variation_approx hA hP primal adj hd hb hε hθ⟩

/-! ## Full statements with the original loads and solutions -/

/-- Vanishing exterior energy is enough for the support conditions. -/
theorem supported_iff (hA : A.PosSemidef) (d : N → ℝ) :
    a A d d = 0 ↔ A *ᵥ d = 0 := by
  simpa [a] using (hA.dotProduct_mulVec_zero_iff (x := d))

/-- Exact Neumann solves. The old adjoint is computed for the intact
operator. The trials d and b need only have zero exterior energy.
The unknown edited solution u occurs only in the quantities to enclose. -/
theorem single_loss (hA : A.PosSemidef) (hP : P.PosSemidef)
    (old : assembly A (P + D) R *ᵥ v = f) (new : assembly A P R *ᵥ u = f)
    (adj : assembly A (P + D) R *ᵥ y = gE + Rᵀ *ᵥ g₀)
    (hd : A *ᵥ d = 0) (hb : A *ᵥ b = 0)
    (hn : P *ᵥ n = D *ᵥ R *ᵥ v) (hw : P *ᵥ w = D *ᵥ R *ᵥ y + gm - g₀) :
    let e := u - v
    let s := mid (R *ᵥ d) n
    let H := a P (n - R *ᵥ d) (n - R *ᵥ d)
    let T := target R e gE gm s
    let C := center P R y b (D *ᵥ R *ᵥ v) (g₀ - D *ᵥ R *ᵥ y) s
    broken A P R e s = H / 4 ∧
    T - C = a P (R *ᵥ e - s) (w - R *ᵥ b) ∧
    (T - C) ^ 2 ≤ H * a P (w - R *ᵥ b) (w - R *ᵥ b) / 4 := by
  have he := primal_of_edit old new
  have hy := adjoint_of_edit adj
  have hw' : P *ᵥ w = gm - (g₀ - D *ᵥ R *ᵥ y) := by rw [hw]; abel
  exact ⟨energy_identity hA hP he hd hn, variation_identity hA hP he hy hb hw' _,
    variation_sq hA hP he hy hd hb hn hw'⟩

/-- Two certified local residuals replace the two exact local solves.
Both the shifted gradient and the computed center use z in the midpoint. -/
theorem single_loss_approx (hA : A.PosSemidef) (hP : P.PosSemidef)
    (old : assembly A (P + D) R *ᵥ v = f) (new : assembly A P R *ᵥ u = f)
    (adj : assembly A (P + D) R *ᵥ y = gE + Rᵀ *ᵥ g₀)
    (hd : A *ᵥ d = 0) (hb : A *ᵥ b = 0)
    (hε : Residual P (D *ᵥ R *ᵥ v - P *ᵥ z) ε)
    (hθ : Residual P (D *ᵥ R *ᵥ y + gm - g₀ - P *ᵥ q) θ) :
    let e := u - v
    let s := mid (R *ᵥ d) z
    let E := en P (z - R *ᵥ d) / 2 + ε
    let T := target R e gE gm s
    let C := center P R y b (D *ᵥ R *ᵥ v) (g₀ - D *ᵥ R *ᵥ y) s
    Real.sqrt (broken A P R e s) ≤ E ∧
    |T - C| ≤ E * (en P (q - R *ᵥ b) + θ) := by
  have he := primal_of_edit old new
  have hy := adjoint_of_edit adj
  rw [show D *ᵥ R *ᵥ y + gm - g₀ = gm - (g₀ - D *ᵥ R *ᵥ y) by abel] at hθ
  exact ⟨energy_approx hA hP he hd hε, variation_approx hA hP he hy hd hb hε hθ⟩

/-! ## Compliance with the same local residual allowance -/

def value (P : Matrix I I ℝ) (F x : I → ℝ) : ℝ := 2 * (x ⬝ᵥ F) - a P x x

private theorem lower_value (hA : A.PosSemidef) (hP : P.PosSemidef)
    (primal : assembly A P R *ᵥ e = Rᵀ *ᵥ F) (hd : A *ᵥ d = 0) :
    value P F (R *ᵥ d) ≤ (R *ᵥ e) ⬝ᵥ F := by
  have he := test primal e
  have hj := test_supported hA primal hd
  have hxj := a_symm hP (R *ᵥ e) (R *ᵥ d)
  have ht := energy_nonneg hP (R *ᵥ e - R *ᵥ d)
  have hh := energy_nonneg hA e
  unfold value
  unfold a at he hj hxj ht hh ⊢
  simp only [mulVec_sub, sub_dotProduct, dotProduct_sub] at ht
  linarith only [he, hj, hxj, ht, hh]

private theorem upper_value (hA : A.PosSemidef) (hP : P.PosSemidef)
    (primal : assembly A P R *ᵥ e = Rᵀ *ᵥ F)
    (hε : Residual P (F - P *ᵥ z) ε) :
    (R *ᵥ e) ⬝ᵥ F ≤ value P F z + ε^2 := by
  have young (t : I → ℝ) : 2 * (t ⬝ᵥ (F - P *ᵥ z)) ≤ a P t t + ε^2 := by
    have h := (le_abs_self _).trans (hε.bound t)
    linarith only [sq_nonneg (en P t - ε), en_sq hP t, h]
  have ht := young (R *ᵥ e - z)
  have he := test primal e
  have hxz := a_symm hP (R *ᵥ e) z
  have hh := energy_nonneg hA e
  unfold value
  unfold a at he hxz ht hh ⊢
  simp only [mulVec_sub, sub_dotProduct, dotProduct_sub] at ht
  linarith only [he, hxz, ht, hh]

/-- The upper correction is the value at the Neumann trial z plus the
squared residual allowance. The lower correction uses the conforming d. -/
theorem compliance (hA : A.PosSemidef) (hP : P.PosSemidef)
    (old : assembly A (P + D) R *ᵥ v = f) (new : assembly A P R *ᵥ u = f)
    (hd : A *ᵥ d = 0) (hε : Residual P (D *ᵥ R *ᵥ v - P *ᵥ z) ε) :
    let F := D *ᵥ R *ᵥ v
    let base := f ⬝ᵥ v + (R *ᵥ v) ⬝ᵥ F
    base + value P F (R *ᵥ d) ≤ f ⬝ᵥ u ∧
    f ⬝ᵥ u ≤ base + (value P F z + ε^2) := by
  have he := primal_of_edit old new
  have hy := adjoint_of_edit (gE := f) (g₀ := 0)
    (show assembly A (P + D) R *ᵥ v = f + Rᵀ *ᵥ 0 by simpa using old)
  have tid := transfer hA hP he hy
  rw [dotProduct_sub, zero_sub, neg_dotProduct, sub_neg_eq_add,
    dotProduct_comm (D *ᵥ R *ᵥ v)] at tid
  dsimp only
  constructor
  · linarith only [tid, lower_value hA hP he hd]
  · linarith only [tid, upper_value hA hP he hε]

/-! ## Scaling conventions for the integer implementation

The denominator B is 2^112 in Expanding.refine. Displacement fields
have scale B, stiffness applications 60 B, and quarter-gradients B³.
The identities below concern real arithmetic on those scaled quantities.
They do not assert that a particular integer implementation supplied them.
-/

def scaledCenter (B : ℝ) (Y F K G T U L : I → ℝ) : ℝ :=
  (Y ⬝ᵥ F + K ⬝ᵥ T + U ⬝ᵥ (F - L)) / (60 * B^2) - (G ⬝ᵥ T) / B^4

theorem center_scaling {B : ℝ} (hB : 0 < B) (P : Matrix I I ℝ) (R : Matrix I N ℝ)
    (y b : N → ℝ) (F k g s : I → ℝ) :
    scaledCenter B (B • (R *ᵥ y)) ((60*B) • F) ((60*B) • k) (B^3 • g)
      (B • s) (B • (R *ᵥ b)) ((60*B) • (P *ᵥ s)) =
        center P R y b F (g - k) s := by
  rw [scaledCenter, center, sub_dotProduct, dotProduct_comm (F - P *ᵥ s), ← smul_sub]
  simp only [smul_dotProduct, dotProduct_smul, smul_eq_mul]
  field_simp
  ring

theorem gap_scaling {B : ℝ} (hB : 0 < B) (P : Matrix I I ℝ) (x l : I → ℝ) :
    ((B • x - B • l) ⬝ᵥ ((60*B) • (P *ᵥ x) - (60*B) • (P *ᵥ l))) / (60*B^2) =
      a P (x - l) (x - l) := by
  rw [← smul_sub, ← smul_sub, ← mulVec_sub, smul_dotProduct, dotProduct_smul, a]
  simp only [smul_eq_mul]
  field_simp

omit [Fintype I] in
theorem dual_scaling (B : ℝ) (k g g₀ l : I → ℝ) :
    B^2 • ((60*B) • k) + (60:ℝ) • (B^3 • g - B^3 • g₀) - B^2 • ((60*B) • l) =
      (60*B^3) • (k + g - g₀ - l) := by
  funext i
  simp only [Pi.smul_apply, Pi.add_apply, Pi.sub_apply, smul_eq_mul]
  ring

private theorem dot_bound {x l : I → ℝ} {M W : ℝ} (hM : 0 ≤ M)
    (hx : ∀ i, |x i| ≤ M) (hl : ∑ i, |l i| ≤ W) : |x ⬝ᵥ l| ≤ M * W := by
  apply (Finset.abs_sum_le_sum_abs _ _).trans
  apply le_trans _ (mul_le_mul_of_nonneg_left hl hM)
  rw [Finset.mul_sum]
  apply Finset.sum_le_sum
  intro i _
  rw [abs_mul]
  exact mul_le_mul_of_nonneg_right (hx i) (abs_nonneg _)

/-- T,U,L are fixed integer trials t,b,Pt at their respective scales.
Y,F,K,G are the exact scaled y,Dv,Dy,g₀. A prime marks their approximations.
This bounds the center error before adding the product of the two gaps. -/
theorem center_error {B Y₀ ey df dk dg T₀ U₀ : ℝ} (hB : 0 < B)
    {Y F K G Y' F' K' G' : I → ℝ} (T U L : I → ℝ)
    (hY₀ : 0 ≤ Y₀) (hey : 0 ≤ ey) (hT₀ : 0 ≤ T₀) (hU₀ : 0 ≤ U₀)
    (hY : ∀ i, |Y' i| ≤ Y₀) (hdy : ∀ i, |(Y - Y') i| ≤ ey)
    (hT : ∀ i, |T i| ≤ T₀) (hU : ∀ i, |U i| ≤ U₀)
    (hdf : ∑ i, |(F - F') i| ≤ df) (hdk : ∑ i, |(K - K') i| ≤ dk)
    (hdg : ∑ i, |(G - G') i| ≤ dg) :
    |scaledCenter B Y F K G T U L - scaledCenter B Y' F' K' G' T U L| ≤
      ((Y₀ + ey)*df + ey*(∑ i, |F' i|) + dk*T₀ + df*U₀) / (60*B^2) + dg*T₀ / B^4 := by
  have hye (i : I) : |Y i| ≤ Y₀ + ey := by
    have h := (abs_add_le (Y' i) ((Y - Y') i)).trans (add_le_add (hY i) (hdy i))
    rw [Pi.sub_apply, show Y' i + (Y i - Y' i) = Y i by abel] at h
    exact h
  have h₁ := dot_bound (add_nonneg hY₀ hey) hye hdf
  have h₂ := dot_bound (l := F') hey hdy le_rfl
  have h₃ := dot_bound hT₀ hT hdk
  have h₄ := dot_bound hU₀ hU hdf
  have h₅ := dot_bound hT₀ hT hdg
  have main :
      |Y ⬝ᵥ F + K ⬝ᵥ T + U ⬝ᵥ (F - L) - (Y' ⬝ᵥ F' + K' ⬝ᵥ T + U ⬝ᵥ (F' - L))| ≤
        (Y₀ + ey)*df + ey*(∑ i, |F' i|) + dk*T₀ + df*U₀ := by
    simp only [dotProduct_sub, sub_dotProduct, dotProduct_comm T K, dotProduct_comm T K',
      abs_le] at h₁ h₂ h₃ h₄ ⊢
    constructor <;> linarith only [h₁.1, h₁.2, h₂.1, h₂.2, h₃.1, h₃.2, h₄.1, h₄.2]
  rw [dotProduct_comm, mul_comm T₀] at h₅
  unfold scaledCenter
  rw [sub_sub_sub_comm, ← sub_div, ← sub_div, ← sub_dotProduct]
  apply (abs_sub _ _).trans
  rw [abs_div, abs_div, abs_of_pos (by positivity : 0 < 60*B^2),
    abs_of_pos (by positivity : 0 < B^4)]
  exact add_le_add (div_le_div_of_nonneg_right main (by positivity))
    (div_le_div_of_nonneg_right h₅ (by positivity))

/-! ## Fourth stress moment

H and G are positive semidefinite matrices giving squared von Mises
stresses on exterior and retained patch elements respectively. One set
uses global displacements and the other uses local displacements. The
regularizer reg is already raised to its fourth power.
-/

/-- The factor 18 for volume 1/6, λ = μ = 1 and engineering shears r,s,t.
The quadratic energy is twice the physical stored energy. -/
theorem unit_tet (x y z r s t : ℝ) :
    let σ : Fin 6 → ℝ :=
      ![3*x+y+z, x+3*y+z, x+y+3*z, r, s, t]
    let E := (x*σ 0 + y*σ 1 + z*σ 2 + r^2 + s^2 + t^2) / 6
    vm2 σ ≤ 18*E := by
  dsimp [vm2]
  linarith only [sq_nonneg (x + y + z)]

variable {J K : Type*} [Fintype J] [Fintype K]

/-- One quarter of the moment gradient on one side. -/
def quarter (H : J → Matrix N N ℝ) (v : N → ℝ) : N → ℝ :=
  ∑ j, a (H j) v v • (H j *ᵥ v)

def mixed (H : J → Matrix N N ℝ) (G : K → Matrix I I ℝ)
    (v : N → ℝ) (m : I → ℝ) (e : N → ℝ) (t : I → ℝ) : J ⊕ K → ℝ :=
  Sum.elim (fun j => a (H j) e v) (fun k => a (G k) t m)

def samples (H : J → Matrix N N ℝ) (G : K → Matrix I I ℝ) (v : N → ℝ) (m : I → ℝ) :=
  mixed H G v m v m

def fourth (reg : ℝ) (H : J → Matrix N N ℝ) (G : K → Matrix I I ℝ)
    (v : N → ℝ) (m : I → ℝ) : ℝ := Taylor.total reg (samples H G v m)

variable {H : J → Matrix N N ℝ} {G : K → Matrix I I ℝ}
variable {m t : I → ℝ} {reg Q V : ℝ}

theorem slope_eq (H : J → Matrix N N ℝ) (G : K → Matrix I I ℝ)
    (v : N → ℝ) (m : I → ℝ) (e : N → ℝ) (t : I → ℝ) :
    Taylor.slope (samples H G v m) (mixed H G v m e t) =
      quarter H v ⬝ᵥ e + quarter G m ⬝ᵥ t := by
  simp only [Taylor.slope, Fintype.sum_sum_type, samples, mixed, Sum.elim_inl, Sum.elim_inr,
    quarter, sum_dotProduct, smul_dotProduct, smul_eq_mul, a,
    dotProduct_comm e (_ *ᵥ _), dotProduct_comm t (_ *ᵥ _)]

private theorem one_sample (hA : A.PosSemidef) (v e : N → ℝ) :
    a A (v + e) (v + e) = a A v v + 2 * a A e v + a A e e := by
  have hs := a_symm hA v e
  unfold a at hs ⊢
  simp only [mulVec_add, add_dotProduct, dotProduct_add]
  linarith only [hs]

omit [Fintype J] [Fintype K] in
private theorem sample_expansion (hH : ∀ j, (H j).PosSemidef)
    (hG : ∀ k, (G k).PosSemidef) (v : N → ℝ) (m : I → ℝ) (e : N → ℝ) (t : I → ℝ) :
    samples H G (v + e) (m + t) = fun i =>
      samples H G v m i + 2 * mixed H G v m e t i + samples H G e t i := by
  funext i
  cases i with
  | inl j => exact one_sample (hH j) v e
  | inr k => exact one_sample (hG k) m t

/-- Transfer the scalar Taylor remainder theorem to two different spaces.
The error budget V is a bound on the sum of squared error stresses. -/
theorem fourth_remainder (hH : ∀ j, (H j).PosSemidef) (hG : ∀ k, (G k).PosSemidef)
    (reg : ℝ) (hQ : 0 ≤ Q) (hpeak : ∀ i, samples H G v m i ≤ Q)
    (budget : ∑ i, samples H G e t i ≤ V) :
    let Δ := fourth reg H G (v + e) (m + t) - fourth reg H G v m -
      4 * (quarter H v ⬝ᵥ e + quarter G m ⬝ᵥ t)
    0 ≤ Δ ∧ Δ ≤ (6 * Q + 4 * Real.sqrt (Q * V) + V) * V := by
  have pos (x : N → ℝ) (l : I → ℝ) (i : J ⊕ K) : 0 ≤ samples H G x l i := by
    cases i with
    | inl j => exact energy_nonneg (hH j) x
    | inr k => exact energy_nonneg (hG k) l
  have hcs (i : J ⊕ K) :
      mixed H G v m e t i ^ 2 ≤ samples H G v m i * samples H G e t i := by
    rw [mul_comm]
    cases i with
    | inl j => exact psd_cs (hH j) e v
    | inr k => exact psd_cs (hG k) t m
  have h := Taylor.remainder _ _ _ Q V reg hQ (pos v m) (pos e t) hcs hpeak budget
  dsimp only at h
  rw [← sample_expansion hH hG, slope_eq] at h
  exact h

variable {radius dual lo hi cap dc root : ℝ}

private theorem variance
    (outside : ∀ x, ∑ j, a (H j) x x ≤ 18 * a A x x)
    (inside : ∀ x, ∑ k, a (G k) x x ≤ 18 * a P x x)
    (he : broken A P R e s ≤ radius^2) :
    ∑ i, samples H G e (R *ᵥ e - s) i ≤ 18 * radius^2 := by
  simp only [Fintype.sum_sum_type, samples, mixed, Sum.elim_inl, Sum.elim_inr]
  unfold broken at he
  linarith only [he, outside e, inside (R *ᵥ e - s)]

private theorem clipped {M T S budget : ℝ}
    (positive : 0 ≤ S) (nn : 0 ≤ V) (box : lo ≤ M ∧ M ≤ hi)
    (slope : |T - cap| ≤ budget) (up : Real.sqrt (Q * V) ≤ root)
    (rem : 0 ≤ S - M - 4*T ∧ S - M - 4*T ≤ (6*Q + 4*Real.sqrt (Q*V) + V)*V) :
    max 0 (lo + 4*(cap - budget)) ≤ S ∧
    S ≤ hi + 4*(cap + budget) + V*(6*Q + 4*root + V) := by
  obtain ⟨hl, hu⟩ := abs_le.mp slope
  constructor
  · exact max_le positive (by linarith only [box.1, hl, rem.1])
  · linarith only [box.2, hu, rem.2, mul_le_mul_of_nonneg_right up nn]

private theorem from_midpoint {budget : ℝ}
    (hH : ∀ j, (H j).PosSemidef) (hG : ∀ k, (G k).PosSemidef)
    (outside : ∀ x, ∑ j, a (H j) x x ≤ 18 * a A x x)
    (inside : ∀ x, ∑ k, a (G k) x x ≤ 18 * a P x x)
    (hr : 0 ≤ reg) (hQ : 0 ≤ Q) (hpeak : ∀ i, samples H G v (R *ᵥ v + s) i ≤ Q)
    (box : lo ≤ fourth reg H G v (R *ᵥ v + s) ∧ fourth reg H G v (R *ᵥ v + s) ≤ hi)
    (up : Real.sqrt (Q * (18 * radius^2)) ≤ root)
    (he : broken A P R (u - v) s ≤ radius^2)
    (ht : |target R (u - v) (quarter H v) (quarter G (R *ᵥ v + s)) s - cap| ≤ budget) :
    let V := 18 * radius^2
    let S := fourth reg H G u (R *ᵥ u)
    max 0 (lo + 4*(cap - budget)) ≤ S ∧
    S ≤ hi + 4*(cap + budget) + V*(6*Q + 4*root + V) := by
  have rem := fourth_remainder hH hG reg hQ hpeak (variance outside inside he)
  have ext : v + (u - v) = u := by abel
  have int : R *ᵥ v + s + (R *ᵥ (u - v) - s) = R *ᵥ u := by
    rw [mulVec_sub]
    abel
  dsimp only at rem
  rw [ext, int] at rem
  have pos : 0 ≤ fourth reg H G u (R *ᵥ u) :=
    add_nonneg hr (Finset.sum_nonneg fun _ _ => sq_nonneg _)
  exact clipped pos (by positivity : 0 ≤ 18 * radius^2) box ht up rem

/-- Two-sided stress moment bound with the same allowances as Expanding.refine.

The value cap is an approximation to the exact center with absolute
error at most dc. The interval [lo,hi] encloses the fourth moment at the
shift. The bounds radius, dual and root may be rounded up. The gradient
in the dual residual is evaluated at the actual shifted field.

The hypotheses include the sample assembly and energy domination,
the intact solution and adjoint, both local residual certificates, and
the numerical enclosures. The conclusion holds for any edited solution u.
The arithmetic producing the input bounds is outside this theorem. -/
theorem guaranteed (hA : A.PosSemidef) (hP : P.PosSemidef)
    (hH : ∀ j, (H j).PosSemidef) (hG : ∀ k, (G k).PosSemidef)
    (outside : ∀ x, ∑ j, a (H j) x x ≤ 18 * a A x x)
    (inside : ∀ x, ∑ k, a (G k) x x ≤ 18 * a P x x)
    (old : assembly A (P + D) R *ᵥ v = f) (new : assembly A P R *ᵥ u = f)
    (adj : assembly A (P + D) R *ᵥ y = quarter H v + Rᵀ *ᵥ g₀)
    (hd : A *ᵥ d = 0) (hb : A *ᵥ b = 0) (shift : s = mid (R *ᵥ d) z)
    (hε : Residual P (D *ᵥ R *ᵥ v - P *ᵥ z) ε)
    (hθ : Residual P (D *ᵥ R *ᵥ y + quarter G (R *ᵥ v + s) - g₀ - P *ᵥ q) θ)
    (gap : en P (z - R *ᵥ d) / 2 + ε ≤ radius)
    (adj_gap : en P (q - R *ᵥ b) + θ ≤ dual)
    (hc : |center P R y b (D *ᵥ R *ᵥ v) (g₀ - D *ᵥ R *ᵥ y) s - cap| ≤ dc)
    (hr : 0 ≤ reg) (hQ : 0 ≤ Q) (hpeak : ∀ i, samples H G v (R *ᵥ v + s) i ≤ Q)
    (box : lo ≤ fourth reg H G v (R *ᵥ v + s) ∧ fourth reg H G v (R *ᵥ v + s) ≤ hi)
    (up : Real.sqrt (Q * (18 * radius^2)) ≤ root) :
    let V := 18 * radius^2
    let budget := dual * radius + dc
    let S := fourth reg H G u (R *ᵥ u)
    max 0 (lo + 4*(cap - budget)) ≤ S ∧
    S ≤ hi + 4*(cap + budget) + V*(6*Q + 4*root + V) := by
  have step := single_loss_approx hA hP old new adj hd hb hε hθ
  dsimp only at step
  rw [← shift] at step
  have hpos : 0 ≤ radius := (Real.sqrt_nonneg _).trans (step.1.trans gap)
  have he := (sq_le_sq₀ (Real.sqrt_nonneg _) hpos).mpr (step.1.trans gap)
  have nn : 0 ≤ broken A P R (u - v) s :=
    add_nonneg (energy_nonneg hA _) (energy_nonneg hP _)
  rw [Real.sq_sqrt nn] at he
  apply from_midpoint hH hG outside inside hr hQ hpeak box up he
  have hmul :
      (en P (z - R *ᵥ d) / 2 + ε) * (en P (q - R *ᵥ b) + θ) ≤ dual * radius := by
    rw [mul_comm dual]
    exact mul_le_mul gap adj_gap (add_nonneg (en_nonneg _ _) hθ.nonneg) hpos
  exact (abs_sub_le _ _ _).trans (add_le_add (step.2.trans hmul) hc)

/-- Take two square roots and allow outward rounding of either endpoint. -/
theorem rooted {S lower upper : ℝ} (h : lo ≤ S ∧ S ≤ hi)
    (hl : lower ≤ peak lo) (hu : peak hi ≤ upper) :
    lower ≤ peak S ∧ peak S ≤ upper :=
  ⟨hl.trans (peak_mono h.1), (peak_mono h.2).trans hu⟩

#print axioms single_loss
#print axioms single_loss_approx
#print axioms perturbed
#print axioms residual_of_lift
#print axioms residual_of_gauge
#print axioms supported_iff
#print axioms compliance
#print axioms unit_tet
#print axioms guaranteed
#print axioms rooted
#print axioms center_scaling
#print axioms gap_scaling
#print axioms dual_scaling
#print axioms center_error

end LocalEdit.Patch
