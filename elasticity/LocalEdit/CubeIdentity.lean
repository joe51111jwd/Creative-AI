module

public import LocalEdit.CubeData
public import LocalEdit.BrickCoercivity

/-! A compact exact lift certificate. The cube DOF order is the lexicographic
vertex index followed by the displacement component. Each tetrahedron follows
three directed unit edges. The derivative along an axis is the difference of
nodal values on that edge. Engineering shear strains are sums of two such terms. -/
@[expose] public section
open Matrix
namespace LocalEdit.Cube.Data
open LocalEdit.Brick.Data (checked)

set_option maxHeartbeats 16000000
set_option maxRecDepth 32768

def partialEntry (t axis : Fin 3) (k : Fin 6) (j : Fin 24) : ℤ :=
  if j.val % 3 = t.val then
    if j.val / 3 = high k axis then 1
    else if j.val / 3 = low k axis then -1 else 0
  else 0

def grad (k : Fin 6) : Matrix (Fin 6) (Fin 24) ℤ := Matrix.of fun i j =>
  let d := fun r s => partialEntry r s k j
  ![d 0 0, d 1 1, d 2 2, d 0 1+d 1 0, d 1 2+d 2 1, d 0 2+d 2 0] i

def piece (k : Fin 6) := (grad k)ᵀ * C * grad k

theorem missing : B = grad 0 := by apply checked; decide +kernel

theorem retained : P = piece 1 + piece 2 + piece 3 + piece 4 + piece 5 := by
  apply checked
  decide +kernel

theorem inverse : W * F = (36:ℤ) • (1 : Matrix (Fin 6) (Fin 6) ℤ) := by
  apply checked
  decide +kernel

theorem response : P * X = (1045:ℤ) • (Bᵀ * C * W) := by
  apply checked
  decide +kernel

theorem action : B * X = W * J := by
  apply checked
  decide +kernel

theorem metric : Wᵀ * C * W = G := by
  apply checked
  decide +kernel

end LocalEdit.Cube.Data

