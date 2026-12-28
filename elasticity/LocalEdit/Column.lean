module

public import LocalEdit.Prism
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Linarith

/-!
Deleting one end tetrahedron leaves a positive definite linear system, for
every array of strictly positive widths. All the corresponding intact columns
have exactly the same solution. The right end reaction then gives its
displacement under the edited load.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Column

abbrev Field (n : ℕ) := Fin (n+1) → V
abbrev Width (n : ℕ) := Fin (n+1) → ℝ
variable {n : ℕ}

def term (w : Width n) (u v : Field n) (i : Fin n) :=
  slab (w i.castSucc) (w i.succ) (u i.castSucc) (u i.succ) (v i.castSucc) (v i.succ)

def form (w : Width n) (u v : Field n) :=
  cell 1 (cap (u (Fin.last n))) (cap (v (Fin.last n))) + ∑ i, term w u v i

def load (n : ℕ) : Module.Dual ℝ (Field n) where
  toFun v := (v 0).1 + (v (Fin.last n)).1
  map_add' _ _ := by simp; ring
  map_smul' _ _ := by simp; ring

def intact (w : Width n) (u : Field n) :=
  ∀ v : Field n, form w u v + cell 1 (cap (u 0)) (cap (v 0)) = load n v

def solved (w : Width n) (u : Field n) := ∀ v : Field n, form w u v = load n v

def old (n : ℕ) : Field n := fun _ => plain 1

theorem common (w : Width n) : intact w (old n) := by
  intro v
  have h (i : Fin n) : term w (old n) v i = 0 :=
    (slab_symm _ _ _ _ _ _).trans (slab_rigid _ _ _ _ _)
  simp [form,h,old,load,cap,cell,plain]
  ring

theorem symm (w : Width n) (u v : Field n) : form w u v = form w v u := by
  apply congrArg₂ (· + ·)
  · unfold cell
    ring
  · exact Finset.sum_congr rfl fun _ _ => slab_symm _ _ _ _ _ _

theorem form_right_add (w : Width n) (u v t : Field n) :
    form w u (v+t) = form w u v + form w u t := by
  simp only [form,term,Pi.add_apply,slab_add,Finset.sum_add_distrib]
  simp [cap,cell]
  ring

theorem form_right_scale (w : Width n) (u v : Field n) (c : ℝ) :
    form w u (c • v) = c * form w u v := by
  simp only [form,term,Pi.smul_apply,slab_scale,mul_add,← Finset.mul_sum]
  congr 1
  simp [cap,cell]
  ring

def operator (w : Width n) : Field n →ₗ[ℝ] Module.Dual ℝ (Field n) where
  toFun u := {
    toFun v := form w u v
    map_add' := form_right_add w u
    map_smul' := fun c v => form_right_scale w u v c }
  map_add' x y := by
    apply LinearMap.ext
    intro v
    change form w (x+y) v = form w x v + form w y v
    rw [symm,form_right_add,symm w v x,symm w v y]
  map_smul' c x := by
    apply LinearMap.ext
    intro v
    change form w (c • x) v = c * form w x v
    rw [symm,form_right_scale,symm w v x]

variable {w : Width n} {u : Field n}

theorem term_nonneg (hw : ∀ j, 0 < w j) (v : Field n) (i : Fin n) : 0 ≤ term w v v i :=
  slab_pos (hw _) (hw _) _ _

theorem term_le (hw : ∀ j, 0 < w j) (v : Field n) (i : Fin n) :
    term w v v i ≤ form w v v :=
  (Finset.single_le_sum (f:=term w v v) (fun k _ => term_nonneg hw v k)
    (Finset.mem_univ i)).trans (le_add_of_nonneg_left (cell_pos (by norm_num) _))

theorem rigid (hw : ∀ j, 0 < w j) (hz : form w u u ≤ 0) : u=0 := by
  have right : u (Fin.last n) = 0 := by
    apply cap_zero
    exact le_trans (le_add_of_nonneg_right
      (Finset.sum_nonneg fun i _ => term_nonneg hw u i)) hz
  funext i
  change u i = 0
  induction i using Fin.reverseInduction with
  | last => exact right
  | cast i ih =>
    have e := first_zero (hw i.castSucc) (hw i.succ) ((term_le hw u i).trans hz)
    rw [e,ih]
    rfl

theorem old_unique (hw : ∀ j, 0 < w j) (h : intact w u) : u = old n := by
  have hadj (v : Field n) : form w (u - old n) v +
      cell 1 (cap ((u - old n) 0)) (cap (v 0)) = 0 := by
    change operator w (u - old n) v + _ = 0
    rw [map_sub,LinearMap.sub_apply]
    change form w u v - form w (old n) v + _ = 0
    have hp := h v
    have hq := common w v
    simp only [cell,cap,Pi.sub_apply,Prod.fst_sub,Prod.snd_sub] at hp hq ⊢
    linarith only [hp,hq]
  apply sub_eq_zero.mp (rigid hw _)
  exact le_trans (le_add_of_nonneg_right (cell_pos (by norm_num) _))
    (hadj (u-old n)).le

theorem stable (hw : ∀ j, 0 < w j) : ∃! u : Field n, solved w u := by
  have hin : Function.Injective (operator w) := by
    apply LinearMap.ker_eq_bot.mp
    apply LinearMap.ker_eq_bot'.mpr
    intro x hx
    apply rigid hw
    change operator w x x ≤ 0
    rw [hx,LinearMap.zero_apply]
  obtain ⟨x,hx⟩ := (LinearMap.injective_iff_surjective_of_finrank_eq_finrank
    Subspace.dual_finrank_eq.symm).mp hin (load n)
  refine ⟨x,fun v => DFunLike.congr_fun hx v,?_⟩
  intro y hy
  apply hin
  rw [hx]
  exact LinearMap.ext hy

theorem end_value (h : solved w u) : (u (Fin.last n)).1 = 2 := by
  have hc := h (old n)
  have hg (i : Fin n) : term w u (old n) i = 0 := slab_rigid _ _ _ _ _
  simp [form,hg,load,old,cell,cap,plain] at hc
  linarith

end LocalEdit.Column
