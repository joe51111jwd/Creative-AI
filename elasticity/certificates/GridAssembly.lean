module

public import LocalInt
public import GridIndex
import Mathlib.Tactic.Ring
import Mathlib.Tactic.FieldSimp
import Mathlib.Tactic.Positivity

/-!
The sum of scattered integer forces is exactly the action of the global
real matrix. The integer stress sum includes all active samples. There is
no external sparse matrix or quadrature table in this checker.
-/

@[expose] public section
noncomputable section
namespace BeamCert.Grid
open Matrix LocalEdit

variable (g : Grid) (m : g.Mask)

theorem map_eq (c : g.Cell) (k : Fin 6) :
    g.B m (c,k) = IntCell.map (m c) k * g.gather c := by
  by_cases h : some k = m c <;> simp [B, IntCell.map, h]

theorem assembly_eq :
    g.K m = ∑ c, (g.gather c)ᵀ * IntCell.stiffness (m c) * g.gather c := by
  rw [K, Elasticity.stiffness, Fintype.sum_prod_type]
  apply Finset.sum_congr rfl
  intro c _
  rw [IntCell.stiffness, Elasticity.stiffness, Matrix.mul_sum, Matrix.sum_mul]
  apply Finset.sum_congr rfl
  intro k _
  simp only [map_eq, Elasticity.element, transpose_mul, Matrix.mul_smul,
    Matrix.smul_mul, Matrix.mul_assoc]

def forces (x : g.ZField) (i : g.Dof) : ℤ :=
  ∑ c, g.part c i (IntCell.force (m c) (g.gatherInt x c))

def moment (x : g.ZField) : ℤ :=
  ∑ c, IntCell.moment (m c) (g.gatherInt x c)

def ratio (x : g.ZField) (d : ℤ) : Replay.Fraction :=
  ⟨4*d^4 + 1000^4 * g.moment m x, 1000^4 * (4*d^4)⟩

theorem assembled_action (x : g.ZField) (d : ℤ) (i : g.Dof) :
    (g.K m *ᵥ g.values x d) i = (g.forces m x i : ℝ) / (6*(d:ℝ)) := by
  rw [g.assembly_eq, sum_mulVec, Finset.sum_apply, forces, Int.cast_sum]
  simp only [div_eq_mul_inv, Finset.sum_mul]
  apply Finset.sum_congr rfl
  intro c _
  have h :
      IntCell.stiffness (m c) *ᵥ (fun k => (g.gatherInt x c k : ℝ) / (d:ℝ)) =
        fun j => (IntCell.force (m c) (g.gatherInt x c) j : ℝ) / (6*(d:ℝ)) :=
    funext (IntCell.force_sound (m c) (g.gatherInt x c) d)
  rw [← mulVec_mulVec, ← mulVec_mulVec, g.gather_correct, h]
  exact g.scatter_correct _ _ _ _

theorem assembled_peak (x : g.ZField) (d : ℤ) (hd : 0 < d) :
    four (g.samples m (g.values x d)) = peak (g.ratio m x d).value := by
  rw [samples, ResidualField.samples, Elasticity.value_eq, Fintype.sum_prod_type]
  have core :
      ∑ c, ∑ k : Fin 6, vm2 (hooke 1 1 (g.B m (c,k) *ᵥ g.values x d)) ^ 2 =
        (g.moment m x : ℝ) / (4*(d:ℝ)^4) := by
    rw [moment, Int.cast_sum]
    simp only [div_eq_mul_inv, Finset.sum_mul]
    apply Finset.sum_congr rfl
    intro c _
    simp only [map_eq, ← mulVec_mulVec, gather_correct]
    exact IntCell.moment_sound (m c) (g.gatherInt x c) d
  rw [core, ratio, Replay.Fraction.value]
  congr 1
  push_cast
  have nz : (d:ℝ) ≠ 0 := by positivity
  field_simp
  ring

end BeamCert.Grid
