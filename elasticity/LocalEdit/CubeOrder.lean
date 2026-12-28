module

public import LocalEdit.Cube

/-! All six possible choices of tetrahedron. The permutations are explicit so
the integer proof checks the action on positions and components, including
the action on the shear convention. -/
@[expose] public section
open Matrix
namespace LocalEdit.Cube
open LocalEdit.Brick (realM real_sub)
open LocalEdit.Brick.Data (checked checkEntries)
open Data

set_option maxHeartbeats 16000000
set_option maxRecDepth 32768

def fwd : Fin 6 → Fin 24 → Fin 24 := ![
  ![0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23],
  ![0, 2, 1, 6, 8, 7, 3, 5, 4, 9, 11, 10, 12, 14, 13, 18, 20, 19, 15, 17, 16, 21, 23, 22],
  ![1, 0, 2, 4, 3, 5, 13, 12, 14, 16, 15, 17, 7, 6, 8, 10, 9, 11, 19, 18, 20, 22, 21, 23],
  ![1, 2, 0, 13, 14, 12, 4, 5, 3, 16, 17, 15, 7, 8, 6, 19, 20, 18, 10, 11, 9, 22, 23, 21],
  ![2, 0, 1, 8, 6, 7, 14, 12, 13, 20, 18, 19, 5, 3, 4, 11, 9, 10, 17, 15, 16, 23, 21, 22],
  ![2, 1, 0, 14, 13, 12, 8, 7, 6, 20, 19, 18, 5, 4, 3, 17, 16, 15, 11, 10, 9, 23, 22, 21]]

def rev : Fin 6 → Fin 6 := ![0,1,2,4,3,5]

theorem left : ∀ k i, fwd (rev k) (fwd k i) = i := by decide +kernel
theorem right : ∀ k i, fwd k (fwd (rev k) i) = i := by decide +kernel

def change (k : Fin 6) : Equiv.Perm (Fin 24) :=
  ⟨fwd k, fwd (rev k), left k, right k⟩

def whole := P + piece 0

theorem intact_permutation (k : Fin 6) : whole = whole.submatrix (fwd k) (fwd k) := by
  apply checked
  exact (by decide +kernel : ∀ t, checkEntries whole
    (whole.submatrix (fwd t) (fwd t)) = true) k

theorem loss_permutation (k : Fin 6) :
    piece 0 = (piece k).submatrix (fwd k) (fwd k) := by
  apply checked
  exact (by decide +kernel : ∀ t, checkEntries (piece 0)
    ((piece t).submatrix (fwd t) (fwd t)) = true) k

noncomputable section

theorem relabel (M N : Matrix (Fin 24) (Fin 24) ℤ) (k : Fin 6)
    (h : M = N.submatrix (fwd k) (fwd k)) (u : U) :
    a (realM M) (u ∘ fwd k) (u ∘ fwd k) = a (realM N) u u := by
  subst M
  unfold a dotProduct
  apply Fintype.sum_equiv (change k)
  intro i
  apply congrArg ((u (fwd k i)) * ·)
  unfold mulVec dotProduct
  exact Fintype.sum_equiv (change k) _ _ (fun _ => rfl)

theorem both (k : Fin 6) (u : U) :
    a (realM whole) u u = a (realM P+lost) (u ∘ fwd k) (u ∘ fwd k) ∧
    a (realM (whole-piece k)) u u = a (realM P) (u ∘ fwd k) (u ∘ fwd k) := by
  have h := relabel _ _ _ (intact_permutation k) u
  have l := relabel _ _ _ (loss_permutation k) u
  rw [← lost_zero] at l
  have id : realM whole = realM P + lost := by rw [whole, real_add, lost_zero]
  rw [id] at h
  rw [real_sub, id]
  refine ⟨h.symm,?_⟩
  unfold a at *
  rw [sub_mulVec, dotProduct_sub, ← h, ← l, add_mulVec, dotProduct_add, add_sub_cancel_right]

theorem comparison_all (k : Fin 6) (u : U) :
    a (realM whole) u u ≤ (6+3*Real.sqrt 2) * a (realM (whole-piece k)) u u := by
  rw [(both k u).1,(both k u).2]
  exact comparison _

theorem equality_all (k : Fin 6) :
    ∃ u : U, 0 < a (realM (whole-piece k)) u u ∧
    a (realM whole) u u = (6+3*Real.sqrt 2) * a (realM (whole-piece k)) u u := by
  obtain ⟨y,hp,h⟩ := attained
  let u := y ∘ fwd (rev k)
  have inv : u ∘ fwd k = y := by ext i; simp only [u,Function.comp_apply,left]
  refine ⟨u,?_⟩
  rw [(both k u).2, (both k u).1, inv]
  exact ⟨hp,h⟩

end
end LocalEdit.Cube

