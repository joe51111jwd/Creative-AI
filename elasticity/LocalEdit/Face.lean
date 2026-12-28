module

public import LocalEdit.Brick
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Linarith

/-! Equilibrated Q1 brick forces on a face tree. Use a right-handed frame with
normal along z. The other axis-aligned faces use rotated frames. -/
@[expose] public section
noncomputable section
namespace LocalEdit.Brick

structure V3 where
  x : ℝ
  y : ℝ
  z : ℝ

def plus (u v : V3) : V3 := ⟨u.x+v.x, u.y+v.y, u.z+v.z⟩

def cross (u v : V3) : V3 :=
  ⟨u.y*v.z-u.z*v.y, u.z*v.x-u.x*v.z, u.x*v.y-u.y*v.x⟩

def magnitude2 (u : V3) := u.x^2+u.y^2+u.z^2

def corner (s t : ℝ) : V3 := ⟨s/2,t/2,0⟩

def transfer (F M : V3) (s t : ℝ) : V3 :=
  plus ⟨F.x/4,F.y/4,F.z/4⟩ (cross ⟨M.x,M.y,M.z/2⟩ (corner s t))

def facesum (v : ℝ → ℝ → V3) : V3 :=
  plus (plus (v 1 1) (v 1 (-1))) (plus (v (-1) 1) (v (-1) (-1)))

theorem total_force (F M : V3) : facesum (transfer F M) = F := by
  cases F
  unfold transfer facesum plus cross corner
  dsimp only
  congr 1 <;> ring

theorem total_moment (F M : V3) :
    facesum (fun s t => cross (corner s t) (transfer F M s t)) = M := by
  cases M
  unfold facesum transfer plus cross corner
  dsimp only
  congr 1 <;> ring

theorem face_cost (F M : V3) :
    let c := fun s t => magnitude2 (transfer F M s t)
    c 1 1 + c 1 (-1) + c (-1) 1 + c (-1) (-1) ≤
      magnitude2 F / 4 + magnitude2 M := by
  dsimp [transfer, plus, cross, corner, magnitude2]
  linarith only [sq_nonneg M.z]

/-- Changing the moment origin by a common shift commutes with a force split. -/
theorem translated_moment (F M h : V3) :
    facesum (fun s t => cross (plus h (corner s t)) (transfer F M s t)) =
      plus M (cross h F) := by
  dsimp [facesum, transfer, plus, cross, corner]
  congr 1 <;> ring

/-- At most eight local contributions (zero pad as needed). -/
theorem combine_eight (w : Fin 8 → ℝ) : (∑ i, w i)^2 ≤ 8 * ∑ i, w i ^ 2 := by
  simpa using Finset.sum_mul_sq_le_sq_mul_sq Finset.univ (fun _ => (1:ℝ)) w

/-- Every internal transfer occurs twice with opposite signs. Unmatched
transfers must do zero work on prescribed boundary nodes. -/
theorem cancel_transfers {I E : Type*} [Fintype I] [Fintype E]
    (owned localWork : I → ℝ) (edgeWork : I → E → ℝ)
    (split : ∀ i, localWork i = owned i + ∑ e, edgeWork i e)
    (internal_or_fixed : ∀ e, ∑ i, edgeWork i e = 0) :
    ∑ i, localWork i = ∑ i, owned i := by
  simp_rw [split]
  rw [Finset.sum_add_distrib, Finset.sum_comm (f := edgeWork)]
  simp [internal_or_fixed]

end LocalEdit.Brick

