module

public import CubeNorm
public import Rows
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring

/-!
Direct assembly on a clamped rectangular grid. The free coordinates have
the lexicographic order x (beginning with station one), y, z, component.
A deletion is represented by a zero strain map at that slot. Consequently
it contributes exactly zero stiffness and zero stress moment.
-/

@[expose] public section
noncomputable section
namespace BeamCert
open Matrix LocalEdit

structure Grid where
  nx : ℕ
  ny : ℕ
  nz : ℕ
  hy : 0 < ny
  hz : 0 < nz

namespace Grid
variable (g : Grid)
abbrev Slice := Fin g.ny × Fin g.nz
abbrev Cell := Fin g.nx × g.Slice
abbrev Tet := g.Cell × Fin 6
abbrev Mask := g.Cell → Option (Fin 6)
abbrev size := g.nx * ((g.ny+1) * ((g.nz+1) * 3))
abbrev Dof := Fin g.size
abbrev Field := g.Dof → ℝ

def encode : (Fin g.nx × Fin (g.ny+1) × Fin (g.nz+1) × Fin 3) ≃ g.Dof :=
  (Equiv.prodCongr (Equiv.refl _) ((Equiv.prodCongr (Equiv.refl _)
     finProdFinEquiv).trans finProdFinEquiv)).trans finProdFinEquiv

def basis (x y z : ℕ) (t : Fin 3) : g.Field :=
  if h : 0 < x ∧ x ≤ g.nx ∧ y ≤ g.ny ∧ z ≤ g.nz then
    Pi.single (g.encode (⟨x-1, by omega⟩, ⟨y, by omega⟩, ⟨z, by omega⟩, t)) 1
  else 0

def read (u : g.Field) (x y z : ℕ) (t : Fin 3) := g.basis x y z t ⬝ᵥ u

theorem clamp (u : g.Field) (y z : ℕ) (t : Fin 3) : g.read u 0 y z t = 0 := by
  simp [read, basis]

theorem free (u : g.Field) (x : Fin g.nx) (y : Fin (g.ny+1))
    (z : Fin (g.nz+1)) (t : Fin 3) :
    g.read u (x.val+1) y.val z.val t = u (g.encode (x, y, z, t)) := by
  have hx : x.val+1 ≤ g.nx := x.isLt
  have hy : y.val ≤ g.ny := Nat.le_of_lt_succ y.isLt
  have hz : z.val ≤ g.nz := Nat.le_of_lt_succ z.isLt
  simp [read, basis, hx, hy, hz, single_dotProduct]

def gather (c : g.Cell) : Matrix (Fin 24) g.Dof ℝ := Matrix.of fun i =>
  g.basis (c.1.val + i.val/12) (c.2.1.val + (i.val/6)%2)
    (c.2.2.val + (i.val/3)%2) ⟨i.val % 3, by omega⟩

def localVec (u : g.Field) (c : g.Cell) : Cube.U := g.gather c *ᵥ u

theorem vertex (u : g.Field) (c : g.Cell) (v : Fin 8) (t : Fin 3) :
    node (g.localVec u c) v t =
      g.read u (c.1.val+v.val/4) (c.2.1.val+(v.val/2)%2) (c.2.2.val+v.val%2) t := by
  unfold node localVec gather mulVec read
  simp only [Matrix.of_apply]
  congr 1
  funext j
  congr 1
  all_goals first | omega | apply Fin.ext; simp only; omega

theorem along (u : g.Field) (c : g.Cell) (j : Fin 4) (t : Fin 3) :
    dx (g.localVec u c) j t =
      g.read u (c.1.val+1) (c.2.1.val+j.val/2) (c.2.2.val+j.val%2) t -
      g.read u c.1.val (c.2.1.val+j.val/2) (c.2.2.val+j.val%2) t := by
  rw [dx, vertex, vertex]
  simp only
  congr 1 <;> congr 1 <;> omega

theorem row_at {y z : ℕ} (hy : y ≤ g.ny) (hz : z ≤ g.nz) :
    ∃ b : g.Slice, ∃ j : Fin 4, b.1.val + j.val/2 = y ∧ b.2.val + j.val%2 = z := by
  have h₁ := g.hy
  have h₂ := g.hz
  refine ⟨(⟨min y (g.ny-1), by omega⟩, ⟨min z (g.nz-1), by omega⟩),
    ⟨2*(y-min y (g.ny-1)) + (z-min z (g.nz-1)), by omega⟩, ?_, ?_⟩ <;> simp only <;> omega

def B (m : g.Mask) (i : g.Tet) : Matrix (Fin 6) g.Dof ℝ :=
  if some i.2 = m i.1 then 0 else Brick.realM (Cube.Data.grad i.2) * g.gather i.1

def K (m : g.Mask) : Matrix g.Dof g.Dof ℝ :=
  Elasticity.stiffness (fun _ => 1) (fun _ => 1) (fun _ => 1/6) (g.B m)

def samples (m : g.Mask) (u : g.Field) : Option g.Tet → ℝ :=
  ResidualField.samples (fun _ => 1) (fun _ => 1) (g.B m) u

theorem psd (m : g.Mask) : (g.K m).PosSemidef :=
  Elasticity.assembly_psd (fun _ => by norm_num) (fun _ => by norm_num)
    (fun _ => by norm_num) (g.B m)

def energy (m : g.Mask) (u : g.Field) (c : g.Cell) := cost (m c) (g.localVec u c)

theorem energy_nn (m : g.Mask) (u : g.Field) (c : g.Cell) : 0 ≤ g.energy m u c := cost_nn _ _

theorem assembly (m : g.Mask) (u : g.Field) : a (g.K m) u u = ∑ c, g.energy m u c := by
  rw [K, Elasticity.assembly_work, Fintype.sum_prod_type]
  apply Finset.sum_congr rfl
  intro c _
  unfold energy cost
  apply Finset.sum_congr rfl
  intro k _
  by_cases h : some k = m c
  · simp [B,h]
  · simp [B,h,strain,localVec,Matrix.mulVec_mulVec]

theorem stress_error (m : g.Mask) (u w : g.Field) :
    ∑ i, (g.samples m u i - g.samples m w i)^2 ≤
      625 * a (g.K m) (u-w) (u-w) :=
  ResidualField.sample_error (fun _ => by norm_num) (fun _ => by norm_num)
    (fun _ => by norm_num) (g.B m) u w

end Grid
end BeamCert
