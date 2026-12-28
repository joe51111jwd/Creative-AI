module

public import LocalEdit.Load
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring
import Mathlib.Tactic.NormNum

/-!
Sound integer tests on bivariate quadratics over the whole real square.
The linear and mixed coefficients here already include a factor two.
-/
@[expose] public section
namespace LocalEdit.Robust

structure Poly where
  c : ℤ
  a : ℤ
  b : ℤ
  d : ℤ
  e : ℤ
  h : ℤ
  deriving DecidableEq

variable (q : Poly)
def Poly.delta (r : Poly) (n k : ℤ) : Poly :=
  ⟨n*q.c-k*r.c,n*q.a-k*r.a,n*q.b-k*r.b,n*q.d-k*r.d,n*q.e-k*r.e,n*q.h-k*r.h⟩

noncomputable def Poly.atLoad (t m : ℝ) :=
  q.c + (q.a:ℝ)*t + q.b*m + q.d*t^2 + q.e*(t*m) + q.h*m^2

def Poly.floor := 1600*q.c-40*|q.a|-40*|q.b|+min q.d 0-|q.e|+min q.h 0

def Poly.increasing :=
  decide (2*|q.d|+|q.e| < 40*q.a ∧ 2*|q.h|+|q.e| < 40*q.b)

def Poly.diagonal (n s : ℤ) :=
  q.c*s^2-(q.a+q.b)*n*s+(q.d+q.e+q.h)*n^2

noncomputable def inside (x : ℝ) : Prop := |x| ≤ 1/40

theorem delta_eq (r : Poly) (n k : ℤ) (t m : ℝ) :
    (q.delta r n k).atLoad t m = n*q.atLoad t m - k*r.atLoad t m := by
  simp only [Poly.delta,Poly.atLoad,Int.cast_sub,Int.cast_mul]
  ring

private theorem term (a : ℝ) {x r : ℝ} (h : |x| ≤ r) : -|a| * r ≤ a*x := by
  have m := mul_le_mul_of_nonneg_left h (abs_nonneg a)
  rw [← abs_mul] at m
  linarith only [m,neg_abs_le (a*x)]

private theorem sqterm (a : ℝ) {x : ℝ} (hx : inside x) :
    min a 0 * (1/40)^2 ≤ a*x^2 := by
  have h : x^2 ≤ (1/40:ℝ)^2 := by
    rw [← sq_abs]
    exact pow_le_pow_left₀ (abs_nonneg _) hx 2
  exact le_trans (mul_le_mul_of_nonpos_left h (min_le_right _ _))
    (mul_le_mul_of_nonneg_right (min_le_left _ _) (sq_nonneg _))

theorem domain_floor {t m : ℝ} (ht : inside t) (hm : inside m) :
    (q.floor:ℝ) ≤ 1600*q.atLoad t m := by
  have u : |t*m| ≤ (1/40:ℝ)*(1/40) := by
    rw [abs_mul]
    exact mul_le_mul ht hm (abs_nonneg _) (by norm_num)
  simp only [Poly.floor,Poly.atLoad,Int.cast_add,Int.cast_mul,Int.cast_sub,Int.cast_min,
    Int.cast_abs,Int.cast_zero,Int.cast_ofNat]
  linarith only [term (q.a:ℝ) ht,term (q.b:ℝ) hm,term (q.e:ℝ) u,
    sqterm (q.d:ℝ) ht,sqterm (q.h:ℝ) hm]

theorem domain_positive (h : 0 < q.floor) {t m : ℝ} (ht : inside t) (hm : inside m) :
    0 < q.atLoad t m := by
  have p : (0:ℝ) < q.floor := by exact_mod_cast h
  linarith only [p,domain_floor q ht hm]

private theorem sum_inside {x y : ℝ} (hx : inside x) (hy : inside y) :
    |x+y| ≤ (1/40:ℝ)+(1/40) := (abs_add_le _ _).trans (add_le_add hx hy)

theorem grow_left (h : q.increasing) {x y m : ℝ} (hx : inside x) (hy : inside y)
    (hm : inside m) (hl : x < y) : q.atLoad x m < q.atLoad y m := by
  unfold Poly.increasing at h
  have hp : 2*|(q.d:ℝ)|+|(q.e:ℝ)| < 40*(q.a:ℝ) := by
    exact_mod_cast (of_decide_eq_true h).1
  have hs : 0 < (q.a:ℝ) + q.d*(x+y) + q.e*m := by
    linarith only [hp,term (q.d:ℝ) (sum_inside hx hy),term (q.e:ℝ) hm]
  unfold Poly.atLoad
  linarith only [mul_pos (sub_pos.mpr hl) hs]

theorem grow_right (h : q.increasing) {x y t : ℝ} (hx : inside x) (hy : inside y)
    (ht : inside t) (hl : x < y) : q.atLoad t x < q.atLoad t y := by
  unfold Poly.increasing at h
  have hp : 2*|(q.h:ℝ)|+|(q.e:ℝ)| < 40*(q.b:ℝ) := by
    exact_mod_cast (of_decide_eq_true h).2
  have hs : 0 < (q.b:ℝ) + q.h*(x+y) + q.e*t := by
    linarith only [hp,term (q.h:ℝ) (sum_inside hx hy),term (q.e:ℝ) ht]
  unfold Poly.atLoad
  linarith only [mul_pos (sub_pos.mpr hl) hs]

theorem diagonal_eq (n s : ℤ) (h : 0 < s) :
    (q.diagonal n s:ℝ) = (s:ℝ)^2 * q.atLoad (-(n:ℝ)/s) (-(n:ℝ)/s) := by
  have hh : (0:ℝ)<s := by exact_mod_cast h
  simp only [Poly.diagonal,Poly.atLoad,Int.cast_sub,Int.cast_add,Int.cast_pow,Int.cast_mul]
  field_simp
  ring

theorem diagonal_continuous : Continuous (fun r : ℝ => q.atLoad (-r) (-r)) := by
  unfold Poly.atLoad
  repeat' first | exact continuous_const | exact continuous_id | apply Continuous.add |
    apply Continuous.mul | apply Continuous.neg

end LocalEdit.Robust
