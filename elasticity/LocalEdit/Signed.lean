module

public import LocalEdit.VerifiedQuery
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring

/-!
For signed displacement outputs, merge the exterior and local coefficients
*before* taking absolute values. The resulting interval is the exact range
of each affine reading on the local coordinate box. The corners for two
different readings need not coincide.
-/
@[expose] public section
noncomputable section
open Matrix
namespace LocalEdit.Signed
open Port Radius

variable {E T X O I J : Type*} [LinearOrder (Option T)]
variable [Fintype T] [Fintype X] [Fintype J]
variable (r : Edit T X O J) (c : Cache T O) (o : O) (ε : ℝ) (v ρ : X → ℝ)

/-- The constant column has radius zero. -/
def coeff := r.Rᵀ *ᵥ (fun i => c.rows o (some i)) + r.q o

theorem affine (x : X → ℝ) :
    (read r c ε x).readings o = c.rows o none + coeff r c o ⬝ᵥ x := by
  change c.rows o ⬝ᵥ augment (r.R *ᵥ x) + r.q o ⬝ᵥ x = _
  have he : c.rows o = affineRow (c.rows o none) (fun i => c.rows o (some i)) := by
    funext k
    cases k <;> rfl
  conv => lhs; rw [he]
  rw [affine_evaluation,coeff,add_dotProduct,dotProduct_comm (r.Rᵀ *ᵥ _),
    dotProduct_transpose_mulVec,add_assoc]

def sharp := spread (coeff r c o) ρ

theorem encloses {x : X → ℝ} (hx : Near x v ρ) :
    |(read r c ε x).readings o - (read r c ε v).readings o| ≤ sharp r c o ρ := by
  rw [affine,affine,add_sub_add_left_eq_sub]
  exact linear _ hx

def corner (a : X → ℝ) : X → ℝ :=
  fun i => if 0 ≤ a i then ρ i else -(ρ i)

omit [Fintype X] in
theorem corner_abs (a : X → ℝ) (h : ∀ i, 0 ≤ ρ i) (i : X) :
    |corner ρ a i| = ρ i := by
  unfold corner
  split <;> simp [abs_of_nonneg (h i)]

theorem dot_corner (a : X → ℝ) : a ⬝ᵥ corner ρ a = spread a ρ := by
  unfold dotProduct spread
  refine Finset.sum_congr rfl ?_
  intro i _
  unfold corner
  split
  · rename_i h
    rw [abs_of_nonneg h]
  · rename_i h
    rw [abs_of_neg (lt_of_not_ge h),neg_mul,mul_neg]

/-- Neither endpoint can be improved using just the coordinate intervals. -/
theorem attained (h : ∀ i, 0 ≤ ρ i) :
    ∃ lo hi, Near lo v ρ ∧ Near hi v ρ ∧
      (read r c ε lo).readings o = (read r c ε v).readings o - sharp r c o ρ ∧
      (read r c ε hi).readings o = (read r c ε v).readings o + sharp r c o ρ := by
  let d := corner ρ (coeff r c o)
  refine ⟨v-d,v+d,?_,?_,?_,?_⟩
  · intro i
    rw [Pi.sub_apply,sub_right_comm,sub_self,zero_sub,abs_neg]
    exact (corner_abs _ _ h i).le
  · intro i
    rw [Pi.add_apply,add_sub_cancel_left]
    exact (corner_abs _ _ h i).le
  · rw [affine,affine,dotProduct_sub,dot_corner,sharp]
    ring
  · rw [affine,affine,dotProduct_add,dot_corner,sharp]
    ring

theorem no_wider (h : ∀ i, 0 ≤ ρ i) : sharp r c o ρ ≤ rowRadius r c ρ o := by
  obtain ⟨_,hi,_,hh,_,hu⟩ := attained r c o 0 0 ρ h
  have he := (valid_interval r c 0 0 ρ hh).2.1 o
  have ht : (read r c 0 hi).readings o ≤ (read r c 0 0).readings o + rowRadius r c ρ o :=
    he.2
  rw [hu] at ht
  exact (add_le_add_iff_left _).mp ht

variable [Fintype E] [Fintype I] [DecidableEq E] [DecidableEq X]

theorem full_reading (a : Base E T O I) (P : Matrix X X ℝ)
    (h : a.A.PosDef) (check : Valid (matrix r (prepare a)) P (load r (prepare a)) v ρ)
    (y : E → ℝ) (x : X → ℝ) (he : full a r y x) :
    |(readFull a r ε y x).readings o - (read r (prepare a) ε v).readings o| ≤
      sharp r (prepare a) o ρ := by
  obtain ⟨hu,hn⟩ := enclosure check
  have eq := (certified_query a r h hu ε).2 y x he
  rw [← eq]
  exact encloses r _ o ε v ρ hn

end LocalEdit.Signed
