module

public import LocalEdit.Limits
public import LocalEdit.StressError
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.FieldSimp
import Mathlib.Tactic.NormNum

/-! A P1 hidden ligament with a fully supported edited solution. Geometry and
nodal constraints are in the report. The interior displacement is eliminated
by an explicit positive square remainder, not by a near-zero material limit. -/
@[expose] public section
noncomputable section
namespace LocalEdit.Hidden

def k (h : ℝ) := 2*h-h^2

/-- Delta is six times volume. The interior hat has gradient (i,j,l)/Delta.
The affine strain is an engineering xy shear w. p,q,r are bubble corrections. -/
def strain (δ i j l w p q r : ℝ) : Fin 6 → ℝ :=
  ![p*i/δ, q*j/δ, r*l/δ, w+(p*j+q*i)/δ, (q*l+r*j)/δ, (p*l+r*i)/δ]

def energy (δ m i j l w p q r : ℝ) :=
  δ/6*density (6*m) (6*m) (strain δ i j l w p q r)

def excess (δ m i j l p q r : ℝ) :=
  m/δ*((p^2+q^2+r^2)*(i^2+j^2+l^2)+2*(p*i+q*j+r*l)^2)

theorem expand (δ m i j l w p q r : ℝ) (hd : 0 < δ) :
    energy δ m i j l w p q r =
      δ*m*w^2 + 2*m*w*(p*j+q*i) + excess δ m i j l p q r := by
  simp [energy,density,strain,excess]
  field_simp
  ring

/-- The four sub-tetrahedra opposite D,B,A,O respectively. -/
def interior (h w p q r : ℝ) :=
  energy h 1 0 0 1 w p q r + energy (1/4) h 0 1 0 w p q r +
  energy (1/4) h 1 0 0 w p q r + energy (1/2-h) h (-1) (-1) (-1) w p q r

theorem eliminate (h w p q r : ℝ) (hh : 0 < h) (hs : h < 1/2) :
    interior h w p q r = k h*w^2 +
      (excess h 1 0 0 1 p q r + excess (1/4) h 0 1 0 p q r +
      excess (1/4) h 1 0 0 p q r + excess (1/2-h) h (-1) (-1) (-1) p q r) := by
  rw [interior, expand _ _ _ _ _ _ _ _ _ hh,
      expand (1/4) _ _ _ _ _ _ _ _ (by norm_num),
      expand (1/4) _ _ _ _ _ _ _ _ (by norm_num),
      expand (1/2-h) _ _ _ _ _ _ _ _ (by linarith), k]
  ring

theorem strict_minimum (h w p q r : ℝ) (hh : 0 < h) (hs : h < 1/2)
    (change : p ≠ 0 ∨ q ≠ 0 ∨ r ≠ 0) :
    interior h w 0 0 0 = k h*w^2 ∧ k h*w^2 < interior h w p q r := by
  constructor
  · rw [eliminate _ _ _ _ _ hh hs]
    simp [excess]
  · rw [eliminate _ _ _ _ _ hh hs]
    apply lt_add_of_pos_right
    have hz : 0 < p^2+q^2+r^2 := by
      rcases change with hp|hq|hr
      · positivity
      · positivity
      · positivity
    have hr : 0 < 1/2-h := sub_pos.mpr hs
    unfold excess
    positivity

theorem peak_sample (h w : ℝ) :
    vm2 (hooke 6 6 (strain h 0 0 1 w 0 0 0)) = 108*w^2 := by
  simp [hooke,vm2,strain]
  ring

theorem positive (h : ℝ) (hh : 0 < h) (hs : h < 1/2) : 0 < k h := by
  rw [k]
  nlinarith

/-- All three outputs exceed arbitrary thresholds. M is the fourth moment
of retained samples including the thin tetrahedron and any regularizer. -/
theorem no_three_bounds (U V W : ℝ) :
    ∃ h x y : ℝ, 0 < h ∧ h < 1/2 ∧ 0 < k h ∧
      Bridge.before (k h) 1 1 ∧ Bridge.after (k h) x y ∧
      U < x ∧ V < x+y ∧
      ∀ M : ℝ, (vm2 (hooke 6 6 (strain h 0 0 1 (x-y) 0 0 0)))^2 ≤ M → W < peak M := by
  let R := |U|+|V|+|W|+2
  have hr : 1 < R := by unfold R; linarith [abs_nonneg U, abs_nonneg V, abs_nonneg W]
  have hr0 : 0 < R := by linarith
  let h := 1/(2*R)
  have hh : 0 < h := by unfold h; positivity
  have hs : h < 1/2 := (div_lt_iff₀ (by positivity : 0 < 2*R)).mpr (by linarith)
  have hk := positive h hh hs
  let t := 1/k h
  have ht : R < t := by
    apply (lt_div_iff₀ hk).mpr
    have h1 : R*(2*h) = 1 := by unfold h; field_simp
    unfold k
    linarith only [h1, mul_pos hr0 (sq_pos_of_pos hh)]
  have ht0 : 0 < t := by linarith
  have hxt : (2+t)-2=t := by ring
  have e : k h*((2+t)-2) = 1 := by rw [hxt]; exact mul_one_div_cancel hk.ne'
  refine ⟨h,2+t,2,hh,hs,hk,Bridge.fixed_old _,⟨e,by rw [e]; norm_num⟩,?_,?_,?_⟩
  · unfold R at ht
    linarith [le_abs_self U, abs_nonneg V, abs_nonneg W]
  · unfold R at ht
    linarith [le_abs_self V, abs_nonneg U, abs_nonneg W]
  · intro M hm
    rw [peak_sample, hxt] at hm
    have ha : t^2 ≤ Real.sqrt M := Real.le_sqrt_of_sq_le
      ((pow_le_pow_left₀ (sq_nonneg t) (by linarith [sq_nonneg t] : t^2 ≤ 108*t^2) 2).trans hm)
    have hb : t ≤ peak M := Real.le_sqrt_of_sq_le ha
    refine lt_of_lt_of_le ?_ hb
    unfold R at ht
    linarith [le_abs_self W, abs_nonneg U, abs_nonneg V]

end LocalEdit.Hidden

namespace LocalEdit

/-- Abstract continuum obstruction. A positive-energy unresolved direction
orthogonal to the test space is invisible in the discrete load vector. -/
theorem hidden_load {V H : Type*} [AddCommGroup H] [Module ℝ H]
    (test : V → H) (A : H →ₗ[ℝ] H →ₗ[ℝ] ℝ) (u : H)
    (invisible : ∀ v, A u (test v) = 0) (positive : 0 < A u u) (M : ℝ) :
    ∃ w : H, (∀ v, A w (test v) = 0) ∧ M < A w w := by
  let t := Real.sqrt ((|M|+1) / A u u)
  have ht : t^2 = (|M|+1)/A u u := Real.sq_sqrt (by positivity)
  refine ⟨t • u, ?_, ?_⟩
  · intro v
    simp [invisible]
  · simp only [map_smul, LinearMap.smul_apply, smul_eq_mul]
    rw [← mul_assoc, ← pow_two, ht, div_mul_cancel₀ _ positive.ne']
    linarith [le_abs_self M]

end LocalEdit

