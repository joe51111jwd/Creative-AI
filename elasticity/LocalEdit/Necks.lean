module

public import LocalEdit.Flux
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.FieldSimp
import Mathlib.Tactic.Positivity

/-!
Four successive slabs per independent parameter. Every group has volume two,
with fixed unit-width ends and a freely chosen positive bottleneck width.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Column

abbrev Data (m : ℕ) := Fin m → ℝ
variable {m : ℕ}

def admissible (h : Data m) := ∀ i, 0 < h i ∧ h i < 1

def widths (h : Data m) : Width (4*m) := fun j =>
  if j.val % 4 = 0 then 1
  else if hi : j.val / 4 < m then
    let p := h ⟨j.val / 4,hi⟩
    if j.val % 4 = 3 then 3-2*p else p
  else 1

def neck (i : Fin m) : Fin (4*m) := ⟨4*i.val+1,by omega⟩

def group (i : Fin m) (k : Fin 5) : Fin (4*m+1) := ⟨4*i.val+k.val,by omega⟩

theorem width_positive {h : Data m} (hh : admissible h) (j : Fin (4*m+1)) :
    0 < widths h j := by
  unfold widths
  split
  · norm_num
  split
  · rename_i a
    obtain ⟨l,b⟩ := hh ⟨j.val/4,a⟩
    dsimp only
    split <;> linarith
  · norm_num

theorem width_ends (h : Data m) :
    widths h 0 = 1 ∧ widths h (Fin.last (4*m)) = 1 := by
  simp [widths]

theorem group_widths (h : Data m) (i : Fin m) :
    widths h (group i 0) = 1 ∧ widths h (group i 1) = h i ∧
    widths h (group i 2) = h i ∧ widths h (group i 3) = 3-2*h i ∧
    widths h (group i 4) = 1 := by
  have a (k : ℕ) (hk : k < 4) : (4*i.val+k)/4 = i.val := by omega
  have b (k : ℕ) (hk : k < 4) : (4*i.val+k)%4 = k := by omega
  have c : (4*i.val+4)%4 = 0 := by omega
  simp [widths,group,a 1 (by decide),a 2 (by decide),a 3 (by decide),
    b 1 (by decide),b 2 (by decide),b 3 (by decide),c,i.isLt]

def volume (p q : ℝ) := (p+p+q)/6

theorem fixed_volume (h : Data m) (i : Fin m) :
    let w := fun k => widths h (group i k)
    volume (w 0) (w 1) + volume (w 1) (w 2) + volume (w 2) (w 3) + volume (w 3) (w 4)
      = 2 := by
  obtain ⟨a,b,c,d,e⟩ := group_widths h i
  simp only [volume,a,b,c,d,e]
  ring

theorem at_neck (h : Data m) (i : Fin m) :
    widths h (neck i).castSucc = h i ∧ widths h (neck i).succ = h i := by
  obtain ⟨_,a,b,_⟩ := group_widths h i
  exact ⟨a,b⟩

theorem distinct_necks : Function.Injective (neck (m:=m)) := by
  intro i j h
  apply Fin.ext
  have e := congrArg Fin.val h
  simp only [neck] at e
  omega

variable {h : Data m} {u : Field (4*m)}

theorem all_cuts (hh : admissible h) (hu : solved (widths h) u) :
    4 + ∑ i, 1/(3*h i) ≤ load (4*m) u := by
  have hc : 4 ≤ cell 1 (cap (u (Fin.last (4*m)))) (cap (u (Fin.last (4*m)))) := by
    apply le_trans _ (vertical (by norm_num) _)
    simp [cap,end_value hu]
    norm_num
  have ht (i : Fin m) : 1/(3*h i) ≤ term (widths h) u u (neck i) :=
    contribution (hh i).1 (at_neck h i).1 (at_neck h i).2 hu
  rw [← hu u,form]
  refine add_le_add hc ((Finset.sum_le_sum (fun i _ => ht i)).trans ?_)
  have he : ∑ i, term (widths h) u u (neck i) =
      ∑ j ∈ Finset.univ.image (neck (m:=m)), term (widths h) u u j :=
    (Finset.sum_image distinct_necks.injOn).symm
  rw [he]
  exact Finset.sum_le_sum_of_subset_of_nonneg (Finset.subset_univ _) fun k _ _ =>
    term_nonneg (width_positive hh) u k

theorem three (ε : ℝ) (hh : admissible h) (hu : solved (widths h) u) (i : Fin m) :
    4+1/(3*h i) ≤ load (4*m) u ∧ 2+1/(3*h i) ≤ (u 0).1 ∧
    4/(3*h i) ≤ peak (total ε (widths h) u) := by
  have hsum : 1/(3*h i) ≤ ∑ j, 1/(3*h j) :=
    Finset.single_le_sum (f:=fun j => 1/(3*h j))
      (fun j _ => by have := (hh j).1; positivity) (Finset.mem_univ _)
  have hc := (add_le_add_right hsum 4).trans (all_cuts hh hu)
  obtain ⟨_,he,hs⟩ := bottleneck ε (width_positive hh) (hh i).1
    (at_neck h i).1 (at_neck h i).2 hu
  exact ⟨hc,by linarith only [hc,he],hs⟩

end LocalEdit.Column
