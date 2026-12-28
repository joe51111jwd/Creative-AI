module

public import LocalEdit.Necks
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.FieldSimp

/-!
Matching linear work for simple finite upper bounds on the axial family.
A prior bound on inverse widths would suffice even without mesh queries.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Column
variable {n : ℕ} {w : Width n} {u : Field n}

theorem telescope (v : Field n) :
    ∑ i : Fin n, ((v i.castSucc).1 - (v i.succ).1) = (v 0).1 - (v (Fin.last n)).1 := by
  have a := Fin.sum_univ_castSucc (fun i => (v i).1)
  have b := Fin.sum_univ_succ (fun i => (v i).1)
  rw [Finset.sum_sub_distrib]
  linarith only [a,b]

theorem edge (hw : ∀ j, 0 < w j) (v : Field n) (i : Fin n) :
    2*((v i.castSucc).1 - (v i.succ).1) ≤ 1/(w i.castSucc)+term w v v i := by
  let p := w i.castSucc
  let x := (v i.succ).1 - (v i.castSucc).1
  have hp : 0 < p := hw _
  have e : -2*x ≤ 1/p + p*x^2 := by
    rw [← sub_le_iff_le_add,le_div_iff₀ hp]
    nlinarith only [sq_nonneg (1+p*x)]
  have ev : p*x^2 ≤ term w v v i := by
    let f := v i.castSucc
    let g := v i.succ
    refine le_trans (vertical hp (g₀ p f g)) ?_
    unfold term slab
    exact (le_add_of_nonneg_right (cell_pos hp _)).trans
      (le_add_of_nonneg_right (cell_pos (hw _) _))
  unfold x at *
  change 2*_ ≤ 1/p + _
  linarith only [e,ev]

def ceiling (s : Width n) := 4 + ∑ i : Fin n, 1 / s i.castSucc

theorem compliance_upper (hw : ∀ j, 0 < w j) (h : solved w u) :
    load n u ≤ ceiling w := by
  have ht := Finset.sum_le_sum (s:=Finset.univ) fun i _ => edge hw u i
  rw [← Finset.mul_sum,telescope,Finset.sum_add_distrib] at ht
  have hc : 4 ≤ cell 1 (cap (u (Fin.last n))) (cap (u (Fin.last n))) := by
    apply le_trans _ (vertical (by norm_num) _)
    simp [cap,end_value h]
    norm_num
  have eq := h u
  rw [form] at eq
  have a : load n u = (u 0).1 + (u (Fin.last n)).1 := rfl
  unfold ceiling
  linarith only [a,eq,end_value h,hc,ht]

theorem upper_from_prior {D : ℝ} (hw : ∀ j, 0 < w j)
    (hd : ∀ j, 1 / w j ≤ D) (h : solved w u) : load n u ≤ 4+n*D := by
  refine (compliance_upper hw h).trans (add_le_add le_rfl ?_)
  simpa using Finset.sum_le_sum (s:=Finset.univ) (fun i : Fin n => fun _ => hd i.castSucc)

theorem stress_cell {D p : ℝ} (hp : 0 < p) (hd : 1/p ≤ D) (g : V) :
    sample g ≤ (36*D*cell p g g)^2 := by
  have h1 : 1 ≤ D*p := (div_le_iff₀ hp).mp hd
  let s := 2*g.1^2 + 2*g.2.1^2 + 6*g.2.2^2
  have hs : 0 ≤ s := by unfold s; positivity
  unfold sample
  apply pow_le_pow_left₀ (by positivity)
  have e : 6*s ≤ D*p*(6*s) :=
    le_mul_of_one_le_left (by positivity) h1
  unfold s at e
  unfold cell
  linarith only [e,sq_nonneg g.2.2]

theorem scaled_sum {x y s t a : ℝ} (hx : x ≤ (a*s)^2) (hy : y ≤ (a*t)^2)
    (hs : 0 ≤ s) (ht : 0 ≤ t) : x+y ≤ (a*(s+t))^2 := by
  linarith only [hx,hy,mul_nonneg (sq_nonneg a) (mul_nonneg hs ht)]

theorem stress_slab {D : ℝ} (hw : ∀ j, 0 < w j)
    (hd : ∀ j, 1 / w j ≤ D) (v : Field n) (i : Fin n) :
    stressTerm w v i ≤ (36*D*term w v v i)^2 :=
  scaled_sum (scaled_sum (stress_cell (hw _) (hd _) _) (stress_cell (hw _) (hd _) _)
    (cell_pos (hw _) _) (cell_pos (hw _) _)) (stress_cell (hw _) (hd _) _)
      (add_nonneg (cell_pos (hw _) _) (cell_pos (hw _) _)) (cell_pos (hw _) _)

theorem stress_upper {D : ℝ} (ε : ℝ) (hw : ∀ j, 0 < w j)
    (hd : ∀ j, 1 / w j ≤ D) (hD : 1 ≤ D) (h : solved w u) :
    peak (total ε w u) ≤ peak (ε^4 + (36*D*ceiling w)^2) := by
  have hp : 0 < D := by linarith
  have hs : ∑ i, stressTerm w u i ≤ (36*D*∑ i, term w u u i)^2 := by
    refine (Finset.sum_le_sum (fun i _ => stress_slab hw hd u i)).trans ?_
    rw [Finset.mul_sum]
    exact Finset.sum_sq_le_sq_sum_of_nonneg fun i _ =>
      mul_nonneg (by positivity) (term_nonneg hw u i)
  have hc := cell_pos (by norm_num : (0:ℝ)<1) (cap (u (Fin.last n)))
  have ht := Finset.sum_nonneg (s:=Finset.univ) fun i _ => term_nonneg hw u i
  have he := scaled_sum (stress_cell (by norm_num : (0:ℝ)<1)
    (by simpa using hD : (1:ℝ)/1 ≤ D) (cap (u (Fin.last n)))) hs hc ht
  apply peak_mono
  rw [total, add_assoc]
  refine add_le_add le_rfl (he.trans ?_)
  exact pow_le_pow_left₀ (mul_nonneg (by positivity) (add_nonneg hc ht))
    (mul_le_mul_of_nonneg_left ((h u).le.trans (compliance_upper hw h)) (by positivity)) _

end LocalEdit.Column
