module

public import LocalEdit.Nominal
public import LocalEdit.Probes
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Ring
import Mathlib.Tactic.FieldSimp

/-!
Only two shapes per independent group are needed to force a linear
number of inspections for even a factor-two certificate. The 1/64
ratio is a fixed number, independent of mesh size or accuracy.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Column.FiniteWidths
open Nominal

variable {m : ℕ}

def wide (m : ℕ) : Data m := fun _ => 1

def allowed (d : Data m) := ∀ i, d i = 1 ∨ d i = 1/64

def hidden (free : Finset (Fin m)) : Data m :=
  fun i => if i ∈ free then 1/64 else 1

theorem hidden_allowed (free : Finset (Fin m)) : allowed (hidden free) := by
  intro i
  unfold hidden
  split <;> simp

theorem w_eq : widths (wide m) = unit (4*m) := by
  funext j
  unfold unit widths
  split
  · rfl
  split
  · dsimp only [wide]
    split <;> norm_num
  · rfl

theorem ok {d : Data m} (hd : allowed d) (j : Fin (4*m+1)) : 0 < widths d j := by
  unfold widths
  split
  · norm_num
  split
  · rename_i h
    dsimp only
    split <;> rcases hd ⟨j.val/4,h⟩ with he|he <;> rw [he] <;> norm_num
  · norm_num

theorem fourth_nn {n : ℕ} (w : Width n) (v : Field n) (i : Fin n) :
    0 ≤ stressTerm w v i :=
  add_nonneg (add_nonneg (sample_nn _) (sample_nn _)) (sample_nn _)

theorem peak_pow {s : ℝ} (hs : 0 ≤ s) : peak s ^ 4 = s := by
  rw [peak,show 4=2*2 by decide,pow_mul,Real.sq_sqrt (Real.sqrt_nonneg _),
    Real.sq_sqrt hs]

theorem total_nn {n : ℕ} (ε : ℝ) (w : Width n) (v : Field n) :
    0 ≤ total ε w v :=
  add_nonneg (add_nonneg (by positivity) (sample_nn _))
    (Finset.sum_nonneg (fun i _ => fourth_nn w v i))

theorem per_cut {d : Data m} {u : Field (4*m)} (hu : solved (widths d) u)
    {i : Fin m} (hn : d i = 1/64) :
    64/3 ≤ term (widths d) u u (neck i) ∧
    (256/3)^4 ≤ stressTerm (widths d) u (neck i) := by
  obtain ⟨a,b⟩ := at_neck d i
  rw [hn] at a b
  have hp : (0:ℝ) < 1/64 := by norm_num
  refine ⟨le_trans (by norm_num) (contribution hp a b hu),?_⟩
  have he : 256/3 ≤ peak (stressTerm (widths d) u (neck i)) := by
    rw [stressTerm,a,b]
    exact (show (256:ℝ)/3 ≤ 4/(3*(1/64)) by norm_num).trans
      (fourth_peak hp (axial hp a b hu) le_rfl)
  have hx := pow_le_pow_left₀ (by norm_num) he 4
  rwa [peak_pow (fourth_nn _ _ _)] at hx

theorem sum_necks (free : Finset (Fin m)) (f : Fin (4*m) → ℝ) (x : ℝ)
    (hf : ∀ k, 0 ≤ f k) (ha : ∀ i ∈ free, x ≤ f (neck i)) :
    free.card * x ≤ ∑ j, f j := by
  have hs := Finset.sum_le_sum ha
  rw [Finset.sum_const,nsmul_eq_mul] at hs
  refine hs.trans ?_
  rw [← Finset.sum_image (f:=f) distinct_necks.injOn]
  exact Finset.sum_le_sum_of_subset_of_nonneg (Finset.subset_univ _) fun i _ _ => hf i

/-- Differences in all three observables occur on the same pair of systems. -/
theorem separated (hm : 0<m) (free : Finset (Fin m)) (hk : m ≤ 2*free.card)
    {u v : Field (4*m)} (hu : solved (widths (wide m)) u)
    (hv : solved (widths (hidden free)) v) {ε : ℝ} (hε : ε^4 ≤ 1) :
    2 * load (4*m) u < load (4*m) v ∧
    2 * (u 0).1 < (v 0).1 ∧
    2 * peak (total ε (widths (wide m)) u) < peak (total ε (widths (hidden free)) v) := by
  let w := widths (hidden free)
  have hp := ok (hidden_allowed free)
  have ht : 0 < 4*m := by omega
  have hh : (1:ℝ) ≤ m := by exact_mod_cast hm
  have hk' : (m:ℝ) ≤ 2*(free.card:ℝ) := by exact_mod_cast hk
  rw [w_eq] at hu ⊢
  have hn (i : Fin m) (hi : i ∈ free) : hidden free i = 1/64 := ite_eq_left hi
  have hU := Nominal.ceiling ht hu
  have hs := fourth_ceiling ht hu hε
  push_cast at hU hs
  have he := sum_necks free (term w v v) (64/3) (term_nonneg hp v)
    (fun i hi => (per_cut hv (hn i hi)).1)
  have hw : 4 ≤ cell 1 (cap (v (Fin.last (4*m)))) (cap (v (Fin.last (4*m)))) := by
    refine le_trans ?_ (vertical (by norm_num) _)
    simp [cap,end_value hv]
    norm_num
  have hl : 4 + free.card*(64/3:ℝ) ≤ load (4*m) v := by
    rw [← hv v,form]
    exact add_le_add hw he
  have hc : 2*load (4*m) u < load (4*m) v := by linarith only [hh,hk',hU,hl]
  refine ⟨hc,?_,?_⟩
  · have t (x : Field (4*m)) : load (4*m) x = (x 0).1+(x (Fin.last (4*m))).1 := rfl
    linarith only [t u,t v,end_value hu,end_value hv,hc]
  · have hx := sum_necks free (stressTerm w v) ((256/3)^4) (fourth_nn _ _)
      (fun i hi => (per_cut hv (hn i hi)).2)
    have hb : free.card*((256/3:ℝ)^4) ≤ total ε w v :=
      hx.trans (le_add_of_nonneg_left
        (add_nonneg (by positivity : 0 ≤ ε^4) (sample_nn _)))
    change 2 * peak _ < peak (total ε w v)
    by_contra! hbad
    have ha := pow_le_pow_left₀ (show 0 ≤ peak _ from Real.sqrt_nonneg _) hbad 4
    rw [mul_pow,peak_pow (total_nn _ _ _),peak_pow (total_nn _ _ _)] at ha
    linarith only [hh,hk',hs,hb,ha]

end LocalEdit.Column.FiniteWidths
