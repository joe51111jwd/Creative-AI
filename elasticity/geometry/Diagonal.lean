module

public import Forces
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Positivity

/-!
Keep upper bounds on square roots of the intact diagonal compliances.
In an edit class with a known energy comparison, any subsequent sparse
linear probe can be answered. No off-diagonal response is required.
-/

@[expose] public section
noncomputable section
namespace BeamCert.Response
open LocalEdit Matrix

variable {N : Type*} [Fintype N] [DecidableEq N]
variable {A K : Matrix N N ℝ} {R : N → N → ℝ}
variable {t : N → ℝ}

def weighted (t b : N → ℝ) : ℝ := ∑ i, t i * |b i|

structure Diagonal (A : Matrix N N ℝ) (t : N → ℝ) : Prop where
  pos : A.PosDef
  nn : ∀ i, 0 ≤ t i
  controls : ∀ v i, (v i)^2 ≤ t i ^ 2 * a A v v

theorem of_columns (hp : A.PosDef) (col : Columns A R) (hn : ∀ i, 0 ≤ t i)
    (data : ∀ i, R i i ≤ t i ^ 2) : Diagonal A t :=
  ⟨hp,hn,fun v i => (point_energy hp col v i).trans
    (mul_le_mul_of_nonneg_right (data i) (energy_nonneg hp.posSemidef v))⟩

omit [DecidableEq N] in
theorem weighted_nn (hn : ∀ i, 0 ≤ t i) (b : N → ℝ) : 0 ≤ weighted t b :=
  Finset.sum_nonneg fun i _ => mul_nonneg (hn i) (abs_nonneg _)

omit [DecidableEq N] in
theorem dual (h : Diagonal A t) (v b : N → ℝ) :
    (b ⬝ᵥ v)^2 ≤ weighted t b ^ 2 * a A v v := by
  have en := energy_nonneg h.pos.posSemidef v
  have term (i : N) : |v i| ≤ t i * Real.sqrt (a A v v) := by
    apply (sq_le_sq₀ (abs_nonneg _) (mul_nonneg (h.nn _) (Real.sqrt_nonneg _))).mp
    rw [sq_abs,mul_pow,Real.sq_sqrt en]
    exact h.controls v i
  have main : |b ⬝ᵥ v| ≤ weighted t b * Real.sqrt (a A v v) := by
    rw [dotProduct,weighted,Finset.sum_mul]
    apply (Finset.abs_sum_le_sum_abs _ _).trans
    apply Finset.sum_le_sum
    intro i _
    rw [abs_mul, mul_comm (t i), mul_assoc]
    exact mul_le_mul_of_nonneg_left (term i) (abs_nonneg _)
  have hh := (sq_le_sq₀ (abs_nonneg _)
    (mul_nonneg (weighted_nn h.nn b) (Real.sqrt_nonneg _))).mpr main
  rw [sq_abs, mul_pow, Real.sq_sqrt en] at hh
  exact hh

variable {γ : ℝ} {u w f : N → ℝ}

omit [DecidableEq N] in
theorem error (h : Diagonal A t) (pk : K.PosSemidef) (hg : 0 ≤ γ)
    (compare : ∀ v, a A v v ≤ γ * a K v v) {e r : N → ℝ} (balance : K *ᵥ e = r) :
    a K e e ≤ γ * weighted t r ^ 2 := by
  have he := energy_nonneg pk e
  have bound := (dual h e r).trans (mul_le_mul_of_nonneg_left (compare e) (sq_nonneg _))
  have hE : r ⬝ᵥ e = a K e e := by rw [a,balance,dotProduct_comm]
  rw [hE] at bound
  by_cases h0 : a K e e = 0
  · exact h0.trans_le (mul_nonneg hg (sq_nonneg _))
  · apply (mul_le_mul_iff_left₀ (lt_of_le_of_ne he (Ne.symm h0))).mp
    linarith only [bound]

omit [DecidableEq N] in
theorem observable (h : Diagonal A t) (pk : K.PosSemidef) (hg : 0 ≤ γ)
    (compare : ∀ v, a A v v ≤ γ * a K v v) {e r : N → ℝ} (balance : K *ᵥ e = r)
    (b : N → ℝ) : |b ⬝ᵥ e| ≤ γ * weighted t b * weighted t r := by
  have hE := error h pk hg compare balance
  have hA := (compare e).trans (mul_le_mul_of_nonneg_left hE hg)
  have hn := mul_nonneg (mul_nonneg hg (weighted_nn h.nn b)) (weighted_nn h.nn r)
  apply (sq_le_sq₀ (abs_nonneg _) hn).mp
  rw [sq_abs]
  exact (dual h e b).trans ((mul_le_mul_of_nonneg_left hA (sq_nonneg (weighted t b))).trans_eq
    (by ring))

theorem point (h : Diagonal A t) (pk : K.PosSemidef) (hg : 0 ≤ γ)
    (compare : ∀ v, a A v v ≤ γ * a K v v) {e r : N → ℝ} (balance : K *ᵥ e = r)
    (i : N) : |e i| ≤ γ * t i * weighted t r := by
  have p := observable h pk hg compare balance (Pi.single i 1)
  rw [single_dotProduct, one_mul] at p
  simpa [weighted, Pi.single_apply, apply_ite abs, mul_ite] using p

omit [DecidableEq N] in
theorem work (h : Diagonal A t) (pk : K.PosSemidef) (hg : 0 ≤ γ)
    (compare : ∀ v, a A v v ≤ γ * a K v v)
    (sol : K *ᵥ u = f) (w : N → ℝ) :
    let L := 2 * (f ⬝ᵥ w) - a K w w
    L ≤ f ⬝ᵥ u ∧ f ⬝ᵥ u ≤ L + γ * weighted t (f - K *ᵥ w) ^ 2 := by
  have ident : f ⬝ᵥ u = 2 * (f ⬝ᵥ w) - a K w w + a K (u-w) (u-w) := by
    have symm := a_symm pk u w
    unfold a at *
    rw [mulVec_sub, sub_dotProduct, dotProduct_sub, dotProduct_sub, symm, sol,
      dotProduct_comm u f, dotProduct_comm w f]
    ring
  have hE := error h pk hg compare (show K *ᵥ (u-w) = f - K *ᵥ w by rw [mulVec_sub,sol])
  dsimp only
  constructor <;> linarith only [ident,hE,energy_nonneg pk (u-w)]

end BeamCert.Response
