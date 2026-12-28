module

public import LocalEdit.Counterexample
import Mathlib.Tactic.FieldSimp
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Positivity

/-!
A fixed-stiffness buffer of any positive effective conductance c separates
the edit from a hidden thin element. Parameter h is geometric. The original
reactions on the condensed chain are independent of h. This checks the
condensed algebra, while the conforming P1 realization is documented in audit/.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Buffered

/-- d is one with the deleted support present and zero after deletion. -/
def equilibrium (c h d z x y r : ℝ) : Prop :=
  d*z + c*(z-x) = 1 ∧ c*(z-x) = h*(x-y) ∧
  h*(x-y) = (1+h)*(y-r) ∧ r - (1+h)*(y-r) = 1

def energy (c h z x y r : ℝ) :=
  c*(z-x)^2 + h*(x-y)^2 + (1+h)*(y-r)^2 + r^2

theorem supported (c h z x y r : ℝ) (hc : 0 < c) (hh : 0 < h)
    (nz : ¬ (z=0 ∧ x=0 ∧ y=0 ∧ r=0)) : 0 < energy c h z x y r := by
  by_contra! hneg
  have e1 : c*(z-x)^2 ≤ 0 := by
    unfold energy at hneg
    linarith [mul_nonneg hh.le (sq_nonneg (x-y)),
      mul_nonneg (by linarith : 0 ≤ 1+h) (sq_nonneg (y-r)), sq_nonneg r]
  have zx : z=x := sub_eq_zero.mp (by
    by_contra ne
    exact not_lt.mpr e1 (mul_pos hc (sq_pos_of_ne_zero ne)))
  have e2 : h*(x-y)^2 ≤ 0 := by
    unfold energy at hneg
    linarith [mul_nonneg hc.le (sq_nonneg (z-x)),
      mul_nonneg (by linarith : 0 ≤ 1+h) (sq_nonneg (y-r)), sq_nonneg r]
  have xy : x=y := sub_eq_zero.mp (by
    by_contra ne
    exact not_lt.mpr e2 (mul_pos hh (sq_pos_of_ne_zero ne)))
  have e3 : (1+h)*(y-r)^2 ≤ 0 := by
    unfold energy at hneg
    linarith [mul_nonneg hc.le (sq_nonneg (z-x)), mul_nonneg hh.le (sq_nonneg (x-y)),
      sq_nonneg r]
  have yr : y=r := sub_eq_zero.mp (by
    by_contra ne
    exact not_lt.mpr e3 (mul_pos (by positivity) (sq_pos_of_ne_zero ne)))
  simp [energy, zx, xy, yr] at hneg
  exact nz (by simp [zx,xy,yr,hneg])

theorem old (c h : ℝ) : equilibrium c h 1 1 1 1 1 := by simp [equilibrium]

theorem after_iff (c h z x y r : ℝ) (hc : 0 < c) (hh : 0 < h) :
    equilibrium c h 0 z x y r ↔
      z = x + 1/c ∧ x = y + 1/h ∧ y = r + 1/(1+h) ∧ r = 2 := by
  have hp : 0 < 1+h := by positivity
  constructor
  · rintro ⟨a,b,d,e⟩
    have az : c*(z-x) = 1 := by simpa using a
    have ax : h*(x-y) = 1 := b.symm.trans az
    have ay : (1+h)*(y-r) = 1 := d.symm.trans ax
    have iz : z-x = 1/c := (eq_div_iff hc.ne').mpr (by rw [mul_comm, az])
    have ix : x-y = 1/h := (eq_div_iff hh.ne').mpr (by rw [mul_comm, ax])
    have iy : y-r = 1/(1+h) := (eq_div_iff hp.ne').mpr (by rw [mul_comm, ay])
    exact ⟨by linarith, by linarith, by linarith, by linarith⟩
  · rintro ⟨rfl,rfl,rfl,rfl⟩
    simp [equilibrium, hc.ne', hh.ne', hp.ne']
    norm_num

/-- No numerical upper bounds based solely on the common observed data
can work simultaneously for this family, even with c fixed and known. -/
theorem no_local_bound (U V W : ℝ) :
    ∃ h : ℝ, 0 < h ∧ h < 1/2 ∧ ∀ c : ℝ, 0 < c →
    ∃ z x y r : ℝ, equilibrium c h 1 1 1 1 1 ∧
      equilibrium c h 0 z x y r ∧ U < z ∧ V < z+r ∧
      ∀ M : ℝ, (vm2 (hooke 6 6 (Hidden.strain h 0 0 1 (x-y) 0 0 0)))^2 ≤ M →
        W < peak M := by
  let R := |U|+|V|+|W|+3
  have hr : 2 < R := by unfold R; linarith [abs_nonneg U, abs_nonneg V, abs_nonneg W]
  have hpos : 0 < R := by linarith
  let h := 1/R
  have hh : 0 < h := by unfold h; positivity
  have hs : h < 1/2 := (div_lt_iff₀ hpos).mpr (by linarith)
  have hrh : 1/h = R := by simp [h]
  let y := 2+1/(1+h)
  let x := y+1/h
  refine ⟨h,hh,hs,?_⟩
  intro c hc
  let z := x+1/c
  have hy : 0 < y := by unfold y; positivity
  have hz : R < z := by unfold z x; rw [hrh]; linarith [show 0 < 1/c by positivity]
  refine ⟨z,x,y,2,old _ _,(after_iff _ _ _ _ _ _ hc hh).mpr ⟨rfl,rfl,rfl,rfl⟩,
    ?_,?_,?_⟩
  · unfold R at hz
    linarith [le_abs_self U, abs_nonneg V, abs_nonneg W]
  · unfold R at hz
    linarith [le_abs_self V, abs_nonneg U, abs_nonneg W]
  · intro M hm
    have diff : x-y=R := by unfold x; rw [hrh]; ring
    rw [Hidden.peak_sample, diff] at hm
    have ha : R^2 ≤ Real.sqrt M := Real.le_sqrt_of_sq_le
      ((pow_le_pow_left₀ (sq_nonneg R) (by linarith [sq_nonneg R] : R^2 ≤ 108*R^2) 2).trans hm)
    have hb : R ≤ peak M := Real.le_sqrt_of_sq_le ha
    refine lt_of_lt_of_le ?_ hb
    unfold R
    linarith [le_abs_self W, abs_nonneg U, abs_nonneg V]

end LocalEdit.Buffered

