module

public import LocalEdit.CubeOrder
public import Mathlib.LinearAlgebra.Matrix.Determinant.Basic
import Mathlib.Tactic.Abel
import Mathlib.Tactic.FinCases
import Mathlib.Tactic.NormNum

/-!
Geometry of the unit Kuhn tetrahedra and their vector-valued P1 elements.

The geometric definitions do not use the stored strain matrices or their
edge lists. The path tables give actual vertex numbers. The path-step
identity, interpolation and signed determinant are checked before the
comparison with Cube.Data.grad.
-/

@[expose] public section
open LocalEdit Matrix

namespace BeamCert.Affine

abbrev Vec := Fin 3 → ℝ
abbrev Tensor := Matrix (Fin 3) (Fin 3) ℝ
abbrev Data := Fin 4 → Vec

/-- Cartesian digits of a cube vertex in x,y,z order. -/
def digit (v : Fin 8) : Fin 3 → ℕ := ![v.val / 4, (v.val / 2) % 2, v.val % 2]

theorem numbering (v : Fin 8) :
    4 * digit v 0 + 2 * digit v 1 + digit v 2 = v.val := by
  fin_cases v <;> decide +kernel

theorem binary (v : Fin 8) (i : Fin 3) : digit v i = 0 ∨ digit v i = 1 := by
  fin_cases v <;> fin_cases i <;> decide +kernel

/-- The four path vertices, visited from 000 to 111. -/
def vertex : Fin 6 → Fin 4 → Fin 8 :=
  ![![0,4,6,7], ![0,4,5,7], ![0,2,6,7], ![0,2,3,7], ![0,1,5,7], ![0,1,3,7]]

/-- Direction of each successive step. The order is xyz, xzy, yxz, yzx, zxy, zyx. -/
def axis : Fin 6 → Fin 3 → Fin 3 :=
  ![![0,1,2], ![0,2,1], ![1,0,2], ![1,2,0], ![2,0,1], ![2,1,0]]

/-- Position along the path of the step in a given Cartesian direction. -/
def step : Fin 6 → Fin 3 → Fin 3 :=
  ![![0,1,2], ![0,2,1], ![1,0,2], ![2,0,1], ![1,2,0], ![2,1,0]]

theorem step_axis : ∀ k i, step k (axis k i) = i := by decide +kernel

theorem axis_step : ∀ k i, axis k (step k i) = i := by decide +kernel

theorem vertex_injective (k : Fin 6) : Function.Injective (vertex k) := by
  intro i j
  exact (by decide +kernel : ∀ a b c, vertex a b = vertex a c → b = c) k i j

private theorem step_digit : ∀ (k : Fin 6) (r i : Fin 3),
    digit (vertex k r.succ) i =
      digit (vertex k r.castSucc) i + if i = axis k r then 1 else 0 := by
  decide +kernel

noncomputable section

def point (k : Fin 6) (p : Fin 4) : Vec := fun i => digit (vertex k p) i

theorem origin (k : Fin 6) : point k 0 = 0 := by
  have h : vertex k 0 = 0 := (by decide +kernel : ∀ a, vertex a 0 = 0) k
  funext i
  fin_cases i <;> norm_num [point, h, digit]

/-- Consecutive vertices differ by the specified *positive* Cartesian unit vector. -/
theorem path_step (k : Fin 6) (r : Fin 3) :
    point k r.succ - point k r.castSucc = Pi.single (axis k r) 1 := by
  funext i
  simp only [point, Pi.sub_apply, step_digit, Pi.single_apply]
  by_cases h : i = axis k r <;> simp [h]

/-- The columns are the three edges from the first vertex, in path order. -/
def edgeMatrix (k : Fin 6) : Tensor :=
  Matrix.of fun i j => point k j.succ i - point k 0 i

def orientation : Fin 6 → ℤ := ![1, -1, -1, 1, 1, -1]

private def edges (k : Fin 6) : Matrix (Fin 3) (Fin 3) ℤ :=
  Matrix.of fun i j => (digit (vertex k j.succ) i : ℤ) - (digit (vertex k 0) i : ℤ)

private theorem int_det : ∀ k, (edges k).det = orientation k := by
  simp_rw [Matrix.det_fin_three]
  decide +kernel

theorem determinant (k : Fin 6) : (edgeMatrix k).det = (orientation k : ℝ) := by
  have h : edgeMatrix k = (edges k).map (fun x => (x : ℝ)) := by
    ext i j
    simp [edgeMatrix, point, edges]
  rw [h, ← Int.cast_det, int_det]

theorem det_sign (k : Fin 6) : (edgeMatrix k).det = 1 ∨ (edgeMatrix k).det = -1 := by
  rw [determinant]
  fin_cases k <;> norm_num [orientation]

/-- Tetrahedral volume defined by the unsigned scalar triple product divided by 3!. -/
def volume (k : Fin 6) : ℝ := |(edgeMatrix k).det| / 6

theorem volume_eq (k : Fin 6) : volume k = 1/6 := by
  rcases det_sign k with h | h <;> simp [volume, h]

/-! ## Affine interpolation

The first index of a gradient is the displacement component. The second
is the coordinate of differentiation. -/

def field (b : Vec) (M : Tensor) (x : Vec) : Vec := b + M *ᵥ x

def sample (k : Fin 6) (f : Vec → Vec) : Data := fun p => f (point k p)

def gradient (k : Fin 6) (z : Data) : Tensor :=
  Matrix.of fun t i => z (step k i).succ t - z (step k i).castSucc t

def interpolate (k : Fin 6) (z : Data) : Vec → Vec := field (z 0) (gradient k z)

private theorem along_step (k : Fin 6) (b : Vec) (M : Tensor) (r : Fin 3) :
    field b M (point k r.succ) - field b M (point k r.castSucc) = M.col (axis k r) := by
  rw [field, field, add_sub_add_left_eq_sub, ← mulVec_sub, path_step, mulVec_single_one]

/-- The interpolant takes the prescribed displacement at each of the four vertices. -/
theorem nodal (k : Fin 6) (z : Data) (p : Fin 4) :
    interpolate k z (point k p) = z p := by
  induction p using Fin.induction with
  | zero => simp [interpolate, field, origin]
  | succ r ih =>
    have h := along_step k (z 0) (gradient k z) r
    have col : (gradient k z).col (axis k r) = z r.succ - z r.castSucc := by
      funext t
      simp [gradient, Matrix.col, step_axis]
    unfold interpolate at ih ⊢
    rw [col, ih] at h
    exact sub_left_inj.mp h

/-- Recover the entire linear part, including the skew part. -/
theorem exact_gradient (k : Fin 6) (b : Vec) (M : Tensor) :
    gradient k (sample k (field b M)) = M := by
  ext t i
  have h := along_step k b M (step k i)
  rw [axis_step] at h
  exact congrFun h t

theorem reproduce (k : Fin 6) (b : Vec) (M : Tensor) :
    interpolate k (sample k (field b M)) = field b M := by
  unfold interpolate
  rw [exact_gradient]
  have h : sample k (field b M) 0 = b := by simp [sample, field, origin]
  rw [h]

/-- Each assignment of four vectors has exactly one affine extension. -/
theorem unisolvent (k : Fin 6) (z : Data) :
    ∃! p : Vec × Tensor, sample k (field p.1 p.2) = z := by
  refine ⟨(z 0, gradient k z), funext (nodal k z), ?_⟩
  rintro ⟨b, M⟩ h
  change sample k (field b M) = z at h
  subst z
  apply Prod.ext
  · simp [sample, field, origin]
  · exact (exact_gradient k b M).symm

/-- Every coordinate increment is exactly linear, at every base point. -/
theorem increment (k : Fin 6) (z : Data) (x : Vec) (t i : Fin 3) (h : ℝ) :
    interpolate k z (x + h • Pi.single i 1) t - interpolate k z x t =
      h * gradient k z t i := by
  simp only [interpolate, field, mulVec_add, mulVec_smul, mulVec_single_one,
    Pi.add_apply, Pi.smul_apply, smul_eq_mul, Matrix.col]
  abel

theorem difference_quotient (k : Fin 6) (z : Data) (x : Vec) (t i : Fin 3)
    {h : ℝ} (hh : h ≠ 0) :
    (interpolate k z (x + h • Pi.single i 1) t - interpolate k z x t) / h =
      gradient k z t i := by
  rw [increment, mul_div_cancel_left₀ _ hh]

/-! ## From the geometric P1 field to the stored strain operator -/

/-- Vertex-major ordering of the three displacement components. -/
def dof (k : Fin 6) (p : Fin 4) (t : Fin 3) : Fin 24 :=
  ⟨3 * (vertex k p).val + t.val, by omega⟩

def values (k : Fin 6) (u : Cube.U) : Data := fun p t => u (dof k p t)

/-- Normal strains followed by the engineering shears xy, yz and xz. -/
def engineering (M : Tensor) : Fin 6 → ℝ :=
  ![M 0 0, M 1 1, M 2 2, M 0 1 + M 1 0, M 1 2 + M 2 1, M 0 2 + M 2 0]

/-- Column j is the strain of the affine interpolant of the j-th unit
nodal field. Columns at vertices outside the tetrahedron vanish. -/
def p1Matrix (k : Fin 6) : Matrix (Fin 6) (Fin 24) ℝ :=
  Matrix.of fun r j => engineering (gradient k (values k (Pi.single j 1))) r

private def coefficient (k : Fin 6) (t i : Fin 3) (j : Fin 24) : ℤ :=
  (if j = dof k (step k i).succ t then 1 else 0) -
  (if j = dof k (step k i).castSucc t then 1 else 0)

/-- Compare all directed differences to the encoded integer operators.
The statement has no trial field and quantifies over all 24 columns. -/
private theorem row_check : ∀ (t i : Fin 3) (k : Fin 6) (j : Fin 24),
    Cube.Data.partialEntry t i k j = coefficient k t i j := by
  decide +kernel

private theorem evaluate (u : Cube.U) (k : Fin 6) (t i : Fin 3) :
    (∑ j, (Cube.Data.partialEntry t i k j : ℝ) * u j) =
      gradient k (values k u) t i := by
  simp [row_check, coefficient, sub_mul, Finset.sum_sub_distrib, gradient, values]

/-- For every cube displacement, the stored operator returns the engineering
strain of the unique affine interpolant on the stated tetrahedron. -/
theorem grad_sound (k : Fin 6) (u : Cube.U) :
    Brick.realM (Cube.Data.grad k) *ᵥ u = engineering (gradient k (values k u)) := by
  funext i
  fin_cases i <;>
    simp [Brick.realM, mulVec, dotProduct, Cube.Data.grad, add_mul,
      Finset.sum_add_distrib, evaluate, engineering]

/-- Equality of matrices, obtained by testing the operator on the nodal basis. -/
theorem matrix_eq (k : Fin 6) : Brick.realM (Cube.Data.grad k) = p1Matrix k := by
  ext i j
  have h := grad_sound k (Pi.single j 1)
  rw [mulVec_single_one] at h
  exact congrFun h i

/-- The conclusion also applies to any independently specified affine
field matching the four vertices, regardless of the other cube values. -/
theorem affine_strain (k : Fin 6) (u : Cube.U) (b : Vec) (M : Tensor)
    (fit : ∀ p t, field b M (point k p) t = u (dof k p t)) :
    Brick.realM (Cube.Data.grad k) *ᵥ u = engineering M := by
  have h : sample k (field b M) = values k u := funext fun p => funext (fit p)
  rw [grad_sound, ← h, exact_gradient]

/-- Cube.Data.piece is stored at six times the physical stiffness. -/
theorem stiffness_eq (k : Fin 6) :
    (1/6 : ℝ) • Brick.realM (Cube.Data.piece k) =
      Elasticity.element 1 1 (volume k) (p1Matrix k) := by
  rw [Cube.pieces, matrix_eq, volume_eq, Elasticity.element, one_smul]
  rfl

end

end BeamCert.Affine
