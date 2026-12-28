module

public import LocalEdit.Elasticity
import Mathlib.Tactic.FinCases
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring

/-!
A sufficient support certificate for any system assembled from nondegenerate
affine tetrahedra. The propagation rule uses three held vertices per step.
There is no minimum stiffness or bound on the aspect ratios. "Held" means
forced to zero on every zero-energy field, and is defined by connectivity
alone. It is a sufficient certificate, independent of the exact rank test.
-/
@[expose] public section
noncomputable section
open Matrix

namespace LocalEdit.P1
open Elasticity

abbrev Vec := Fin 3 → ℝ

/-- Engineering strain caused by displacement a at one vertex whose
barycentric gradient is g. -/
def single (a g : Vec) : S := ![a 0*g 0, a 1*g 1, a 2*g 2,
  a 0*g 1+a 1*g 0, a 1*g 2+a 2*g 1, a 0*g 2+a 2*g 0]

theorem one_work (l m : ℝ) (u g : Vec) :
    density l m (single u g) =
    m*(u ⬝ᵥ u)*(g ⬝ᵥ g)+(l+m)*(u ⬝ᵥ g)^2 := by
  simp [single,density,dotProduct,Fin.sum_univ_succ]
  ring

theorem one_pos {l m : ℝ} (hm : 0 < m) (hb : 0 < 3*l+2*m)
    {u g : Vec} (hu : u ≠ 0) (hg : g ≠ 0) : 0 < density l m (single u g) := by
  have vv (x : Vec) (hx : x ≠ 0) : 0 < x ⬝ᵥ x := by
    simpa only [star_trivial,one_mulVec] using
      (PosDef.one : (1 : Matrix (Fin 3) (Fin 3) ℝ).PosDef).dotProduct_mulVec_pos hx
  rw [one_work]
  exact add_pos_of_pos_of_nonneg (mul_pos (mul_pos hm (vv u hu)) (vv g hg))
    (mul_nonneg (by linarith only [hm,hb]) (sq_nonneg _))

theorem one_zero (g : Vec) : single 0 g = 0 := by
  funext i
  fin_cases i <;> simp [single]

theorem gradient_nonzero {x y g : Vec} (h : g ⬝ᵥ (x-y) = 1) : g ≠ 0 := by
  intro hz
  rw [hz,zero_dotProduct] at h
  exact zero_ne_one h

variable {I V N : Type*}

/-- Starting with prescribed vertices, any three vertices of an active
cell allow the fourth to be marked. -/
inductive Held (fixed : V → Prop) (cell : I → Fin 4 → V) : V → Prop
| root (v : V) (h : fixed v) : Held fixed cell v
| step (i : I) (k : Fin 4) (known : ∀ j, j ≠ k → Held fixed cell (cell i j)) :
    Held fixed cell (cell i k)

variable {fixed : V → Prop} {cell : I → Fin 4 → V}

theorem held_zero {U : V → Vec} {g : I → Fin 4 → Vec}
    {l m : I → ℝ} (hm : ∀ i, 0 < m i) (hb : ∀ i, 0 < 3*l i+2*m i)
    (hg : ∀ i k, g i k ≠ 0) (prescribed : ∀ v, fixed v → U v = 0)
    (en : ∀ i, density (l i) (m i) (∑ j, single (U (cell i j)) (g i j)) = 0)
    {v : V} (h : Held fixed cell v) : U v = 0 := by
  induction h with
  | root v hv => exact prescribed v hv
  | step i k _ ih =>
    have he := en i
    rw [Finset.sum_eq_single k] at he
    · by_contra hn
      exact (one_pos (hm i) (hb i) hn (hg i k)).ne' he
    · intro j _ hj
      rw [ih j hj,one_zero]
    · simp

variable [Fintype I] [Fintype N]

/-- U evaluates a free vector at each vertex. The last condition allows
tied coordinates and auxiliary vertices, provided vanishing on all marked
vertices forces every active free variable to vanish. -/
theorem support {l m vol : I → ℝ} {B : I → Matrix (Fin 6) N ℝ}
    (hm : ∀ i, 0 < m i) (hb : ∀ i, 0 < 3*l i+2*m i) (hv : ∀ i, 0 < vol i)
    (U : (N → ℝ) → V → Vec) (g : I → Fin 4 → Vec)
    (hg : ∀ i k, g i k ≠ 0)
    (repr : ∀ x i, B i *ᵥ x = ∑ j, single (U x (cell i j)) (g i j))
    (prescribed : ∀ x v, fixed v → U x v = 0)
    (faithful : ∀ x, (∀ v, Held fixed cell v → U x v = 0) → x = 0) :
    (stiffness l m vol B).PosDef := by
  have hd := assembly_psd (fun i => (hv i).le) (fun i => (hm i).le) (fun i => (hb i).le) B
  apply PosDef.of_dotProduct_mulVec_pos hd.isHermitian
  intro x hx
  rw [star_trivial]
  change 0 < a (stiffness l m vol B) x x
  apply (energy_nonneg hd x).lt_of_ne
  intro he
  apply hx
  apply faithful
  rw [assembly_work] at he
  have hn (i : I) (_ : i ∈ Finset.univ) :
      0 ≤ vol i*density (l i) (m i) (B i *ᵥ x) :=
    mul_nonneg (hv i).le (density_nn (hm i).le (hb i).le _)
  have hz := (Finset.sum_eq_zero_iff_of_nonneg hn).mp he.symm
  intro v h
  refine held_zero hm hb hg (prescribed x) (fun i => ?_) h
  rw [← repr]
  exact (mul_eq_zero.mp (hz i (Finset.mem_univ _))).resolve_left (hv i).ne'

end LocalEdit.P1
