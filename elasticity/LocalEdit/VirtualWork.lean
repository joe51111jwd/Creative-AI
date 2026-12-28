module

public import LocalEdit.Propagation
public import Mathlib.LinearAlgebra.Dual.Lemmas
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Linarith

/-!
Restrict a tree of strain squares to the actual degrees of freedom. Under
a rigidity certificate its map to the dual space is a bijection. This
supplies equilibrium for an arbitrary force with the same support.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Trial
open Witness

abbrev Space (n : ℕ) := Fin n → ℝ

def embed {n : ℕ} (u : Space n) : State := fun i => if h : i < n then u ⟨i,h⟩ else 0

def restrict (n : ℕ) (x : State) : Space n := fun i => x i.val

def functional (n : ℕ) (s : Sparse) : Module.Dual ℝ (Space n) where
  toFun u := applyRow (embed u) s
  map_add' x y := by
    induction s with
    | nil => simp [applyRow]
    | cons p t ih =>
      obtain ⟨i,c⟩ := p
      have hi : embed (x+y) i = embed x i + embed y i := by
        unfold embed; split <;> simp
      simp only [applyRow,ih,hi]
      ring
  map_smul' c x := by
    change applyRow (embed (c • x)) s = c * applyRow (embed x) s
    induction s with
    | nil => simp [applyRow]
    | cons p t ih =>
      obtain ⟨i,a⟩ := p
      have hi : embed (c • x) i = c * embed x i := by
        unfold embed; split <;> simp
      simp only [applyRow,ih,hi]
      ring

def stiffness (n : ℕ) : Tree → Space n →ₗ[ℝ] Module.Dual ℝ (Space n)
  | .empty => 0
  | .square w s => (functional n s).smulRight ((w:ℝ) • functional n s)
  | .join a b => stiffness n a + stiffness n b

theorem diagonal {n : ℕ} (x : Space n) (t : Tree) :
    stiffness n t x x = energy (embed x) t := by
  induction t with
  | empty => rfl
  | square w s =>
    change applyRow (embed x) s * ((w:ℝ) * applyRow (embed x) s) =
      (w:ℝ) * applyRow (embed x) s ^ 2
    ring
  | join a b ha hb =>
    rw [stiffness,LinearMap.add_apply,LinearMap.add_apply,ha,hb,energy]

theorem row_restrict {n : ℕ} {s : Sparse} (hs : inside n s) (v : State) :
    functional n s (restrict n v) = applyRow v s := by
  change applyRow (embed (restrict n v)) s = applyRow v s
  induction s with
  | nil => rfl
  | cons p t ih =>
    obtain ⟨i,c⟩ := p
    simp only [inside,Bool.and_eq_true,decide_eq_true_eq] at hs
    have hi : embed (restrict n v) i = v i := by simp [embed,restrict,hs.1]
    rw [applyRow, hi, ih hs.2, applyRow]

theorem stiffness_work {n : ℕ} {t : Tree} (ht : inBounds n t)
    (x : Space n) (v : State) :
    energy (v-embed x) t = energy v t + energy (embed x) t -
      2 * stiffness n t x (restrict n v) := by
  induction t with
  | empty => simp [energy,stiffness]
  | square w s =>
    have hv := row_restrict (n:=n) (s:=s) ht v
    have hx : functional n s x = applyRow (embed x) s := rfl
    rw [energy,energy,energy,row_sub,stiffness]
    simp only [LinearMap.smulRight_apply,LinearMap.smul_apply,smul_eq_mul,hv,hx]
    ring
  | join a b ha hb =>
    rw [inBounds,Bool.and_eq_true] at ht
    rw [energy,energy,energy,stiffness,LinearMap.add_apply,LinearMap.add_apply,ha ht.1,hb ht.2]
    ring

def Rigid (n : ℕ) (t : Tree) : Prop := ∀ x : State, energy x t = 0 → ∀ i, i<n → x i = 0

theorem bijective {n : ℕ} {t : Tree} (hr : Rigid n t) :
    Function.Bijective (stiffness n t) := by
  have inj : Function.Injective (stiffness n t) := by
    apply LinearMap.ker_eq_bot.mp
    apply LinearMap.ker_eq_bot'.mpr
    intro x hx
    have hz := diagonal x t
    rw [hx,LinearMap.zero_apply] at hz
    funext i
    simpa [embed,i.isLt] using hr (embed x) hz.symm i i.isLt
  exact ⟨inj, (LinearMap.injective_iff_surjective_of_finrank_eq_finrank
    Subspace.dual_finrank_eq.symm).mp inj⟩

theorem agree {n : ℕ} {t : Tree} {s : Sparse} (hr : Rigid n t)
    {u v : State} (hu : Equilibrium t s u) (hv : Equilibrium t s v) :
    restrict n u = restrict n v := by
  have hz : energy (u-v) t = 0 := by
    rw [hv,work t s u hu,work t s v hv,same hv hu]
    ring
  funext i
  exact sub_eq_zero.mp (hr _ hz i i.isLt)

theorem equilibrium_existsUnique {n : ℕ} {t : Tree} {s : Sparse}
    (hr : Rigid n t) (ht : inBounds n t) (hs : inside n s) :
    ∃! x : Space n, Equilibrium t s (embed x) := by
  obtain ⟨x,hx⟩ := (bijective hr).2 (functional n s)
  have he : Equilibrium t s (embed x) := by
    intro v
    rw [stiffness_work ht,hx,row_restrict hs]
  refine ⟨x,he,?_⟩
  intro y hy
  have h := agree hr hy he
  funext i
  simpa [restrict,embed,i.isLt] using congrFun h i

theorem row_smul (x : State) (a : ℝ) (s : Sparse) :
    applyRow (a • x) s = a * applyRow x s := by
  induction s with
  | nil => simp [applyRow]
  | cons p t ih =>
    obtain ⟨i,c⟩ := p
    simp only [applyRow,ih,Pi.smul_apply,smul_eq_mul]
    ring

theorem energy_smul (x : State) (a : ℝ) (t : Tree) :
    energy (a • x) t = a^2 * energy x t := by
  induction t with
  | empty => simp [energy]
  | square w s => rw [energy,row_smul,energy]; ring
  | join _ _ ha hb => rw [energy,energy,ha,hb,mul_add]

end LocalEdit.Trial
