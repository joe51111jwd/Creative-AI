module

public import LocalEdit.BrickCoercivity

/-! Connect the integer factorization to the element assembly formula.
The formula uses the elementary one-dimensional integrals of products of
linear shape functions. Their derivation appears in the report. -/
@[expose] public section
open Matrix
namespace LocalEdit.Brick.Data

def bit (u a : ℕ) : ℕ := (u / 2^(2-a)) % 2
def sgn (u a : ℕ) : ℤ := 2 * (bit u a : ℤ) - 1

def gramFactor (u v a b k : ℕ) : ℤ :=
  if k = a ∨ k = b then 1 else if bit u k = bit v k then 2 else 1

/-- 72 times the integral of ∂ₐNᵤ∂ᵦNᵥ on the unit cube. -/
def grad72 (u v a b : ℕ) : ℤ :=
  (if a = b then 2 else 3) * sgn u a * sgn v b *
    gramFactor u v a b 0 * gramFactor u v a b 1 * gramFactor u v a b 2

def elasticity (u v a b : ℕ) : ℤ :=
  3 * grad72 u v a b + 2 * grad72 u v b a +
    if a = b then 2 * (grad72 u v 0 0 + grad72 u v 1 1 + grad72 u v 2 2) else 0

def formula : Matrix (Fin 24) (Fin 24) ℤ := Matrix.of
  (fun i j => elasticity (i.val/3) (j.val/3) (i.val%3) (j.val%3))

/-- Columns are translations and infinitesimal rotations around the cube center. -/
def mode (u a j : ℕ) : ℤ :=
  if j < 3 then (if a = j then 1 else 0)
  else if a = (j+1)%3 then -sgn u ((j+2)%3)
  else if a = (j+2)%3 then sgn u ((j+1)%3) else 0

def rigidModes : Matrix (Fin 24) (Fin 6) ℤ := Matrix.of
  (fun i j => mode (i.val/3) (i.val%3) j.val)

set_option maxHeartbeats 2000000
set_option maxRecDepth 8192

theorem formula_correct : formula = A := by
  apply checked
  decide +kernel

theorem modes_correct : rigidModes = R := by
  apply checked
  decide +kernel

end LocalEdit.Brick.Data

