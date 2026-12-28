module

public import LocalEdit.LoadPolynomial
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.FieldSimp

/-!
Response systems and trial fields for three loads. The force work and the
energy of a field affine in the two perturbation parameters are quadratic.
A single exact comparison can therefore exclude an open continuum of loads.
-/
@[expose] public section
open LocalEdit.Beam LocalEdit.Beam.Broken LocalEdit.Trial LocalEdit.Witness
namespace LocalEdit.Robust

structure Triple where
  x : Z
  y : Z
  z : Z

variable (a : Triple)

noncomputable def Triple.field (t m : ℝ) := combine t m (val a.x) (val a.y) (val a.z)

/-- The coefficient matrix is evaluated without using mechanical symmetry. -/
def Triple.force : Poly :=
  ⟨dot a.x load, dot a.y load + dot a.x tip, dot a.z load + dot a.x middle,
    dot a.y tip, dot a.z tip + dot a.y middle, dot a.z middle⟩

theorem force_poly (t m : ℝ) : a.force.atLoad t m = forceAt t m (a.field t m) := by
  simp only [Triple.force,Poly.atLoad,forceAt,Triple.field,combine,row_add,row_smul,
    row_val,Int.cast_add]
  ring

theorem linear_int (s : ℝ) (t m : ℝ) : forceAt t m (s • a.field t m) = s*a.force.atLoad t m := by
  rw [force_poly,forceAt,forceAt,row_smul,row_smul,row_smul]
  ring

def Triple.solves (d : Choice) (n : ℤ) :=
  valid (model d) load ⟨a.x,n⟩ ∧ valid (model d) tip ⟨a.y,n⟩ ∧
    valid (model d) middle ⟨a.z,n⟩

theorem field_scale (z : Z) (n : ℤ) :
    (FieldData.mk z n).u = (n:ℝ)⁻¹ • val z := by
  funext i
  simp only [FieldData.u,Pi.smul_apply,smul_eq_mul,val,div_eq_inv_mul]

theorem exact_value {d : Choice} {n : ℤ} (h : a.solves d n) (t m : ℝ) :
    60*(n:ℝ)*compliance d t m = a.force.atLoad t m := by
  obtain ⟨hx,hy,hz⟩ := h
  have hp : (0:ℝ) < n := by exact_mod_cast (of_decide_eq_true hx).1
  have k := value (combine_ok (valid_sound hx) (valid_sound hy) (valid_sound hz) t m)
  have he : combine t m (FieldData.mk a.x n).u (FieldData.mk a.y n).u
      (FieldData.mk a.z n).u = (n:ℝ)⁻¹ • a.field t m := by
    simp only [field_scale,Triple.field,combine,smul_add,smul_smul,mul_comm]
  rw [he,linear_int] at k
  field_simp at k
  linarith only [k]

theorem cost_val (z : Z) (s : Tree) : energy (val z) s = (cost z s : ℝ) := by
  induction s with
  | empty => simp [energy,cost]
  | square w r => simp only [energy,cost,row_val,Int.cast_mul,Int.cast_pow,Int.cast_natCast]
  | join s t h k => rw [energy,cost,h,k,Int.cast_add]

theorem cast_add_val (x y : Z) : val (x+y) = val x + val y := by
  funext i
  exact Int.cast_add _ _

theorem polar (x y : Z) (s : Tree) :
    (cost (x+y) s:ℝ) = cost x s + (cost y s:ℝ) + 2*bil (val x) (val y) s := by
  rw [← cost_val,cast_add_val,← bil_self,bil_add,bil_flip (val x) (_+_),bil_flip (val y) (_+_),
    bil_add,bil_add,bil_self,bil_self,bil_flip (val y) (val x),cost_val,cost_val]
  ring

def energyData (A B C AB AC BC : ℤ) : Poly :=
  ⟨A,AB-A-B,AC-A-C,B,BC-B-C,C⟩

def Triple.energyCoeffs (s : Tree) :=
  energyData (cost a.x s) (cost a.y s) (cost a.z s)
    (cost (a.x+a.y) s) (cost (a.x+a.z) s) (cost (a.y+a.z) s)

set_option maxHeartbeats 800000
theorem energy_poly (s : Tree) (t m : ℝ) :
    (a.energyCoeffs s).atLoad t m = energy (a.field t m) s := by
  simp only [Triple.energyCoeffs,energyData,Poly.atLoad,Int.cast_sub,polar]
  have addR (x y z : State) : bil z (x+y) s = bil z x s + bil z y s := by
    rw [bil_flip,bil_add,bil_flip x z,bil_flip y z]
  have mulR (x y : State) (r : ℝ) : bil y (r • x) s = r * bil y x s := by
    rw [bil_flip,bil_smul,bil_flip x y]
  rw [← bil_self]
  simp only [Triple.field,combine,bil_add,bil_smul,addR,mulR,bil_self,cost_val,
    bil_flip (val a.y) (val a.x),bil_flip (val a.z) (val a.x),bil_flip (val a.z) (val a.y)]
  ring

theorem trial_poly (d : Choice) (t m : ℝ) :
    (a.force.delta (a.energyCoeffs (model d)) (2*denom) 1).atLoad t m ≤
      60*(denom:ℝ)^2 * compliance d t m := by
  have hp : (0:ℝ) < denom := by norm_num [denom]
  have k := trial d t m ((denom:ℝ)⁻¹ • a.field t m)
  rw [linear_int,energy_smul,← energy_poly] at k
  field_simp at k
  rw [delta_eq,Int.cast_mul,Int.cast_ofNat,Int.cast_one]
  linarith only [k]

end LocalEdit.Robust
