module

public import Stability

/-!
Integer indices for gathering nodal coordinates and adding local forces.
The reverse lookup returns at most one position per cube and free coordinate.
-/

@[expose] public section
noncomputable section
namespace BeamCert.Grid
open Matrix LocalEdit

variable (g : Grid)

abbrev ZField := g.Dof → ℤ

def values (z : g.ZField) (d : ℤ) : g.Field := fun i => (z i:ℝ)/(d:ℝ)

def readInt (z : g.ZField) (x y w : ℕ) (t : Fin 3) : ℤ :=
  if h : 0 < x ∧ x ≤ g.nx ∧ y ≤ g.ny ∧ w ≤ g.nz then
    z (g.encode (⟨x-1, by omega⟩, ⟨y, by omega⟩, ⟨w, by omega⟩, t))
  else 0

def gatherInt (z : g.ZField) (c : g.Cell) (j : Fin 24) : ℤ :=
  g.readInt z (c.1.val+j.val/12) (c.2.1.val+(j.val/6)%2)
    (c.2.2.val+(j.val/3)%2) ⟨j.val%3,by omega⟩

theorem gather_correct (z : g.ZField) (c : g.Cell) (d : ℤ) :
    g.gather c *ᵥ g.values z d = fun j => (g.gatherInt z c j : ℝ) / (d:ℝ) := by
  funext j
  simp only [gather, mulVec, Matrix.of_apply, gatherInt, readInt, basis]
  split <;> simp [values, single_dotProduct]

def slot (c : g.Cell) (i : g.Dof) : Option (Fin 24) :=
  let v := g.encode.symm i
  let x := v.1.val+1
  let y := v.2.1.val
  let z := v.2.2.1.val
  let a := c.1.val
  let b := c.2.1.val
  let h := c.2.2.val
  if cond : a ≤ x ∧ x ≤ a+1 ∧ b ≤ y ∧ y ≤ b+1 ∧ h ≤ z ∧ z ≤ h+1 then
    some ⟨12*(x-a) + 6*(y-b) + 3*(z-h) + v.2.2.2.val, by omega⟩
  else none

theorem incidence (c : g.Cell) (j : Fin 24) (i : g.Dof) :
    g.gather c j i = if g.slot c i = some j then 1 else 0 := by
  obtain ⟨⟨x,y,z,t⟩,rfl⟩ := g.encode.surjective i
  simp only [gather, Matrix.of_apply, basis, slot, Equiv.symm_apply_apply]
  split
  · rw [Pi.single_apply]
    simp only [Equiv.apply_eq_iff_eq, Prod.mk.injEq, Fin.ext_iff]
    split_ifs <;> try rfl
    all_goals try simp only [Option.some.injEq, Fin.ext_iff] at *
    all_goals omega
  · simp only [Pi.zero_apply]
    split_ifs <;> try rfl
    all_goals simp only [Option.some.injEq, Fin.ext_iff] at *
    omega

def part (c : g.Cell) (i : g.Dof) (v : Fin 24 → ℤ) :=
  match g.slot c i with
  | none => 0
  | some j => v j

theorem scatter_correct (c : g.Cell) (i : g.Dof) (v : Fin 24 → ℤ) (d : ℝ) :
    ((g.gather c)ᵀ *ᵥ (fun j => (v j:ℝ)/d)) i = (g.part c i v : ℝ) / d := by
  simp only [mulVec, dotProduct, transpose_apply, incidence, part]
  cases g.slot c i with
  | none => simp
  | some j => simp

end BeamCert.Grid
