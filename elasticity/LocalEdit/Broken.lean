module

public import LocalEdit.Supported
public import LocalEdit.Complementary
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Linarith

/-!
A grouping of the actual Beam.tet trees by cube. A field can have
different nodal values in different cubes. 'conform' identifies the
globally continuous subspace. The bilinear pairing is the energy
polarization. Its integer counterpart can be evaluated in the kernel.
-/
@[expose] public section
namespace LocalEdit.Beam.Broken
open Trial Witness

abbrev Z := Nat → Int
abbrev Y := Nat → Z
abbrev V := Nat → State

def val (z : Z) : State := fun i => (z i : ℝ)
def up (y : Y) : V := fun c => val (y c)
def conform (x : State) : V := fun _ => x
def shared (z : Z) : Y := fun _ => z

theorem row_val (z : Z) (s : Sparse) : applyRow (val z) s = (dot z s:ℝ) := by
  induction s with
  | nil => simp [applyRow,dot]
  | cons p s ih =>
    obtain ⟨i,c⟩ := p
    rw [applyRow,dot,ih,Int.cast_add,Int.cast_mul]; rfl

theorem row_add (x y : State) (s : Sparse) :
    applyRow (x+y) s = applyRow x s + applyRow y s := by
  induction s with
  | nil => simp [applyRow]
  | cons p s ih =>
    obtain ⟨i,c⟩ := p
    simp only [applyRow,ih,Pi.add_apply]; ring

noncomputable def bil (x y : State) : Tree → ℝ
  | .empty => 0
  | .square w s => (w:ℝ) * applyRow x s * applyRow y s
  | .join a b => bil x y a + bil x y b

def intBil (x y : Z) : Tree → ℤ
  | .empty => 0
  | .square w s => (w:ℤ) * dot x s * dot y s
  | .join a b => intBil x y a + intBil x y b

theorem intBil_sound (x y : Z) (t : Tree) :
    bil (val x) (val y) t = (intBil x y t:ℝ) := by
  induction t with
  | empty => simp [bil,intBil]
  | square w s => simp [bil,intBil,row_val]
  | join a b h k => rw [intBil,bil,h,k,Int.cast_add]

theorem bil_self (x : State) (t : Tree) : bil x x t = energy x t := by
  induction t with
  | empty => rfl
  | square w s => rw [bil,energy]; ring
  | join a b h k => rw [bil,energy,h,k]

theorem bil_flip (x y : State) (t : Tree) : bil x y t = bil y x t := by
  induction t with
  | empty => rfl
  | square w s => rw [bil,bil]; ring
  | join a b h k => rw [bil,bil,h,k]

theorem bil_add (x y z : State) (t : Tree) :
    bil (x+y) z t = bil x z t + bil y z t := by
  induction t with
  | empty => simp [bil]
  | square w s => rw [bil,bil,bil,row_add]; ring
  | join a b h k => simp only [bil,h,k]; ring

theorem bil_sub (x y z : State) (t : Tree) :
    bil (x-y) z t = bil x z t - bil y z t := by
  rw [eq_sub_iff_add_eq,← bil_add,sub_add_cancel]

theorem bil_smul (x y : State) (s : ℝ) (t : Tree) : bil (s • x) y t = s * bil x y t := by
  induction t with
  | empty => simp [bil]
  | square w r => rw [bil,bil,row_smul]; ring
  | join a b h k => simp only [bil,h,k,mul_add]

theorem bil_force (x : State) (z : Z) (t : Tree) :
    bil x (val z) t = applyRow x (force z t) := by
  induction t with
  | empty => rfl
  | square w s => simp only [bil,force,row_val,scale_action,Int.cast_mul,Int.cast_natCast]; ring
  | join a b h k => rw [bil,force,h,k,merge_action]

theorem equilibrium_work {t : Tree} {f : Sparse} {u : State} (he : Trial.Equilibrium t f u)
    (v : State) : bil v u t = applyRow v f := by
  have g := he v
  rw [← bil_self, bil_sub, bil_flip v (v-u), bil_flip u (v-u),
    bil_sub,bil_sub,bil_self,bil_self,bil_flip u v] at g
  linarith only [g]

inductive Part
  | empty
  | piece (c : Nat) (k : Fin 6)
  | join (p q : Part)

namespace Part

def body : Part → Tree
  | .empty => .empty
  | .piece c k => tet c k
  | .join p q => .join p.body q.body

def dual (y : Y) : Part → Plan
  | .empty => .field .empty (fun _ => 0)
  | .piece c k => .field (tet c k) (y c)
  | .join p q => .pair (p.dual y) (q.dual y)

def intWork (x y : Y) : Part → ℤ
  | .empty => 0
  | .piece c k => intBil (x c) (y c) (tet c k)
  | .join p q => p.intWork x y + q.intWork x y

noncomputable def work (x y : V) : Part → ℝ
  | .empty => 0
  | .piece c k => bil (x c) (y c) (tet c k)
  | .join p q => work x y p + work x y q

variable (p : Part)

theorem intWork_sound (x y : Y) : p.work (up x) (up y) = (p.intWork x y:ℝ) := by
  induction p with
  | empty => simp [work,intWork]
  | piece c k => exact intBil_sound _ _ _
  | join a b h k => rw [work,intWork,h,k,Int.cast_add]

theorem on_conform (x y : State) : p.work (conform x) (conform y) = bil x y p.body := by
  induction p with
  | empty => rfl
  | piece c k => rfl
  | join a b h k => rw [work,body,bil,h,k]

theorem balanced {y : Y} {d : ℤ} {f : Sparse} (h : (p.dual y).balanced d f) (v : State) :
    p.work (conform v) (up y) = (d:ℝ) * applyRow v f := by
  have a : p.work (conform v) (up y) = applyRow v (p.dual y).reaction := by
    clear h
    induction p with
    | empty => rfl
    | piece c k => exact bil_force _ _ _
    | join a b g k => rw [work,dual,Plan.reaction,merge_action,g,k]
  unfold Plan.balanced at h
  rw [a,(of_decide_eq_true h).2,scale_action]

theorem nn (x : V) : 0 ≤ p.work x x := by
  induction p with
  | empty => exact le_rfl
  | piece c k => rw [work,bil_self]; exact energy_nn _ _
  | join a b h g => exact add_nonneg h g

theorem flip (x y : V) : p.work x y = p.work y x := by
  induction p with
  | empty => rfl
  | piece c k => exact bil_flip _ _ _
  | join a b h k => rw [work,work,h,k]

theorem add (x y z : V) : p.work (x+y) z = p.work x z + p.work y z := by
  induction p with
  | empty => simp [work]
  | piece c k => exact bil_add _ _ _ _
  | join a b h k => simp only [work,h,k]; ring

theorem sub (x y z : V) : p.work (x-y) z = p.work x z - p.work y z := by
  induction p with
  | empty => simp [work]
  | piece c k => exact bil_sub _ _ _ _
  | join a b h k => simp only [work,h,k]; ring

theorem mul (x y : V) (s : ℝ) : p.work (s • x) y = s * p.work x y := by
  induction p with
  | empty => simp [work]
  | piece c k => exact bil_smul _ _ _ _
  | join a b h k => simp only [work,h,k,mul_add]

theorem addR (x y z : V) : p.work z (x+y) = p.work z x + p.work z y := by
  rw [p.flip,p.add,p.flip x z,p.flip y z]

theorem subR (x y z : V) : p.work z (x-y) = p.work z x - p.work z y := by
  rw [p.flip,p.sub,p.flip x z,p.flip y z]

theorem mulR (x y : V) (s : ℝ) : p.work y (s • x) = s * p.work y x := by
  rw [p.flip,p.mul,p.flip x y]

theorem cs (x y : V) : p.work x y ^ 2 ≤ p.work x x * p.work y y := by
  rcases (p.nn y).eq_or_lt with h|h
  · have g := p.nn (x - ((p.work x x + 1)/(2*p.work x y)) • y)
    by_cases hz : p.work x y = 0
    · rw [hz,← h]; simp
    simp only [sub,subR,mul,mulR,← h,flip p y x,mul_zero,sub_zero] at g
    field_simp at g
    have ht : (p.work x x + 1)/(2*p.work x y)*p.work x y =
        (p.work x x+1)/2 := by field_simp
    linarith only [g,ht]
  have g := p.nn ((p.work y y) • x - (p.work x y) • y)
  simp only [sub,subR,mul,mulR,flip p y x] at g
  apply (mul_le_mul_iff_right₀ h).mp
  linarith only [g]

end Part
end LocalEdit.Beam.Broken
