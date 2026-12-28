module

public import LocalEdit.Board
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.FieldSimp
import Mathlib.Tactic.Ring

/-!
A hypercircle proof for the integer witnesses. All pairings use the
factor 60 built into Beam.tet and Beam.load. There is no assumption
about how the numerical guesses were obtained.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Beam.Broken
open Witness Trial

def Field.X (a : Field) := conform (val a.x)
def Field.Y (a : Field) := up a.y

theorem sum_eq (a : Field) : up (fieldSum a) = a.X + a.Y := by
  funext c i
  exact Int.cast_add _ _

variable {p : Part} {d : ℤ} {f g : Sparse} {a b : Field} {u : State}

theorem lower_cast : (Lower p d f g a b:ℝ) =
    (d:ℝ) * (applyRow (val a.x) g + applyRow (val b.x) f) - p.work a.X b.X := by
  have hx : a.X = up (shared a.x) := rfl
  have hy : b.X = up (shared b.x) := rfl
  rw [Lower,Int.cast_sub,Int.cast_mul,Int.cast_add,row_val,row_val,hx,hy,p.intWork_sound]

theorem upper_cast : (Upper p a b:ℝ) = p.work a.Y b.Y := (p.intWork_sound _ _).symm

theorem gap_cast : (Gap p d f a:ℝ) =
    p.work a.Y a.Y - ((d:ℝ) * (applyRow (val a.x) f + applyRow (val a.x) f) -
      p.work a.X a.X) := by
  rw [Gap,Int.cast_sub,lower_cast,upper_cast]

theorem static (hb : (p.dual b.y).balanced d g) (v : State) :
    p.work (conform v) b.Y = (d:ℝ)*applyRow v g := p.balanced hb v

theorem mixed (a : Field) (hb : (p.dual b.y).balanced d g) :
    p.work a.X b.Y = (d:ℝ)*applyRow (val a.x) g := static hb _

theorem exact_work (he : Trial.Equilibrium p.body f u) (v : State) :
    p.work (conform v) (conform u) = applyRow v f := by
  rw [p.on_conform,equilibrium_work he]

theorem test_work (he : Trial.Equilibrium p.body f u) (a : Field) :
    p.work (conform u) a.X = applyRow (val a.x) f := by
  rw [p.flip]
  exact exact_work he _

theorem gap_norm (ha : (p.dual a.y).balanced d f) :
    p.work (a.Y-a.X) (a.Y-a.X) = (Gap p d f a:ℝ) := by
  rw [p.sub,p.subR,p.subR,p.flip a.Y a.X,mixed a ha,gap_cast]
  ring

/-- Twice the midpoint error, still in numerator units. -/
def twice (u : State) (d : ℤ) (a : Field) :=
  (2*(d:ℝ)) • conform u - (a.X+a.Y)

theorem circle (ha : (p.dual a.y).balanced d f) (he : Trial.Equilibrium p.body f u) :
    p.work (twice u d a) (twice u d a) = (Gap p d f a:ℝ) := by
  simp only [twice,p.sub,p.subR,p.mul,p.mulR,p.add,p.addR,gap_cast]
  rw [p.flip a.Y a.X,p.flip a.Y (conform u),p.flip a.X (conform u),
    exact_work he u,test_work he a,static ha u,mixed a ha]
  ring

theorem signed_identity (ha : (p.dual a.y).balanced d f)
    (hb : (p.dual b.y).balanced d g) (he : Trial.Equilibrium p.body f u) :
    p.work (twice u d a) (b.Y-b.X) = 2*(d:ℝ)^2 * applyRow u g -
      ((Lower p d f g a b:ℝ) + Upper p a b) := by
  simp only [twice,p.sub,p.subR,p.mul,p.add,lower_cast,upper_cast]
  rw [p.flip a.Y b.X,mixed a hb,mixed b ha,static hb u,test_work he b]
  ring

theorem signed_bound (ha : (p.dual a.y).balanced d f)
    (hb : (p.dual b.y).balanced d g) (he : Trial.Equilibrium p.body f u)
    {r : ℤ} (hr : 0 ≤ r ∧ Gap p d f a * Gap p d g b ≤ r^2) :
    |2*(d:ℝ)^2 * applyRow u g - ((Lower p d f g a b:ℝ) + Upper p a b)| ≤ (r : ℝ) := by
  have h := p.cs (twice u d a) (b.Y-b.X)
  rw [circle ha he,gap_norm hb,signed_identity ha hb he] at h
  apply le_of_sq_le_sq _ (by exact_mod_cast hr.1)
  rw [sq_abs]
  exact h.trans (by exact_mod_cast hr.2)

theorem diagonal_bound (ha : (p.dual a.y).balanced d f)
    (he : Trial.Equilibrium p.body f u) :
    (Lower p d f f a a:ℝ) ≤ (d:ℝ)^2 * applyRow u f ∧
      (d:ℝ)^2 * applyRow u f ≤ (Upper p a a:ℝ) := by
  have h := p.nn ((d:ℝ) • conform u - a.X)
  have k := p.nn ((d:ℝ) • conform u - a.Y)
  simp only [p.sub,p.subR,p.mul,p.mulR,exact_work he u,p.flip a.X (conform u),
    p.flip a.Y (conform u),test_work he a,static ha u] at h k
  rw [lower_cast,upper_cast]
  constructor <;> linarith only [h,k]

def midpoint (d : ℤ) (a : Field) := (2*(d:ℝ))⁻¹ • up (fieldSum a)

theorem mid_error (hd : 0 < d) (ha : (p.dual a.y).balanced d f)
    (he : Trial.Equilibrium p.body f u) :
    p.work (conform u - midpoint d a) (conform u - midpoint d a) =
      (Gap p d f a:ℝ)/(2*(d:ℝ))^2 := by
  have hp : 0 < (d:ℝ) := by exact_mod_cast hd
  have hm : (2*(d:ℝ)) • (conform u - midpoint d a) = twice u d a := by
    rw [smul_sub,midpoint,smul_smul,mul_inv_cancel₀ (by positivity),one_smul,sum_eq]
    rfl
  have h := circle ha he
  rw [← hm,p.mul,p.mulR] at h
  rw [eq_div_iff (by positivity)]
  linarith only [h]

end LocalEdit.Beam.Broken
