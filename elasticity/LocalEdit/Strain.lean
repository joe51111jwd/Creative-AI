module

public import LocalEdit.Board
public import LocalEdit.Elasticity
import Mathlib.Tactic.FinCases
import Mathlib.Tactic.NormNum
import Mathlib.Tactic.Ring

/-!
Engineering strains and the actual von Mises fourth moment of a broken
field. There is one sample per surviving Kuhn tetrahedron. The factor
10 below is 60 times the tetrahedron volume. Shear stresses use μ = 1.
-/
@[expose] public section
namespace LocalEdit.Beam.Broken
open Trial Witness

abbrev Label := ℕ × Fin 6

noncomputable def eps (x : V) (s : Label) : Fin 6 → ℝ :=
  let t := fun i j => applyRow (x s.1) (diff s.1 s.2 i j)
  ![t 0 0,t 1 1,t 2 2,t 0 1 + t 1 0,t 1 2+t 2 1,t 0 2+t 2 0]

noncomputable def m4 (x : V) (s : Label) := vm2 (hooke 1 1 (eps x s))^2

theorem eps_sub (x y : V) (s : Label) : eps (x-y) s = eps x s - eps y s := by
  funext i
  fin_cases i <;> simp [eps,row_sub] <;> ring

theorem eps_smul (x : V) (a : ℝ) (s : Label) : eps (a • x) s = a • eps x s := by
  funext i
  fin_cases i <;> simp [eps,row_smul] <;> ring

theorem element_energy (x : V) (c : ℕ) (k : Fin 6) :
    energy (x c) (tet c k) = 10*density 1 1 (eps x (c,k)) := by
  simp only [tet,energy,merge_action]
  norm_num [eps,density]
  ring

theorem m4_smul (x : V) (a : ℝ) (s : Label) : m4 (a • x) s = a^4 * m4 x s := by
  have h (v : Fin 6 → ℝ) : hooke 1 1 (a • v) = a • hooke 1 1 v := by
    rw [← Elasticity.apply_material,← Elasticity.apply_material,Matrix.mulVec_smul]
  have g (v : Fin 6 → ℝ) : vm2 (a • v) = a^2 * vm2 v := by
    simp only [vm2,Pi.smul_apply,smul_eq_mul]; ring
  rw [m4,eps_smul,h,g,m4]
  ring

def tetMoment (x : Y) (c : ℕ) (k : Fin 6) : ℤ :=
  let t := fun i j => dot (x c) (diff c k i j)
  let a := t 0 0
  let b := t 1 1
  let d := t 2 2
  (2*((a-b)^2+(b-d)^2+(d-a)^2) +
    3*((t 0 1+t 1 0)^2+(t 1 2+t 2 1)^2+(t 0 2+t 2 0)^2))^2

theorem tetMoment_sound (x : Y) (c : ℕ) (k : Fin 6) :
    m4 (up x) (c,k) = (tetMoment x c k : ℝ) := by
  simp [m4,eps,vm2,hooke,up,row_val,tetMoment]
  ring

namespace Part

def intMoment (x : Y) : Part → ℤ
  | .empty => 0
  | .piece c k => tetMoment x c k
  | .join a b => intMoment x a + intMoment x b

theorem list_sum (v : Label → ℝ) (l : List Label) :
    (l.map v).sum = ∑ i : Fin l.length, v (l.get i) := by
  rw [← Fin.sum_ofFn]
  change (l.map v).sum = (List.ofFn (v ∘ l.get)).sum
  rw [← List.map_ofFn,List.ofFn_get]

variable (p : Part)

theorem work_list (x : V) :
    p.work x x = (p.list.map (fun s => 10*density 1 1 (eps x s))).sum := by
  induction p with
  | empty => simp [work,list]
  | piece c k => rw [work,bil_self,element_energy]; simp [list]
  | join a b h k => rw [work,h,k,list,List.map_append,List.sum_append]

theorem intMoment_list (x : Y) :
    (p.list.map (m4 (up x))).sum = (p.intMoment x : ℝ) := by
  induction p with
  | empty => simp [intMoment,list]
  | piece c k => simp [intMoment,list,tetMoment_sound]
  | join a b h k =>
    rw [intMoment,list,List.map_append,List.sum_append,h,k,Int.cast_add]

noncomputable def total (x : V) := (p.list.map (m4 x)).sum
noncomputable def smooth (x : V) := peak (1/1000^4 + p.total x)

theorem scaled_moment (x : Y) (a : ℝ) :
    p.total (a • up x) = a^4 * (p.intMoment x:ℝ) := by
  rw [total,← intMoment_list,list_sum,list_sum,Finset.mul_sum]
  exact Finset.sum_congr rfl (fun i _ => m4_smul _ _ _)

theorem smooth_error (x v : V) :
    p.smooth v - Real.sqrt ((3/10)*p.work (x-v) (x-v)) ≤ p.smooth x ∧
    p.smooth x ≤ p.smooth v + Real.sqrt ((3/10)*p.work (x-v) (x-v)) := by
  let e := fun (y : V) (i : Fin p.list.length) => eps y (p.list.get i)
  have h : (∑ i, (10:ℝ)*density 1 1 (e x i - e v i)) ≤ p.work (x-v) (x-v) := by
    rw [work_list,list_sum]
    simp only [eps_sub,e,le_refl]
  have k := Elasticity.regularized (l:=fun _ => 1) (m:=fun _ => 1) (v:=fun _ => 10)
    (by intros; norm_num) (by intros; norm_num) (e x) (e v) (1/1000) (3/10)
    (p.work (x-v) (x-v)) (by norm_num) (by intros; norm_num) h
  simp only [smooth,total,list_sum,m4]
  simpa only [one_div, inv_pow, e] using k

end Part
end LocalEdit.Beam.Broken
