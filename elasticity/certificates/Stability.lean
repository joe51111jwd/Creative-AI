module

public import BeamGrid
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Ring

/-!
Quantitative stability and support of the assembled grid, derived from
the six element matrices. No upper bound on the inverse is an input.
-/

@[expose] public section
noncomputable section
namespace BeamCert.Grid
open Matrix LocalEdit
variable (g : Grid) (m : g.Mask) (u : g.Field)

theorem axial_bound {x y z : ℕ} (hx : x ≤ g.nx) (hy : y ≤ g.ny) (hz : z ≤ g.nz) :
    |g.read u x y z 0| ≤ 6 * (Real.sqrt g.nx * Real.sqrt (a (g.K m) u u)) := by
  obtain ⟨b, j, ry, rz⟩ := g.row_at hy hz
  rw [g.assembly]
  have h := row_bound _ (g.energy_nn m u) b 6 0 (by norm_num)
    (fun s => g.read u s y z 0) (g.clamp _ _ _ _) ?_ x hx
  · simpa only [mul_zero, add_zero] using h
  · intro i
    have w := axial (m (i,b)) (g.localVec u (i,b)) j
    rw [g.along] at w
    simp only [ry, rz] at w
    rw [add_zero]
    exact w

theorem vertex_axial (c : g.Cell) (v : Fin 8) :
    |node (g.localVec u c) v 0| ≤
      6 * (Real.sqrt g.nx * Real.sqrt (a (g.K m) u u)) := by
  rw [g.vertex]
  apply g.axial_bound <;> omega

theorem component {x y z : ℕ} (hx : x ≤ g.nx) (hy : y ≤ g.ny)
    (hz : z ≤ g.nz) (t : Fin 3) :
    |g.read u x y z t| ≤ coefficient g.nx * Real.sqrt (a (g.K m) u u) := by
  obtain ⟨b, j, ry, rz⟩ := g.row_at hy hz
  let L := 6 * (Real.sqrt g.nx * Real.sqrt (a (g.K m) u u))
  have step (i : Fin g.nx) :
      |g.read u (i.val+1) y z t - g.read u i.val y z t| ≤
        9 * Real.sqrt (g.energy m u (i, b)) + 2*L := by
    have w := lateral (m (i,b)) (g.localVec u (i,b)) j t (g.vertex_axial m u (i,b))
    rw [g.along] at w
    simp only [ry, rz] at w
    exact w
  have h := row_bound _ (g.energy_nn m u) b 9 (2*L) (by norm_num)
      (fun s => g.read u s y z t) (g.clamp _ _ _ _) step x hx
  rw [← g.assembly] at h
  refine h.trans_eq ?_
  unfold coefficient L
  ring

theorem stable (i : g.Dof) :
    |u i| ≤ coefficient g.nx * Real.sqrt (a (g.K m) u u) := by
  obtain ⟨⟨x,y,z,t⟩, rfl⟩ := g.encode.surjective i
  rw [← g.free u x y z t]
  exact g.component m u x.isLt (Nat.le_of_lt_succ y.isLt) (Nat.le_of_lt_succ z.isLt) t

theorem supported : (g.K m).PosDef := by
  have h := g.psd m
  apply PosDef.of_dotProduct_mulVec_pos h.isHermitian
  intro v hn
  rw [star_trivial]
  change 0 < a (g.K m) v v
  apply (energy_nonneg h v).lt_of_ne
  intro hz
  apply hn
  funext i
  have hh := g.stable m v i
  rw [← hz, Real.sqrt_zero, mul_zero] at hh
  exact abs_nonpos_iff.mp hh

def solution (f : g.Field) := (g.K m)⁻¹ *ᵥ f

theorem solves (f : g.Field) : g.K m *ᵥ g.solution m f = f := by
  rw [solution, mulVec_mulVec, mul_nonsing_inv _
    ((Matrix.isUnit_iff_isUnit_det _).mp (g.supported m).isUnit), one_mulVec]

theorem only_solution (f : g.Field) : ∃! w, g.K m *ᵥ w = f :=
  ⟨g.solution m f, g.solves m f, fun _ h =>
    Matrix.mulVec_injective_of_isUnit (g.supported m).isUnit (h.trans (g.solves m f).symm)⟩

end BeamCert.Grid
