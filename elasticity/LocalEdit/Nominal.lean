module

public import LocalEdit.ColumnUpper
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Positivity

/-!
An all-unit column. Cut balance fixes the change of the mean axial
displacement in each layer. Only four endpoint differences enter the
excess compliance above the one-dimensional value. The resulting stress
moment is O(n), even for an arbitrarily long chain.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Column.Nominal

variable {n : ℕ} {u : Field n}

def unit (n : ℕ) : Width n := fun _ => 1

theorem unit_pos (j : Fin (n+1)) : 0 < unit n j := one_pos

def shear (x : V) := ((x.2.1-x.1)^2+(x.2.2-x.1)^2)/3

def skew (x : V) := (x.2.1-x.1)+(x.2.2-x.1)

theorem shear_nn (x : V) : 0 ≤ shear x := by unfold shear; positivity

theorem drop (h : solved (unit n) u) (i : Fin n) :
    let x := u i.castSucc
    let y := u i.succ
    x.1+x.2.1+x.2.2 - (y.1+y.2.1+y.2.2) = 1 := by
  have he := axial (i:=i) (p:=1) (by norm_num) rfl rfl h
  simp only [g₀,g₁,g₂,div_one,one_mul] at he
  dsimp only
  linarith only [he]

theorem end_skew (h : solved (unit n) u) :
    load n u = 4 + n/3 + (skew (u (Fin.last n)) - skew (u 0))/3 := by
  let v : Field n := fun i => plain ((u i).1+(u i).2.1+(u i).2.2)
  have ht : (v 0).1 - (v (Fin.last n)).1 = n := by
    rw [← telescope]
    calc
      _ = ∑ _ : Fin n, (1:ℝ) := Finset.sum_congr rfl (fun i _ => drop h i)
      _ = n := by simp
  have he : load n u = (u 0).1 + (u (Fin.last n)).1 := rfl
  simp only [v,plain] at ht
  unfold skew
  linarith only [ht,he,end_value h]

theorem cap_value (h : solved (unit n) u) :
    cell 1 (cap (u (Fin.last n))) (cap (u (Fin.last n))) =
    4 + shear (u (Fin.last n)) := by
  simp only [cell,cap,shear,end_value h]
  ring

theorem layer (h : solved (unit n) u) (i : Fin n) :
    1/3 + shear (u i.castSucc) ≤ term (unit n) u u i := by
  let x := u i.castSucc
  let y := u i.succ
  let a := g₀ 1 x y
  let b := g₁ 1 x y
  let c := g₂ 1 1 x y
  have he : a.2.2 + b.2.2 + c.2.2 = -(1/1) := axial (i:=i) (by norm_num) rfl rfl h
  have hs : shear x = (a.1^2+a.2.1^2)/3 := by simp [shear,a,g₀]
  change 1/3 + shear x ≤ cell 1 a a + cell 1 b b + cell 1 c c
  rw [hs]
  unfold cell
  linarith only [he,sq_nonneg (a.2.2+1/3),sq_nonneg (b.2.2+1/3),
    sq_nonneg (c.2.2+1/3),sq_nonneg b.1,sq_nonneg b.2.1,sq_nonneg c.1,sq_nonneg c.2.1]

theorem base_le (h : solved (unit n) u) (i : Fin n) :
    (1:ℝ)/3 ≤ term (unit n) u u i :=
  (le_add_of_nonneg_right (shear_nn _)).trans (layer h i)

theorem excess (h : solved (unit n) u) (i : Fin n) :
    term (unit n) u u i - 1/3 + shear (u (Fin.last n)) ≤ load n u - (4+n/3) := by
  have hw : term (unit n) u u i - 1/3 ≤ ∑ j, (term (unit n) u u j - 1/3) :=
    Finset.single_le_sum (f:=fun j => term (unit n) u u j - 1/3)
      (fun j _ => sub_nonneg.mpr (base_le h j)) (Finset.mem_univ i)
  rw [Finset.sum_sub_distrib] at hw
  simp only [Finset.sum_const, Finset.card_univ,Fintype.card_fin,nsmul_eq_mul] at hw
  have he := h u
  rw [form,cap_value h] at he
  linarith only [he,hw]

theorem ceiling (hn : 0<n) (h : solved (unit n) u) :
    load n u ≤ 4+n/3+4/3 := by
  let k : Fin n := ⟨0,hn⟩
  have hh : 1/3 + shear (u 0) ≤ term (unit n) u u k := layer h k
  have he : shear (u 0)+shear (u (Fin.last n)) ≤ load n u - (4+n/3) := by
    linarith only [hh,excess h k]
  have hs (x y : V) : 2*(skew y - skew x)/3 ≤ shear x+shear y+4/3 := by
    unfold skew shear
    linarith only [sq_nonneg (x.2.1-x.1+1),sq_nonneg (x.2.2-x.1+1),
      sq_nonneg (y.2.1-y.1-1),sq_nonneg (y.2.2-y.1-1)]
  linarith only [hs (u 0) (u (Fin.last n)),he,end_skew h]

theorem fourth_ceiling (hn : 0<n) (h : solved (unit n) u) {ε : ℝ} (hε : ε^4 ≤ 1) :
    total ε (unit n) u ≤ 36865+3600*(n:ℝ) := by
  have hc := ceiling hn h
  have hh (i : Fin n) : term (unit n) u u i ≤ 5/3 := by
    linarith only [excess h i,hc,shear_nn (u (Fin.last n))]
  have ht (i : Fin n) : stressTerm (unit n) u i ≤ 3600 := by
    have hp := stress_slab (w:=unit n) (D:=1) unit_pos (fun _ => by simp [unit]) u i
    apply hp.trans
    have h1 := term_nonneg (w:=unit n) unit_pos u i
    have h2 : 36*1*term (unit n) u u i ≤ 60 := by linarith only [hh i]
    exact (pow_le_pow_left₀ (by positivity) h2 2).trans (by norm_num)
  have ha : ∑ i, stressTerm (unit n) u i ≤ n*3600 := by
    simpa using Finset.sum_le_sum (s:=Finset.univ) (fun i _ => ht i)
  let k : Fin n := ⟨0,hn⟩
  have hk : 4 + shear (u (Fin.last n)) ≤ 16/3 := by
    linarith only [excess h k,base_le h k,hc]
  have hp := stress_cell (D:=1) (p:=1) (by norm_num) (by norm_num) (cap (u (Fin.last n)))
  rw [cap_value h] at hp
  have hx : sample (cap (u (Fin.last n))) ≤ 36864 := by
    have h1 := shear_nn (u (Fin.last n))
    have h2 : 36*1*(4+shear (u (Fin.last n))) ≤ 192 := by linarith only [hk]
    exact hp.trans ((pow_le_pow_left₀ (by positivity) h2 2).trans (by norm_num))
  unfold total
  linarith only [hε,ha,hx]

end LocalEdit.Column.Nominal
