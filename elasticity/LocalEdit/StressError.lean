module

public import LocalEdit.Stress
import Mathlib.Tactic.FinCases
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring
import Mathlib.Tactic.NormNum

/-!
Fallback for an edit without a precomputed exterior Gram matrix.
An energy error controls the entire stress aggregate, including elements far
from the patch. The regularizer can be included as one unchanged coordinate.
-/
@[expose] public section
noncomputable section
namespace LocalEdit
variable {I : Type*} [Fintype I]

def two (v : I → ℝ) := Real.sqrt (∑ i, v i ^ 2)
def four (v : I → ℝ) := Real.sqrt (two (fun i => v i ^ 2))

theorem two_nn (v : I → ℝ) : 0 ≤ two v := Real.sqrt_nonneg _
theorem two_sq (v : I → ℝ) : two v ^ 2 = ∑ i, v i ^ 2 :=
  Real.sq_sqrt (Finset.sum_nonneg fun _ _ => sq_nonneg _)
theorem four_sq (v : I → ℝ) : four v ^ 2 = two (fun i => v i ^ 2) :=
  Real.sq_sqrt (two_nn _)

theorem two_add (s t : I → ℝ) : two (s + t) ≤ two s + two t := by
  have cs : ∑ i, s i * t i ≤ two s * two t :=
    Real.sum_mul_le_sqrt_mul_sqrt _ s t
  apply (sq_le_sq₀ (two_nn _) (add_nonneg (two_nn _) (two_nn _))).mp
  rw [two_sq, add_sq, two_sq, two_sq]
  simp only [Pi.add_apply, add_sq, Finset.sum_add_distrib, mul_assoc, ← Finset.mul_sum]
  linarith only [cs]

theorem two_neg (s : I → ℝ) : two (-s) = two s := by simp [two]

theorem two_diff (s t : I → ℝ) : (two s - two t)^2 ≤ ∑ i, (s i - t i)^2 := by
  have h1 := two_add (s - t) t
  have h2 := two_add (-(s - t)) s
  rw [sub_add_cancel] at h1
  rw [two_neg, neg_sub, sub_add_cancel] at h2
  change (two s - two t)^2 ≤ ∑ i, ((s - t) i)^2
  rw [← two_sq]
  exact sq_le_sq' (by linarith) (by linarith)

theorem two_double_product (s t : I → ℝ) :
    two (fun i => 2 * (s i * t i)) ≤ 2 * (four s * four t) := by
  have cs : ∑ i, s i ^ 2 * t i ^ 2 ≤ four s ^ 2 * four t ^ 2 := by
    rw [four_sq, four_sq]
    exact Real.sum_mul_le_sqrt_mul_sqrt _ _ _
  have nn (v : I → ℝ) : 0 ≤ four v := Real.sqrt_nonneg _
  apply (sq_le_sq₀ (two_nn _) (mul_nonneg (by norm_num) (mul_nonneg (nn s) (nn t)))).mp
  rw [two_sq]
  simp only [mul_pow, ← Finset.mul_sum]
  exact mul_le_mul_of_nonneg_left cs (sq_nonneg _)

theorem four_add (s t : I → ℝ) : four (s + t) ≤ four s + four t := by
  have hn (v : I → ℝ) : 0 ≤ four v := Real.sqrt_nonneg _
  apply (sq_le_sq₀ (hn _) (add_nonneg (hn _) (hn _))).mp
  rw [four_sq, add_sq, four_sq, four_sq, mul_assoc]
  have hfun : (fun i => (s + t) i ^ 2) =
      (fun i => s i ^ 2) + (fun i => 2 * (s i * t i)) + (fun i => t i ^ 2) := by
    funext i
    simp only [Pi.add_apply]
    ring
  rw [hfun]
  exact (two_add _ _).trans (add_le_add_left ((two_add _ _).trans
    (add_le_add_right (two_double_product s t) _)) _)

theorem four_le_two (v : I → ℝ) : four v ≤ two v := by
  apply (sq_le_sq₀ (show 0 ≤ four v from Real.sqrt_nonneg _) (two_nn _)).mp
  rw [four_sq, two_sq]
  apply Real.sqrt_le_iff.mpr
  exact ⟨Finset.sum_nonneg fun _ _ => sq_nonneg _,
    Finset.sum_sq_le_sq_sum_of_nonneg (f := fun i => v i ^ 2) fun _ _ => sq_nonneg _⟩

/-- Offline accumulation of the fourth moment permits a local update of four t.
The estimate on the right may include new elements with large stress constants. -/
theorem four_enclosure (s t : I → ℝ) (budget : ℝ)
    (h : ∑ i, (s i - t i)^2 ≤ budget) :
    four t - Real.sqrt budget ≤ four s ∧ four s ≤ four t + Real.sqrt budget := by
  have d : four (s - t) ≤ Real.sqrt budget := (four_le_two _).trans (Real.sqrt_le_sqrt h)
  have h1 := four_add (s - t) t
  have h2 := four_add (-(s - t)) s
  have neg : four (-(s - t)) = four (s - t) := by simp only [four, Pi.neg_apply, neg_sq]
  rw [sub_add_cancel] at h1
  rw [neg, neg_sub, sub_add_cancel] at h2
  constructor <;> linarith

/-- The Euclidean representation of the von Mises seminorm. -/
def dev (s : Fin 6 → ℝ) : Fin 6 → ℝ :=
  ![Real.sqrt (1/2) * (s 0 - s 1), Real.sqrt (1/2) * (s 1 - s 2),
    Real.sqrt (1/2) * (s 2 - s 0), Real.sqrt 3 * s 3,
    Real.sqrt 3 * s 4, Real.sqrt 3 * s 5]

theorem vm_rep (s : Fin 6 → ℝ) : ∑ i, (dev s i)^2 = vm2 s := by
  simp [dev, Fin.sum_univ_succ, mul_pow,
    Real.sq_sqrt (by norm_num : (0:ℝ) ≤ 3), vm2]
  ring

theorem vm_change (s t : Fin 6 → ℝ) :
    (Real.sqrt (vm2 s) - Real.sqrt (vm2 t))^2 ≤ vm2 (s - t) := by
  have he : dev (s - t) = dev s - dev t := by
    funext i
    fin_cases i <;> simp [dev] <;> ring
  have hd := two_diff (dev s) (dev t)
  unfold two at hd
  rw [vm_rep, vm_rep] at hd
  rw [← vm_rep (s - t), he]
  exact hd

/-- Strain order is xx, yy, zz and the three engineering shear strains. -/
def hooke (lam mu : ℝ) (e : Fin 6 → ℝ) : Fin 6 → ℝ :=
  let b := lam * (e 0 + e 1 + e 2)
  ![b + 2*mu*e 0, b + 2*mu*e 1, b + 2*mu*e 2, mu*e 3, mu*e 4, mu*e 5]

def density (lam mu : ℝ) (e : Fin 6 → ℝ) : ℝ :=
  lam * (e 0 + e 1 + e 2)^2 + 2*mu*(e 0^2 + e 1^2 + e 2^2) +
    mu*(e 3^2 + e 4^2 + e 5^2)

theorem isotropic_energy (lam mu : ℝ) (hm : 0 ≤ mu) (hb : 0 ≤ 3*lam + 2*mu)
    (e : Fin 6 → ℝ) :
    vm2 (hooke lam mu e) ≤ 3*mu*density lam mu e := by
  have h : 3*mu*density lam mu e - vm2 (hooke lam mu e) =
      mu*(3*lam + 2*mu)*(e 0 + e 1 + e 2)^2 := by
    simp [density, vm2, hooke]
    ring
  exact sub_nonneg.mp (h.symm ▸ mul_nonneg (mul_nonneg hm hb) (sq_nonneg _))

theorem stress_error (s t : I → Fin 6 → ℝ) (energy : I → ℝ) (c eta2 : ℝ)
    (hc : 0 ≤ c) (h : ∀ i, vm2 (s i - t i) ≤ c * energy i)
    (he : ∑ i, energy i ≤ eta2) :
    let exact := four (fun i => Real.sqrt (vm2 (s i)))
    let trial := four (fun i => Real.sqrt (vm2 (t i)))
    trial - Real.sqrt (c * eta2) ≤ exact ∧ exact ≤ trial + Real.sqrt (c * eta2) := by
  apply four_enclosure
  refine le_trans ?_ (mul_le_mul_of_nonneg_left he hc)
  rw [Finset.mul_sum]
  exact Finset.sum_le_sum fun i _ => (vm_change _ _).trans (h i)

end LocalEdit
