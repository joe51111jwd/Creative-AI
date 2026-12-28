module

public import LocalEdit.VectorFaces
public import LocalEdit.VectorFlux
public import LocalEdit.FiniteWidths
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Ring
import Mathlib.Tactic.FieldSimp

/-!
Stress lower bounds summed over independent necks. Only a pair of
consecutive slabs is needed for each term, so their contributions
to the global fourth moment can be added without overlap.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Solid
open Column Pressure

theorem adjacent {h : ℝ} (hp : 0 < h) (hl : h ≤ 1) (x y z : Section)
    (ha : h*sa h x y 2 + h*sb h x y 2 + h*sc h h x y 2 = -6)
    (hb : h*sa h y z 2 + h*sb h y z 2 + (3-2*h)*sc h (3-2*h) y z 2 = -6) :
    ((1-h)/(2*h))^4 ≤ layer4 h h x y + layer4 h (3-2*h) y z := by
  let s : Fin 6 → Tensor :=
    ![sa h x y,sb h x y,sc h h x y,sa h y z,sb h y z,sc h (3-2*h) y z]
  have g : Slabs 0 3 h s := by
    refine ⟨hp,hl,?_,hb,faceAB h x y,faceBC hp h x y,faceCA h h x y z,
      faceAB h y z,faceBC hp _ y z⟩
    change h*(sa h x y 2+sb h x y 2+sc h h x y 2) = -6
    linarith only [ha]
  have hm := smooth_lower g (show (0:ℝ) ≤ 0 by rfl)
  have hs := div_nonneg (sub_nonneg.mpr hl) (show 0 ≤ 2*h by positivity)
  have he := pow_le_pow_left₀ hs hm 4
  rw [FiniteWidths.peak_pow (add_nonneg le_rfl
    (Finset.sum_nonneg (fun i _ => sq_nonneg _))),zero_add] at he
  simp [s,Fin.sum_univ_succ] at he
  unfold layer4
  linarith only [he]

variable {m : ℕ} {h : Data m} {u : Motion (4*m)}

def normal (h : Data m) : Prop := ∀ i, 0 < h i ∧ h i ≤ 1

theorem good (hh : normal h) (j : Fin (4*m+1)) : 0 < widths h j := by
  unfold widths
  split
  · norm_num
  split
  · rename_i e
    obtain ⟨a,b⟩ := hh ⟨j.val/4,e⟩
    dsimp only
    split <;> linarith only [a,b]
  · norm_num

def next (i : Fin m) : Fin (4*m) := ⟨4*i.val+2,by omega⟩

theorem next_inj : Function.Injective (next (m:=m)) := by
  intro i j eq
  apply Fin.ext
  have hh := congrArg Fin.val eq
  simp only [next] at hh
  omega

theorem cut_bound (hh : normal h) (hu : after (widths h) u) (i : Fin m) :
    ((1-h i)/(2*h i))^4 ≤
      momentLayer (widths h) u (neck i) + momentLayer (widths h) u (next i) := by
  obtain ⟨a,b⟩ := at_neck h i
  have c : widths h (next i).castSucc = h i := b
  have d : widths h (next i).succ = 3-2*h i := (group_widths h i).2.2.2.1
  have le := flux hu (neck i)
  have ri := flux hu (next i)
  dsimp only at le ri
  rw [a,b] at le
  rw [c,d] at ri
  rw [momentLayer,momentLayer,a,b,c,d]
  exact adjacent (hh i).1 (hh i).2 _ _ _ le ri

theorem paired_sum (free : Finset (Fin m)) (f : Fin (4*m) → ℝ) (hf : ∀ i, 0 ≤ f i) :
    ∑ i ∈ free, (f (neck i) + f (next i)) ≤ ∑ j, f j := by
  have hd : Disjoint (free.image neck) (free.image next) := by
    apply Finset.disjoint_left.mpr
    intro i a b
    obtain ⟨u,_,hu⟩ := Finset.mem_image.mp a
    obtain ⟨v,_,hv⟩ := Finset.mem_image.mp b
    have he := congrArg Fin.val (hu.trans hv.symm)
    simp only [neck,next] at he
    omega
  rw [Finset.sum_add_distrib,← Finset.sum_image (f:=f) distinct_necks.injOn,
    ← Finset.sum_image (f:=f) next_inj.injOn,← Finset.sum_union hd]
  exact Finset.sum_le_sum_of_subset_of_nonneg (Finset.subset_univ _) fun j _ _ => hf j

theorem lower (hh : normal h) (hu : after (widths h) u) (ε : ℝ)
    (free : Finset (Fin m)) :
    4 + ∑ i ∈ free, 1/(3*h i) ≤ applied (4*m) u ∧
    ∑ i ∈ free, ((1-h i)/(2*h i))^4 ≤ moment ε (widths h) u := by
  have hw := good hh
  constructor
  · refine le_trans ?_ (all_steps hw hu)
    refine add_le_add le_rfl ?_
    let f : Fin (4*m) → ℝ := fun j => 1/(2*widths h j.castSucc + widths h j.succ)
    have he (i : Fin m) : 1/(3*h i) = f (neck i) := by
      obtain ⟨a,b⟩ := at_neck h i
      unfold f
      rw [a,b,show 2*h i+h i=3*h i by ring]
    simp only [he]
    rw [← Finset.sum_image (f:=f) distinct_necks.injOn]
    exact Finset.sum_le_sum_of_subset_of_nonneg (Finset.subset_univ _) fun j _ _ =>
      div_nonneg zero_le_one (add_nonneg (mul_nonneg (by norm_num) (hw _).le) (hw _).le)
  · refine (Finset.sum_le_sum (fun i _ => cut_bound hh hu i)).trans ?_
    exact (paired_sum free _ (momentLayer_nn _ _)).trans (le_add_of_nonneg_left (by positivity))

end LocalEdit.Solid
