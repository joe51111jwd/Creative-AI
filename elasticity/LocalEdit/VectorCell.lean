module

public import LocalEdit.TwoSlabs
public import LocalEdit.Prism
import Mathlib.Tactic.FinCases
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Positivity

/-!
Displacement in three components, with only six scalar restraints on
the surviving solid. Lamé moduli (0,3), unit axial forces. A Section has
one triple (at O,A,T) per displacement component. Gradients store one
triple of partial derivatives per component.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Solid
open Column Pressure

abbrev Section := Fin 3 → V
abbrev Gradient := Fin 3 → V

def eng (g : Gradient) : Tensor :=
  ![(g 0).1, (g 1).2.1, (g 2).2.2, (g 0).2.1+(g 1).1,
    (g 1).2.2+(g 2).2.1, (g 0).2.2+(g 2).1]

def stress (g : Gradient) := hooke 0 3 (eng g)

def gradA (p : ℝ) (x y : Section) : Gradient := fun i => g₀ p (x i) (y i)
def gradB (p : ℝ) (x y : Section) : Gradient := fun i => g₁ p (x i) (y i)
def gradC (p q : ℝ) (x y : Section) : Gradient := fun i => g₂ p q (x i) (y i)
def gradEnd (sgn : ℝ) (x : Section) : Gradient :=
  fun i => ((x i).2.1-(x i).1,(x i).2.2-(x i).1,sgn*(x i).1)

def sa (p : ℝ) (x y : Section) := stress (gradA p x y)
def sb (p : ℝ) (x y : Section) := stress (gradB p x y)
def sc (p q : ℝ) (x y : Section) := stress (gradC p q x y)
def endS (sgn : ℝ) (x : Section) := stress (gradEnd sgn x)

/-- Stiffness pairing using stresses and the exact inverse material law.
p is six times the volume. The shear components occur twice. -/
def pair (p : ℝ) (a b : Tensor) : ℝ :=
  p/36*(a 0*b 0 + a 1*b 1 + a 2*b 2 + 2*(a 3*b 3 + a 4*b 4 + a 5*b 5))

def energy (p : ℝ) (a : Tensor) := pair p a a

theorem physics (p : ℝ) (g : Gradient) : energy p (stress g) = p/6 * density 0 3 (eng g) := by
  simp [energy,pair,stress,hooke,density]
  ring

theorem pair_swap (p : ℝ) (x y : Tensor) : pair p x y = pair p y x := by
  unfold pair
  ring

theorem pair_add (p : ℝ) (x y z : Tensor) : pair p x (y+z) = pair p x y + pair p x z := by
  simp only [pair,Pi.add_apply]
  ring

theorem pair_scale (p r : ℝ) (x y : Tensor) : pair p x (r • y) = r * pair p x y := by
  simp only [pair,Pi.smul_apply,smul_eq_mul]
  ring

theorem nonneg {p : ℝ} (hp : 0 < p) (s : Tensor) : 0 ≤ energy p s := by
  unfold energy pair
  apply mul_nonneg (by positivity)
  linarith only [sq_nonneg (s 0),sq_nonneg (s 1),sq_nonneg (s 2),sq_nonneg (s 3),
    sq_nonneg (s 4),sq_nonneg (s 5)]

theorem zero_energy {p : ℝ} (hp : 0 < p) {s : Tensor} (h : energy p s ≤ 0) : s=0 := by
  unfold energy pair at h
  have he := nonpos_of_mul_nonpos_right h (by positivity : 0 < p/36)
  have ht : s 0^2+s 1^2+s 2^2+2*(s 3^2+s 4^2+s 5^2) ≤ 0 := by
    linarith only [he]
  have ha : s 0^2=0 ∧ s 1^2=0 ∧ s 2^2=0 ∧ s 3^2=0 ∧ s 4^2=0 ∧ s 5^2=0 := by
    simp only [le_antisymm_iff]
    repeat' constructor
    all_goals linarith only [ht,sq_nonneg (s 0),sq_nonneg (s 1),sq_nonneg (s 2),
      sq_nonneg (s 3),sq_nonneg (s 4),sq_nonneg (s 5)]
  simp only [sq_eq_zero_iff] at ha
  funext i
  fin_cases i <;> simp [ha.1,ha.2.1,ha.2.2.1,ha.2.2.2.1,ha.2.2.2.2.1,ha.2.2.2.2.2]

theorem stress_add (x y : Gradient) : stress (x+y) = stress x + stress y := by
  funext i
  fin_cases i <;> simp [stress,hooke,eng] <;> ring

theorem stress_mul (r : ℝ) (x : Gradient) : stress (r • x) = r • stress x := by
  funext i
  fin_cases i <;> simp [stress,hooke,eng] <;> ring

theorem stress_add_all (p q s : ℝ) (x y z t : Section) :
    sa p (x+z) (y+t) = sa p x y + sa p z t ∧
    sb p (x+z) (y+t) = sb p x y + sb p z t ∧
    sc p q (x+z) (y+t) = sc p q x y + sc p q z t ∧
    endS s (x+z) = endS s x + endS s z := by
  unfold sa sb sc endS
  simp only [← stress_add]
  refine ⟨congrArg stress ?_,congrArg stress ?_,congrArg stress ?_,congrArg stress ?_⟩
  all_goals
    funext i
    ext <;> simp [gradA,gradB,gradC,gradEnd,g₀,g₁,g₂] <;> ring

theorem stress_smul_all (p q s r : ℝ) (x y : Section) :
    sa p (r • x) (r • y) = r • sa p x y ∧
    sb p (r • x) (r • y) = r • sb p x y ∧
    sc p q (r • x) (r • y) = r • sc p q x y ∧
    endS s (r • x) = r • endS s x := by
  unfold sa sb sc endS
  simp only [← stress_mul]
  refine ⟨congrArg stress ?_,congrArg stress ?_,congrArg stress ?_,congrArg stress ?_⟩
  all_goals
    funext i
    ext <;> simp [gradA,gradB,gradC,gradEnd,g₀,g₁,g₂] <;> ring

theorem vm2_shift (s t : Tensor) : vm2 (s+t) ≤ 2*vm2 s + 2*vm2 t := by
  have he : 0 ≤ vm2 (s-t) := by unfold vm2; positivity
  simp only [vm2,Pi.add_apply,Pi.sub_apply] at he ⊢
  linarith only [he]

theorem vm2_bound (s : Tensor) : vm2 s ≤ 54 * energy 1 s := by
  simp only [vm2,energy,pair]
  linarith only [sq_nonneg (s 0 + s 1 + s 2)]

end LocalEdit.Solid
