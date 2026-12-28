module

public import LocalEdit.StressError
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.NormNum
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Positivity

/-!
Conditional extension to the continuous problem. Neither the compatible
fields nor the stress space need to have finite dimension. To apply this to
a continuum the balance hypotheses must hold on its *entire* test space.
The theorem does not construct such fluxes from a nodal load vector.
-/
@[expose] public section
noncomputable section
namespace ElasticTransfer
open LocalEdit
variable {S V I : Type*} [AddCommGroup S] [Module ℝ S]

/-- The complementary stress pairing. -/
structure Form (S : Type*) [AddCommGroup S] [Module ℝ S] where
  pair : S →ₗ[ℝ] S →ₗ[ℝ] ℝ
  sym : ∀ x y, pair x y = pair y x
  pos : ∀ x, x ≠ 0 → 0 < pair x x

namespace Form
variable (B : Form S)

def cost (x : S) : ℝ := B.pair x x

theorem nn (x : S) : 0 ≤ B.cost x := by
  by_cases hx : x = 0
  · simp [cost, hx]
  exact (B.pos x hx).le

theorem cs (x y : S) : (B.pair x y)^2 ≤ B.cost x * B.cost y := by
  by_cases h : y = 0
  · simp [h, cost]
  have hp := B.pos y h
  have q := B.nn ((B.pair y y) • x - (B.pair x y) • y)
  simp only [cost, map_smul, map_sub, LinearMap.sub_apply, LinearMap.smul_apply,
    smul_eq_mul, B.sym y x] at q
  unfold cost
  apply (mul_le_mul_iff_right₀ hp).mp
  linarith only [q]

def balanced (T : V → S) (F : V → ℝ) (y : S) : Prop :=
  ∀ w, B.pair y (T w) = F w

def mean (x y : S) : S := (1/2:ℝ) • (x+y)

def floor (T : V → S) (F : V → ℝ) (v : V) : ℝ := 2*F v - B.cost (T v)

variable {T : V → S} {F G : V → ℝ} {u : V} {y z : S}

theorem gap (primal : B.balanced T F (T u)) (flux : B.balanced T F y) (v : V) :
    F u - B.floor T F v = B.cost (T u - T v) ∧
    B.cost y - F u = B.cost (y - T u) ∧
    B.cost y - B.floor T F v = B.cost (y - T v) := by
  simp only [cost, floor, map_sub, LinearMap.sub_apply]
  rw [B.sym (T v) (T u),B.sym (T u) y,B.sym (T v) y,primal u,primal v,flux u,flux v]
  constructor
  · ring
  constructor <;> ring

theorem work (primal : B.balanced T F (T u)) (flux : B.balanced T F y) (v : V) :
    B.floor T F v ≤ F u ∧ F u ≤ B.cost y := by
  obtain ⟨a,b,_⟩ := B.gap primal flux v
  exact ⟨sub_nonneg.mp (a.symm ▸ B.nn _), sub_nonneg.mp (b.symm ▸ B.nn _)⟩

/-- The exact stress lies on the sphere with diameter from the trial
stress to the equilibrated one. -/
theorem circle (primal : B.balanced T F (T u)) (flux : B.balanced T F y) (v : V) :
    B.cost (T u - mean (T v) y) = B.cost (y - T v) / 4 := by
  simp only [mean,cost,map_smul,map_sub,map_add,LinearMap.sub_apply,
    LinearMap.add_apply,LinearMap.smul_apply,smul_eq_mul]
  rw [B.sym (T v) (T u),B.sym (T u) y,B.sym (T v) y,primal u,primal v,flux u,flux v]
  ring

def center (T : V → S) (F : V → ℝ) (v : V) (y z : S) (w : V) :=
  F w + B.pair (z - T w) (mean (T v) y)

/-- One stress for the load and one for the desired linear observable.
No equilibrium assumption on either displacement trial is required. -/
theorem reading (primal : B.balanced T F (T u)) (flux : B.balanced T F y)
    (dual : B.balanced T G z) (v w : V) :
    |G u - B.center T F v y z w| ≤
      Real.sqrt (B.cost (y - T v) * B.cost (z - T w)) / 2 := by
  have iden : G u - B.center T F v y z w =
      B.pair (T u - mean (T v) y) (z - T w) := by
    simp only [center,map_sub,LinearMap.sub_apply]
    rw [B.sym (T u) z,dual u,primal w,B.sym (mean _ _) z,B.sym (mean _ _) (T w)]
    ring
  apply (sq_le_sq₀ (abs_nonneg _) (by positivity)).mp
  rw [sq_abs,iden,div_pow,Real.sq_sqrt (mul_nonneg (B.nn _) (B.nn _))]
  have c := B.cs (T u - mean (T v) y) (z - T w)
  rw [B.circle primal flux] at c
  linarith only [c]

variable [Fintype I]

/-- Finite, bounded stress observations, plus one fixed regularizer. -/
def measured (M : I → S →ₗ[ℝ] (Fin 6 → ℝ)) (eps : ℝ) (s : S) : Option I → ℝ
  | none => eps
  | some i => Real.sqrt (vm2 (M i s))

theorem stress (primal : B.balanced T F (T u)) (flux : B.balanced T F y)
    (v : V) (M : I → S →ₗ[ℝ] (Fin 6 → ℝ)) (eps c : ℝ)
    (control : ∀ s, ∑ i, vm2 (M i s) ≤ c * B.cost s) :
    let upper := Real.sqrt (c * (B.cost (y - T v) / 4))
    let estimate := four (measured M eps (mean (T v) y))
    let exact := four (measured M eps (T u))
    estimate - upper ≤ exact ∧ exact ≤ estimate + upper := by
  apply four_enclosure
  rw [Fintype.sum_option]
  simp only [measured,sub_self,ne_eq,OfNat.ofNat_ne_zero,not_false_eq_true,zero_pow,
    zero_add]
  have h := control (T u - mean (T v) y)
  rw [B.circle primal flux] at h
  refine le_trans (Finset.sum_le_sum ?_) h
  intro i _
  rw [map_sub]
  exact vm_change _ _

/-- Opposite interface tractions cancel on every conforming test. The
stresses here have been extended by zero to the other subdomain. -/
theorem glue {H : V → ℝ} {P Q : V → ℝ} {y₀ y₁ : S}
    (outside : ∀ w, B.pair y₀ (T w) = P w + H w)
    (inside : ∀ w, B.pair y₁ (T w) = Q w - H w) :
    B.balanced T (fun w => P w + Q w) (y₀ + y₁) := by
  intro w
  rw [map_add,LinearMap.add_apply,outside,inside]
  ring

/-- Lift three verified Galerkin output intervals through a certified
discretization gap. The two equalities for v and w are Galerkin tests.
E and D are *squared* error budgets. -/
theorem lift (primal : B.balanced T F (T u)) (flux : B.balanced T F y)
    (dual : B.balanced T G z) (v w : V)
    (testV : B.cost (T v) = F v) (testW : B.pair (T v) (T w) = F w)
    (E D : ℝ) (energy : B.cost (y - T v) ≤ E) (aux : B.cost (z - T w) ≤ D)
    (M : I → S →ₗ[ℝ] (Fin 6 → ℝ)) (eps c : ℝ) (hc : 0 ≤ c)
    (control : ∀ s, ∑ i, vm2 (M i s) ≤ c * B.cost s)
    (cl cu gl gu sl su : ℝ) (cv : cl ≤ F v ∧ F v ≤ cu)
    (gv : gl ≤ G v ∧ G v ≤ gu)
    (sv : sl ≤ four (measured M eps (T v)) ∧ four (measured M eps (T v)) ≤ su) :
    (cl ≤ F u ∧ F u ≤ cu + E) ∧
    (gl - Real.sqrt (E * D) ≤ G u ∧ G u ≤ gu + Real.sqrt (E * D)) ∧
    (sl - Real.sqrt (c * E) ≤ four (measured M eps (T u)) ∧
       four (measured M eps (T u)) ≤ su + Real.sqrt (c * E)) := by
  have floorV : B.floor T F v = F v := by rw [floor,testV]; ring
  obtain ⟨a,b,d⟩ := B.gap primal flux v
  rw [floorV] at a d
  have hv := B.nn (T u - T v)
  have he : B.cost (T u - T v) ≤ E := by linarith only [a,b,d,energy,B.nn (y - T u)]
  have signed : (G u - G v)^2 ≤ E * D := by
    have eq : G u - G v = B.pair (T u - T v) (z - T w) := by
      simp only [map_sub,LinearMap.sub_apply]
      rw [B.sym (T u) z,B.sym (T v) z,dual u,dual v,primal w,testW]
      ring
    rw [eq]
    exact (B.cs _ _).trans (mul_le_mul he aux (B.nn _) (hv.trans he))
  have pressure : ∑ i, (measured M eps (T u) i - measured M eps (T v) i)^2 ≤ c * E := by
    rw [Fintype.sum_option]
    simp only [measured,sub_self,ne_eq,OfNat.ofNat_ne_zero,not_false_eq_true,zero_pow,zero_add]
    apply le_trans _ ((control _).trans (mul_le_mul_of_nonneg_left he hc))
    apply Finset.sum_le_sum
    intro i _
    rw [map_sub]
    exact vm_change _ _
  refine ⟨?_,?_,?_⟩
  · constructor <;> linarith only [cv.1,cv.2,a,hv,he]
  · have a1 := Real.le_sqrt_of_sq_le signed
    have a2 := Real.le_sqrt_of_sq_le (show (-(G u - G v))^2 ≤ E * D by rwa [neg_sq])
    constructor <;> linarith only [gv.1,gv.2,a1,a2]
  · obtain ⟨lo,hi⟩ := four_enclosure _ _ _ pressure
    constructor <;> linarith only [lo,hi,sv.1,sv.2]

end Form
end ElasticTransfer

#print axioms ElasticTransfer.Form.nn
#print axioms ElasticTransfer.Form.cs
#print axioms ElasticTransfer.Form.gap
#print axioms ElasticTransfer.Form.work
#print axioms ElasticTransfer.Form.circle
#print axioms ElasticTransfer.Form.reading
#print axioms ElasticTransfer.Form.stress
#print axioms ElasticTransfer.Form.glue
#print axioms ElasticTransfer.Form.lift
