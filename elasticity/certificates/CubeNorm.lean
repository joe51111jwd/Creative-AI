module

public import LocalEdit.CubeOrder
import Mathlib.Tactic.FinCases
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.NormNum
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Ring

/-!
Bounds on all four x-directed edges of a unit Kuhn cube. The energy
includes the factor 1/6 for volume. We compare with the intact cube
before selecting a path through the edge, since that path may be the
deleted tetrahedron.
-/

@[expose] public section
noncomputable section
open LocalEdit Matrix

namespace BeamCert

def strain (u : Cube.U) (k : Fin 6) : Fin 6 → ℝ :=
  Brick.realM (Cube.Data.grad k) *ᵥ u

def cost (lost : Option (Fin 6)) (u : Cube.U) : ℝ :=
  ∑ k : Fin 6, (1/6 : ℝ) * density 1 1 (if some k = lost then 0 else strain u k)

theorem cost_nn (lost : Option (Fin 6)) (u : Cube.U) : 0 ≤ cost lost u :=
  Finset.sum_nonneg fun _ _ => mul_nonneg (by norm_num)
    (Elasticity.density_nn (by norm_num) (by norm_num) _)

def node (u : Cube.U) (v : Fin 8) (t : Fin 3) : ℝ :=
  u ⟨v.val * 3 + t.val, by omega⟩

def dx (u : Cube.U) (j : Fin 4) (t : Fin 3) : ℝ :=
  node u ⟨j.val + 4, by omega⟩ t - node u ⟨j.val, by omega⟩ t

private theorem piece_work (u : Cube.U) (k : Fin 6) :
    a (Brick.realM (Cube.Data.piece k)) u u = density 1 1 (strain u k) := by
  rw [Cube.pieces, Elasticity.element_work, one_mul]
  rfl

private theorem add_work (u : Cube.U) (M N : Matrix (Fin 24) (Fin 24) ℤ) :
    a (Brick.realM (M + N)) u u = a (Brick.realM M) u u + a (Brick.realM N) u u := by
  rw [Cube.real_add, a, a, a, add_mulVec, dotProduct_add]

private theorem intact (u : Cube.U) :
    a (Brick.realM Cube.whole) u u = 6 * cost none u := by
  rw [Cube.whole, Cube.Data.retained]
  simp [add_work, piece_work, cost, Fin.sum_univ_succ]
  ring

private theorem reinsert (u : Cube.U) (k : Fin 6) :
    cost none u = cost (some k) u + (1/6 : ℝ) * density 1 1 (strain u k) := by
  let f (i : Fin 6) := (1/6 : ℝ) * density 1 1 (strain u i)
  have aux : f k = ∑ i, if i = k then f i else 0 := by simp
  change cost none u = cost _ _ + f k
  rw [aux, cost, cost, ← Finset.sum_add_distrib]
  apply Finset.sum_congr rfl
  intro i _
  by_cases hi : i = k
  · simp [hi, f, density]
  · simp [hi]

private theorem remaining (u : Cube.U) (k : Fin 6) :
    a (Brick.realM (Cube.whole - Cube.Data.piece k)) u u = 6 * cost (some k) u := by
  have h : a (Brick.realM (Cube.whole - Cube.Data.piece k)) u u =
      a (Brick.realM Cube.whole) u u - a (Brick.realM (Cube.Data.piece k)) u u := by
    rw [Brick.real_sub, a, a, a, sub_mulVec, dotProduct_sub]
  rw [h, intact, piece_work, reinsert u k]
  ring

/-- Apply the sharp comparison in the same volume normalization as cost. -/
theorem cost_le (lost : Option (Fin 6)) (u : Cube.U) :
    cost none u ≤ 11 * cost lost u := by
  cases lost with
  | none => linarith only [cost_nn none u]
  | some k =>
    have h := Cube.comparison_all k u
    rw [intact, remaining] at h
    have ratio : 6 + 3 * Real.sqrt 2 ≤ 11 := by
      have : Real.sqrt 2 ≤ 5/3 := by apply Real.sqrt_le_iff.mpr; norm_num
      linarith only [this]
    have step : cost none u ≤ (6 + 3 * Real.sqrt 2) * cost (some k) u := by
      linarith only [h]
    exact step.trans (mul_le_mul_of_nonneg_right ratio (cost_nn _ _))

/-- Includes the density of the missing tetrahedron, when present. -/
theorem density_le (lost : Option (Fin 6)) (u : Cube.U) (k : Fin 6) :
    density 1 1 (strain u k) ≤ 66 * cost lost u := by
  linarith only [reinsert u k, cost_nn (some k) u, cost_le lost u]

/-! The x-coordinate is the high bit of a vertex. Pick one of the six
monotone Kuhn paths containing the edge from j to j+4. The two engineering
shears also involve the difference of the axial component along a y- or
z-edge of this path. Check the 24 integer coefficients of each row. -/

private def path : Fin 4 → Fin 6 := ![0, 4, 2, 3]

private theorem low_bound : ∀ (k : Fin 6) (r : Fin 3), Cube.Data.low k r < 8 := by
  intro k r
  fin_cases k <;> fin_cases r <;> norm_num [Cube.Data.low]

private theorem high_bound : ∀ (k : Fin 6) (r : Fin 3), Cube.Data.high k r < 8 := by
  intro k r
  fin_cases k <;> fin_cases r <;> norm_num [Cube.Data.high]

private def low (j : Fin 4) (t : Fin 3) : Fin 8 :=
  ⟨Cube.Data.low (path j) t, low_bound (path j) t⟩

private def high (j : Fin 4) (t : Fin 3) : Fin 8 :=
  ⟨Cube.Data.high (path j) t, high_bound (path j) t⟩

private def diff (v w : Fin 8) (t : Fin 3) (i : Fin 24) : ℤ :=
  (if i = ⟨v.val * 3 + t.val, by omega⟩ then 1 else 0) -
  (if i = ⟨w.val * 3 + t.val, by omega⟩ then 1 else 0)

private def edge (j : Fin 4) (t : Fin 3) : Fin 24 → ℤ :=
  diff ⟨j.val + 4, by omega⟩ ⟨j.val, by omega⟩ t

private def cross (j : Fin 4) (t : Fin 3) : Fin 24 → ℤ :=
  diff (high j t) (low j t) 0

private theorem columns : ∀ (j : Fin 4) (i : Fin 24),
    Cube.Data.grad (path j) 0 i = edge j 0 i ∧
    Cube.Data.grad (path j) 3 i = edge j 1 i + cross j 1 i ∧
    Cube.Data.grad (path j) 5 i = edge j 2 i + cross j 2 i := by
  decide +kernel

private def evaluate (u : Cube.U) (r : Fin 24 → ℤ) : ℝ :=
  ∑ i, (r i : ℝ) * u i

private theorem eval_diff (u : Cube.U) (v w : Fin 8) (t : Fin 3) :
    evaluate u (diff v w t) = node u v t - node u w t := by
  simp [evaluate, diff, node, sub_mul, Finset.sum_sub_distrib]

private theorem eval_edge (u : Cube.U) (j : Fin 4) (t : Fin 3) :
    evaluate u (edge j t) = dx u j t := eval_diff u _ _ _

private theorem eval_cross (u : Cube.U) (j : Fin 4) (t : Fin 3) :
    evaluate u (cross j t) = node u (high j t) 0 - node u (low j t) 0 :=
  eval_diff u _ _ _

private theorem eval_add (u : Cube.U) (r s : Fin 24 → ℤ) :
    evaluate u (r + s) = evaluate u r + evaluate u s := by
  simp [evaluate, add_mul, Finset.sum_add_distrib]

private theorem components (u : Cube.U) (j : Fin 4) :
    strain u (path j) 0 = dx u j 0 ∧
    strain u (path j) 3 = dx u j 1 + (node u (high j 1) 0 - node u (low j 1) 0) ∧
    strain u (path j) 5 = dx u j 2 + (node u (high j 2) 0 - node u (low j 2) 0) := by
  have row (i : Fin 6) : strain u (path j) i = evaluate u (Cube.Data.grad (path j) i) := rfl
  have h0 : Cube.Data.grad (path j) 0 = edge j 0 := funext fun i => (columns j i).1
  have h3 : Cube.Data.grad (path j) 3 = edge j 1 + cross j 1 :=
    funext fun i => (columns j i).2.1
  have h5 : Cube.Data.grad (path j) 5 = edge j 2 + cross j 2 :=
    funext fun i => (columns j i).2.2
  simp only [row, h0, h3, h5, eval_add, eval_edge, eval_cross, and_self]

private theorem controls (e : Fin 6 → ℝ) :
    2 * e 0 ^ 2 ≤ density 1 1 e ∧
    e 3 ^ 2 ≤ density 1 1 e ∧ e 5 ^ 2 ≤ density 1 1 e := by
  unfold density
  have h := sq_nonneg (e 0 + e 1 + e 2)
  constructor
  · linarith only [h, sq_nonneg (e 1), sq_nonneg (e 2), sq_nonneg (e 3),
      sq_nonneg (e 4), sq_nonneg (e 5)]
  constructor <;> linarith only [h, sq_nonneg (e 0), sq_nonneg (e 1), sq_nonneg (e 2),
    sq_nonneg (e 3), sq_nonneg (e 4), sq_nonneg (e 5)]

/-- The axial component of each x-edge is controlled by the retained energy. -/
theorem axial (lost : Option (Fin 6)) (u : Cube.U) (j : Fin 4) :
    |dx u j 0| ≤ 6 * Real.sqrt (cost lost u) := by
  rw [← (components u j).1]
  apply (sq_le_sq₀ (abs_nonneg _) (by positivity)).mp
  rw [sq_abs, mul_pow, Real.sq_sqrt (cost_nn lost u)]
  linarith only [(controls (strain u (path j))).1, density_le lost u (path j), cost_nn lost u]

private theorem shear_bound (lost : Option (Fin 6)) (u : Cube.U) (k : Fin 6) {x : ℝ}
    (hx : x ^ 2 ≤ density 1 1 (strain u k)) :
    |x| ≤ 9 * Real.sqrt (cost lost u) := by
  apply (sq_le_sq₀ (abs_nonneg _) (by positivity)).mp
  rw [sq_abs, mul_pow, Real.sq_sqrt (cost_nn lost u)]
  linarith only [hx, density_le lost u k, cost_nn lost u]

private theorem undo_shear {x a b C B : ℝ}
    (hs : |x + (a - b)| ≤ C) (ha : |a| ≤ B) (hb : |b| ≤ B) :
    |x| ≤ C + 2*B := by
  rw [abs_le] at hs ha hb ⊢
  constructor <;> linarith only [hs.1, hs.2, ha.1, ha.2, hb.1, hb.2]

/-- Given a bound on all axial nodal values, the shear terms also
control the two transverse components of every x-edge. -/
theorem lateral (lost : Option (Fin 6)) (u : Cube.U) (j : Fin 4) (t : Fin 3)
    {B : ℝ} (h : ∀ v, |node u v 0| ≤ B) :
    |dx u j t| ≤ 9 * Real.sqrt (cost lost u) + 2*B := by
  obtain ⟨_, hxy, hxz⟩ := components u j
  obtain ⟨_, hy, hz⟩ := controls (strain u (path j))
  fin_cases t
  · have hb := (abs_nonneg _).trans (h 0)
    change |dx u j 0| ≤ _
    linarith only [axial lost u j, Real.sqrt_nonneg (cost lost u), hb]
  · have hs := shear_bound lost u (path j) hy
    rw [hxy] at hs
    exact undo_shear hs (h _) (h _)
  · have hs := shear_bound lost u (path j) hz
    rw [hxz] at hs
    exact undo_shear hs (h _) (h _)

end BeamCert
