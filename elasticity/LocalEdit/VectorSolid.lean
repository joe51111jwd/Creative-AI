module

public import LocalEdit.VectorLayer
public import LocalEdit.Column
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Positivity

/-!
The only surviving restraints are the fixed right apex, x and y at the
right O node, and y at the right A node. All interior components are free.
In the unedited solid the additional fixed left apex is also present.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Solid
open Column Pressure

def space (n : ℕ) : Submodule ℝ (Fin (n+1) → Section) where
  carrier := {u | restraints (u (Fin.last n))}
  zero_mem' := by simp [restraints]
  add_mem' := by
    intro u v hu hv
    change restraints _ at hu hv ⊢
    simp [restraints,hu.1,hu.2.1,hu.2.2,hv.1,hv.2.1,hv.2.2]
  smul_mem' := by
    intro c u hu
    change restraints _ at hu ⊢
    simp [restraints,hu.1,hu.2.1,hu.2.2]

abbrev Motion (n : ℕ) := ↥(space n)
variable {n : ℕ}

def far (u : Motion n) := u.val (Fin.last n)
def axialStart (u : Motion n) := (u.val 0 2).1
def axialEnd (u : Motion n) := (far u 2).1

def applied (n : ℕ) : Module.Dual ℝ (Motion n) where
  toFun v := axialStart v + axialEnd v
  map_add' x y := by simp [axialStart,axialEnd,far]; ring
  map_smul' r x := by simp [axialStart,axialEnd,far]; ring

def layerB (w : Width n) (u v : Motion n) (i : Fin n) :=
  layer (w i.castSucc) (w i.succ) (u.val i.castSucc) (u.val i.succ)
    (v.val i.castSucc) (v.val i.succ)

def rightPair (u v : Motion n) := pair 1 (endS (-1) (far u)) (endS (-1) (far v))
def leftPair (u v : Motion n) := pair 1 (endS 1 (u.val 0)) (endS 1 (v.val 0))

def bil (w : Width n) (u v : Motion n) :=
  rightPair u v + ∑ i, layerB w u v i

def after (w : Width n) (u : Motion n) := ∀ v, bil w u v = applied n v
def before (w : Width n) (u : Motion n) := ∀ v, bil w u v + leftPair u v = applied n v

def orig (n : ℕ) : Motion n := ⟨fun _ => z 1,z_ok _⟩

theorem symmetric (w : Width n) (u v : Motion n) : bil w u v = bil w v u := by
  unfold bil
  exact congrArg₂ (· + ·) (pair_swap _ _ _)
    (Finset.sum_congr rfl fun _ _ => layer_symm _ _ _ _ _ _)

theorem bil_add (w : Width n) (x u v : Motion n) :
    bil w x (u+v) = bil w x u + bil w x v := by
  have he := (stress_add_all 1 1 (-1) (far u) 0 (far v) 0).2.2.2
  have hf : far (u+v)=far u + far v := rfl
  simp only [bil,rightPair,hf,he,pair_add,layerB,Submodule.coe_add,Pi.add_apply,
    layer_add,Finset.sum_add_distrib]
  ring

theorem bil_scale (w : Width n) (x u : Motion n) (d : ℝ) :
    bil w x (d • u) = d * bil w x u := by
  have he := (stress_smul_all 1 1 (-1) d (far u) 0).2.2.2
  have hf : far (d • u)=d • far u := rfl
  simp only [bil,rightPair,hf,he,pair_scale,layerB,Submodule.coe_smul_of_tower,Pi.smul_apply,
    layer_smul,mul_add,← Finset.mul_sum]

def K (w : Width n) : Motion n →ₗ[ℝ] Module.Dual ℝ (Motion n) where
  toFun x := {
    toFun y := bil w x y
    map_add' := bil_add w x
    map_smul' := fun d y => bil_scale w x y d }
  map_add' := by
    intro u v
    apply LinearMap.ext
    intro x
    change bil w (u+v) x = bil w u x + bil w v x
    rw [symmetric,bil_add,symmetric w x u,symmetric w x v]
  map_smul' := by
    intro r u
    apply LinearMap.ext
    intro x
    change bil w (r • u) x = r * bil w u x
    rw [symmetric,bil_scale,symmetric w x u]

variable {w : Width n} {u : Motion n}

theorem layer_nonneg (hw : ∀ i, 0 < w i) (u : Motion n) (i : Fin n) :
    0 ≤ layerB w u u i := layer_pos (hw _) (hw _) _ _

theorem right_nonneg (u : Motion n) : 0 ≤ rightPair u u := nonneg one_pos _

theorem layer_le (hw : ∀ i, 0 < w i) (u : Motion n) (i : Fin n) :
    layerB w u u i ≤ bil w u u :=
  (Finset.single_le_sum (f:=layerB w u u) (fun j _ => layer_nonneg hw u j)
    (Finset.mem_univ i)).trans (le_add_of_nonneg_left (right_nonneg u))

theorem right_le (hw : ∀ i, 0 < w i) (u : Motion n) : rightPair u u ≤ bil w u u :=
  le_add_of_nonneg_right (Finset.sum_nonneg fun i _ => layer_nonneg hw u i)

theorem supported (hw : ∀ i, 0 < w i) (h : bil w u u ≤ 0) : u=0 := by
  have he : far u = 0 := right_rigid u.property ((right_le hw u).trans h)
  apply Subtype.ext
  funext j
  change u.val j = 0
  induction j using Fin.reverseInduction with
  | last => exact he
  | cast i ih =>
    have hz := (layer_le hw u i).trans h
    rw [layerB,ih] at hz
    exact backward (hw _) (hw _) hz

theorem exists_unique (hw : ∀ i, 0 < w i) : ∃! u, after w u := by
  have hi : Function.Injective (K w) := by
    apply LinearMap.ker_eq_bot.mp
    apply LinearMap.ker_eq_bot'.mpr
    intro x hx
    apply supported hw
    change K w x x ≤ 0
    rw [hx,LinearMap.zero_apply]
  obtain ⟨x,hx⟩ := (LinearMap.injective_iff_surjective_of_finrank_eq_finrank
    Subspace.dual_finrank_eq.symm).mp hi (applied n)
  refine ⟨x,fun v => DFunLike.congr_fun hx v,?_⟩
  intro y hy
  apply hi
  rw [hx]
  exact LinearMap.ext hy

theorem translation_work (w : Width n) (u : Motion n) : bil w u (orig n) = axialEnd u := by
  have ht (i : Fin n) : layerB w u (orig n) i = 0 := translation _ _ _ _ _
  rw [bil,show (∑ i,layerB w u (orig n) i)=0 from Finset.sum_eq_zero fun i _ => ht i,
    add_zero]
  unfold rightPair axialEnd
  rw [show far (orig n) = z 1 from rfl,end_translation]
  norm_num

theorem invariant (w : Width n) : before w (orig n) := by
  intro v
  rw [symmetric,translation_work,leftPair,pair_swap,show (orig n).val 0 = z 1 from rfl,
    end_translation]
  change _ = axialStart v + axialEnd v
  simp [axialStart,add_comm]

theorem before_unique (hw : ∀ i, 0 < w i) : ∃! u, before w u := by
  refine ⟨orig n,invariant w,?_⟩
  intro x hx
  let e := x - orig n
  have he : x = orig n + e := by unfold e; rw [add_sub_cancel]
  have ha : bil w x e = bil w (orig n) e + bil w e e := by
    conv => lhs; rw [he]
    rw [symmetric,bil_add,symmetric w e (orig n)]
  have hleft : leftPair x e = leftPair (orig n) e + leftPair e e := by
    conv => lhs; rw [he]
    have ht := (stress_add_all 1 1 1 ((orig n).val 0) 0 (e.val 0) 0).2.2.2
    simp only [leftPair,Submodule.coe_add,Pi.add_apply,ht]
    rw [pair_swap,pair_add,pair_swap 1 (endS 1 (e.val 0)) (endS 1 ((orig n).val 0))]
  have hl : 0 ≤ leftPair e e := nonneg one_pos _
  have he' : bil w e e ≤ 0 := by
    linarith only [ha,hleft,hl,hx e,invariant w e]
  exact sub_eq_zero.mp (supported hw he')

theorem far_two (h : after w u) : axialEnd u = 2 := by
  rw [← translation_work w,h]
  change (1:ℝ)+1=2
  norm_num

theorem work_point (h : after w u) : applied n u = axialStart u + 2 :=
  congrArg (axialStart u + ·) (far_two h)

end LocalEdit.Solid
