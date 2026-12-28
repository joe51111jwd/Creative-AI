module

public import Stability
import Mathlib.Tactic.FinCases
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.NormNum
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Ring

/-!
A bending witness on the actual clamped n × 2 × 2 Grid.

The nodal values are ((1-y)x, x²/2, 0). The quadratic profile supplies
the nodal data only. Every tetrahedron uses the discrete P1 strain matrix.
The intact energy is 7n, while the tip displacement grows as n²/2.
-/

@[expose] public section
noncomputable section
open LocalEdit Matrix

namespace BeamCert.Rect

def beam (n : ℕ) : Grid := ⟨n, 2, 2, by decide, by decide⟩

def intact (n : ℕ) : (beam n).Mask := fun _ => none

def profile (x y : ℕ) : Fin 3 → ℝ :=
  ![(1 - (y : ℝ)) * x, (x : ℝ)^2 / 2, 0]

/-- The free stations are numbered from zero, starting at physical x = 1. -/
def bend (n : ℕ) : (beam n).Field := fun i =>
  let r := (beam n).encode.symm i
  profile (r.1.val + 1) r.2.1.val r.2.2.2

theorem read_bend (n : ℕ) {x y z : ℕ} (hx : x ≤ n) (hy : y ≤ 2)
    (hz : z ≤ 2) (t : Fin 3) :
    (beam n).read (bend n) x y z t = profile x y t := by
  cases x with
  | zero =>
    rw [Grid.clamp]
    fin_cases t <;> simp [profile]
  | succ x =>
    have h := (beam n).free (bend n) ⟨x, hx⟩
      ⟨y, Nat.lt_succ_of_le hy⟩ ⟨z, Nat.lt_succ_of_le hz⟩ t
    simpa only [bend, Equiv.symm_apply_apply] using h

/-- One free y component on the end face. -/
def tip {n : ℕ} (hn : 0 < n) : (beam n).Dof :=
  (beam n).encode (⟨n - 1, show n - 1 < n by omega⟩, 0, 0, 1)

theorem tip_value {n : ℕ} (hn : 0 < n) :
    bend n (tip hn) = (n : ℝ)^2 / 2 := by
  simp [bend, tip, profile, Nat.sub_add_cancel hn]

/-- Local nodal data at an arbitrary z position. -/
def cell (x y : ℕ) : Cube.U := fun j =>
  profile (x + j.val / 12) (y + (j.val / 6) % 2) ⟨j.val % 3, by omega⟩

theorem restriction (n : ℕ) (c : (beam n).Cell) :
    (beam n).localVec (bend n) c = cell c.1.val c.2.1.val := by
  funext j
  change (beam n).read (bend n) (c.1.val + j.val/12)
      (c.2.1.val + (j.val/6)%2) (c.2.2.val + (j.val/3)%2)
      ⟨j.val % 3, by omega⟩ = _
  have hx : c.1.val < n := c.1.isLt
  have hy : c.2.1.val < 2 := c.2.1.isLt
  have hz : c.2.2.val < 2 := c.2.2.isLt
  rw [read_bend n (by omega) (by omega) (by omega)]
  rfl

/-! ## Energy of one cube -/

private def slot (v : ℕ) (t : Fin 3) : Fin 24 := Fin.ofNat 24 (3*v + t.val)

private def changeAlong (u : Cube.U) (k : Fin 6) (t r : Fin 3) : ℝ :=
  u (slot (Cube.Data.high k r) t) - u (slot (Cube.Data.low k r) t)

private theorem coefficients : ∀ (t r : Fin 3) (k : Fin 6) (j : Fin 24),
    Cube.Data.partialEntry t r k j =
      (if j = slot (Cube.Data.high k r) t then 1 else 0) -
      (if j = slot (Cube.Data.low k r) t then 1 else 0) := by
  decide +kernel

private theorem row (u : Cube.U) (k : Fin 6) (t r : Fin 3) :
    (∑ j, (Cube.Data.partialEntry t r k j : ℝ) * u j) = changeAlong u k t r := by
  simp [coefficients, changeAlong, sub_mul, Finset.sum_sub_distrib]

private theorem rows (u : Cube.U) (k : Fin 6) :
    let p := changeAlong u k
    strain u k =
      ![p 0 0, p 1 1, p 2 2, p 0 1 + p 1 0, p 1 2 + p 2 1, p 0 2 + p 2 0] := by
  funext i
  fin_cases i <;>
    simp [strain, Brick.realM, mulVec, dotProduct, Cube.Data.grad, add_mul,
      Finset.sum_add_distrib, row]

/-- One exactly when x precedes y on the Kuhn path. -/
def firstX : Fin 6 → ℕ := ![1, 1, 0, 0, 1, 0]

private def firstY : Fin 6 → ℕ := ![0, 0, 1, 1, 0, 1]

private theorem order : ∀ k, firstX k + firstY k = 1 := by decide +kernel

/-- The field is independent of z, so a local coordinate needs only
the x and y offsets and the displacement component. -/
private def address (j : Fin 24) : ℕ × ℕ × Fin 3 :=
  (j.val / 12, (j.val / 6) % 2, ⟨j.val % 3, by omega⟩)

private def here (x y : ℕ) (a : ℕ × ℕ × Fin 3) : ℝ :=
  profile (x + a.1) (y + a.2.1) a.2.2

private def high (k : Fin 6) (t r : Fin 3) := address (slot (Cube.Data.high k r) t)
private def low (k : Fin 6) (t r : Fin 3) := address (slot (Cube.Data.low k r) t)

private theorem offsets : ∀ (k : Fin 6) (t : Fin 3),
    high k t 0 = (1, firstY k, t) ∧ low k t 0 = (0, firstY k, t) ∧
    high k t 1 = (firstX k, 1, t) ∧ low k t 1 = (firstX k, 0, t) ∧
    high k t 2 = low k t 2 := by
  decide +kernel

private theorem along_x (x y : ℕ) (k : Fin 6) (t : Fin 3) :
    changeAlong (cell x y) k t 0 =
      profile (x + 1) (y + firstY k) t - profile x (y + firstY k) t := by
  change here x y (high k t 0) - here x y (low k t 0) = _
  rw [(offsets k t).1, (offsets k t).2.1]
  rfl

private theorem along_y (x y : ℕ) (k : Fin 6) (t : Fin 3) :
    changeAlong (cell x y) k t 1 =
      profile (x + firstX k) (y + 1) t - profile (x + firstX k) y t := by
  change here x y (high k t 1) - here x y (low k t 1) = _
  rw [(offsets k t).2.2.1, (offsets k t).2.2.2.1]
  rfl

private theorem along_z (x y : ℕ) (k : Fin 6) (t : Fin 3) :
    changeAlong (cell x y) k t 2 = 0 := by
  change here x y (high k t 2) - here x y (low k t 2) = _
  rw [(offsets k t).2.2.2.2, sub_self]

/-- The only potentially nonzero terms are the axial strain and xy shear.
The shear alternates between -1/2 and 1/2. -/
theorem cell_strain (x y : ℕ) (k : Fin 6) :
    strain (cell x y) k = ![(firstX k : ℝ) - y, 0, 0, 1/2 - (firstX k : ℝ), 0, 0] := by
  have ho : (firstX k : ℝ) + firstY k = 1 := by exact_mod_cast order k
  have hy : (firstY k : ℝ) = 1 - firstX k := by linarith only [ho]
  rw [rows]
  simp only [along_x, along_y, along_z]
  funext i
  fin_cases i <;> norm_num [profile, hy] <;> ring

theorem cell_density (x y : ℕ) (k : Fin 6) :
    density 1 1 (strain (cell x y) k) = 3 * ((firstX k : ℝ) - y)^2 + 1/4 := by
  rw [cell_strain]
  fin_cases k <;> norm_num [firstX, density] <;> ring

/-- In either transverse layer, three paths have zero axial strain and
three have unit absolute axial strain. Each path has volume 1/6. -/
theorem cell_cost (x y : ℕ) (hy : y < 2) : cost none (cell x y) = 7/4 := by
  simp only [cost, reduceCtorEq, ite_false, Fin.sum_univ_six, cell_density]
  rcases (show y = 0 ∨ y = 1 by omega) with rfl | rfl <;> norm_num [firstX]

/-! ## Assembled lower bound -/

theorem cell_energy (n : ℕ) (c : (beam n).Cell) :
    (beam n).energy (intact n) (bend n) c = 7/4 := by
  rw [Grid.energy, restriction]
  exact cell_cost _ _ c.2.1.isLt

theorem beam_energy (n : ℕ) :
    a ((beam n).K (intact n)) (bend n) (bend n) = 7 * (n : ℝ) := by
  rw [Grid.assembly]
  simp only [cell_energy, Finset.sum_const, Finset.card_univ, nsmul_eq_mul]
  change (Fintype.card (Fin n × Fin 2 × Fin 2) : ℝ) * (7/4) = _
  simp only [Fintype.card_prod, Fintype.card_fin, Nat.cast_mul, Nat.cast_ofNat]
  ring

/-- Even a bound for this single transverse tip coordinate requires
a coefficient at least n√n / (2√7). -/
theorem tip_lower_bound {n : ℕ} (hn : 0 < n) {C : ℝ}
    (h : ∀ v : (beam n).Field, |v (tip hn)| ≤
      C * Real.sqrt (a ((beam n).K (intact n)) v v)) :
    (n : ℝ) * Real.sqrt n ≤ 2 * Real.sqrt 7 * C := by
  have hn' : 0 < (n : ℝ) := by exact_mod_cast hn
  have hs : 0 < Real.sqrt n := Real.sqrt_pos.mpr hn'
  have hv := h (bend n)
  rw [tip_value, beam_energy, abs_of_nonneg (by positivity),
    Real.sqrt_mul (by norm_num : (0:ℝ) ≤ 7)] at hv
  apply (mul_le_mul_iff_left₀ hs).mp
  rw [mul_assoc (n : ℝ), ← sq, Real.sq_sqrt hn'.le]
  linarith only [hv]

/-- Lower bound for every coefficient satisfying the actual Grid.stable
inequality on the intact n × 2 × 2 grid. -/
theorem stability_lower_bound {n : ℕ} (hn : 0 < n) {C : ℝ}
    (h : ∀ (v : (beam n).Field) (i : (beam n).Dof),
      |v i| ≤ C * Real.sqrt (a ((beam n).K (intact n)) v v)) :
    (n : ℝ) * Real.sqrt n ≤ 2 * Real.sqrt 7 * C :=
  tip_lower_bound hn (fun v => h v (tip hn))

theorem coefficient_lower_bound {n : ℕ} (hn : 0 < n) :
    (n : ℝ) * Real.sqrt n ≤ 2 * Real.sqrt 7 * coefficient n :=
  stability_lower_bound hn ((beam n).stable (intact n))

end BeamCert.Rect
