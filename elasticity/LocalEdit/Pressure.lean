module

public import LocalEdit.StressError
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.FieldSimp

/-!
A bound for the hydrostatic stress jump between conforming P1 elements.
One cannot bound hydrostatic stress by von Mises stress in one arbitrary
cell. Compatibility on a shared face controls its change.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Pressure

abbrev Tensor := Fin 6 → ℝ
abbrev Vec := Fin 3 → ℝ

def normSq (n : Vec) := n 0 ^2+n 1 ^2+n 2 ^2

def p (s : Tensor) := (s 0+s 1+s 2)/3

def directional (s : Tensor) (n : Vec) :=
  s 0*n 0^2 + s 1*n 1^2 + s 2*n 2^2 +
  2*(s 3*n 0*n 1 + s 4*n 1*n 2 + s 5*n 0*n 2) - p s * normSq n

def uniaxial (n : Vec) : Tensor :=
  ![n 0^2,n 1^2,n 2^2,n 0*n 1,n 1*n 2,n 0*n 2]

theorem shifted (s : Tensor) (n : Vec) (t : ℝ) :
    vm2 (s - t • uniaxial n) =
      vm2 s - 3*t*directional s n + t^2*(normSq n)^2 := by
  simp [vm2,uniaxial,directional,p,normSq]
  ring

theorem directional_sq (s : Tensor) {n : Vec} (hn : normSq n = 1) :
    9*(directional s n)^2 ≤ 4*vm2 s := by
  let a := 3 * directional s n / 2
  have h : 0 ≤ vm2 (s - a • uniaxial n) := by unfold vm2; positivity
  rw [shifted,hn] at h
  unfold a at h
  linarith only [h]

theorem directional_bound {s : Tensor} {n : Vec} {M : ℝ} (hn : normSq n = 1)
    (hm : 0 ≤ M) (hs : vm2 s ≤ M^2) :
    -(2*M/3) ≤ directional s n ∧ directional s n ≤ 2*M/3 := by
  have sq : (directional s n)^2 ≤ (2*M/3)^2 := by
    linarith only [hs,directional_sq s hn]
  have cmp := (sq_le_sq₀ (abs_nonneg (directional s n)) (by positivity : 0 ≤ 2*M/3)).mp
    (by rwa [sq_abs])
  exact abs_le.mp cmp

theorem axial {s : Tensor} {M : ℝ} (hm : 0 ≤ M) (hs : vm2 s ≤ M^2) :
    -(2*M/3) ≤ s 2 - p s ∧ s 2 - p s ≤ 2*M/3 := by
  have e := directional_bound (n:=![0,0,1]) (by simp [normSq]) hm hs
  simpa [directional,normSq] using e

/-- Symmetric part of the rank-one jump in displacement gradients, in the
engineering strain coordinates. -/
def change (b n : Vec) : Tensor :=
  ![b 0*n 0,b 1*n 1,b 2*n 2,b 0*n 1+b 1*n 0,b 1*n 2+b 2*n 1,b 0*n 2+b 2*n 0]

def Face (lam mu : ℝ) (s t : Tensor) : Prop := ∃ (e : Tensor) (b n : Vec),
  normSq n = 1 ∧ s = hooke lam mu e ∧ t = hooke lam mu (e+change b n)

theorem jump_identity (lam mu : ℝ) (e : Tensor) (b n : Vec) :
    let s := hooke lam mu e
    let t := hooke lam mu (e+change b n)
    4*mu*normSq n*(p t-p s) = (3*lam+2*mu)*(directional t n-directional s n) := by
  simp [hooke,p,directional,change,normSq]
  ring

theorem jump {s t : Tensor} {M lam mu : ℝ}
    (hmu : 0 < mu) (hb : 0 ≤ 3*lam+2*mu) (hm : 0 ≤ M)
    (hs : vm2 s ≤ M^2) (ht : vm2 t ≤ M^2) (h : Face lam mu s t) :
    p t-p s ≤ (3*lam+2*mu)/(3*mu)*M := by
  obtain ⟨e,b,n,hn,rfl,rfl⟩ := h
  have a := (directional_bound hn hm hs).1
  have c := (directional_bound hn hm ht).2
  have d := jump_identity lam mu e b n
  dsimp only at d
  rw [hn] at d
  rw [div_mul_eq_mul_div,le_div_iff₀ (by positivity : 0 < 3*mu)]
  linarith only [d,mul_le_mul_of_nonneg_left (sub_le_sub c a) hb]

end LocalEdit.Pressure
