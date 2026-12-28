module

public import LocalEdit.VectorSolid
import Mathlib.Tactic.FinCases
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Positivity

/-!
Axial virtual work. The step moves all three vertices in a section.
Every face force transmitted through a layer is evaluated from the
equilibrium equations of the three-component model.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Solid
open Column Pressure

variable {n : ℕ} {w : Width n} {u : Motion n}

def cut (i : Fin n) : Motion n :=
  ⟨fun j => if j.val ≤ i.val then z 1 else z 0, by
    change restraints (if n ≤ i.val then z 1 else z 0)
    rw [ite_eq_right (not_le.mpr i.isLt)]
    exact z_ok 0⟩

theorem force (h : after w u) (i : Fin n) : layerB w u (cut i) i = 1 := by
  have hc := h (cut i)
  have hh : far (cut i) = z 0 := ite_eq_right (not_le.mpr i.isLt)
  have h0 : (cut i).val 0 = z 1 := by simp [cut]
  have off (j : Fin n) (_ : j ∈ Finset.univ) (hn : j≠i) : layerB w u (cut i) j = 0 := by
    rcases lt_or_gt_of_ne hn with hl|hr
    · have ha : (cut i).val j.castSucc = z 1 := ite_eq_left hl.le
      have hb : (cut i).val j.succ = z 1 := ite_eq_left hl
      rw [layerB,ha,hb,translation]
    · have ha : (cut i).val j.castSucc = z 0 := ite_eq_right (not_le.mpr hr)
      have hb : (cut i).val j.succ = z 0 :=
        ite_eq_right (not_le.mpr (by change i.val < j.val+1; omega))
      rw [layerB,ha,hb,translation]
  have right : rightPair u (cut i) = 0 := by
    have ez : endS (-1) (z 0) = 0 := by
      funext k
      fin_cases k <;> simp [endS,stress,hooke,eng,gradEnd,z,plain]
    simp [rightPair,hh,ez,pair]
  rw [bil,right, zero_add, Finset.sum_eq_single_of_mem i (Finset.mem_univ _) off] at hc
  rw [hc]
  change axialStart (cut i) + axialEnd (cut i) = 1
  simp [axialStart,axialEnd,h0,hh,z,plain]

theorem flux (h : after w u) (i : Fin n) :
    let p := w i.castSucc
    let q := w i.succ
    let x := u.val i.castSucc
    let y := u.val i.succ
    p * sa p x y 2 + p * sb p x y 2 + q * sc p q x y 2 = -6 := by
  let E : Tensor := ![0,0,-6,0,0,0]
  have eA (p : ℝ) : sa p (z 1) (z 0) = E := by
    funext k
    fin_cases k <;> simp [E,sa,gradA,g₀,stress,hooke,eng,z,plain]
    norm_num
  have eB (p : ℝ) : sb p (z 1) (z 0) = E := by
    funext k
    fin_cases k <;> simp [E,sb,gradB,g₁,stress,hooke,eng,z,plain]
    norm_num
  have eC (p q : ℝ) : sc p q (z 1) (z 0) = E := by
    funext k
    fin_cases k <;> simp [E,sc,gradC,g₂,stress,hooke,eng,z,plain]
    norm_num
  have ha : (cut i).val i.castSucc = z 1 := ite_eq_left le_rfl
  have hb : (cut i).val i.succ = z 0 := ite_eq_right (Nat.not_succ_le_self _)
  have he := force h i
  rw [layerB,ha,hb,layer,eA,eB,eC] at he
  simp [pair,E] at he
  dsimp only
  linarith only [he]

theorem zz_lower {p : ℝ} (hp : 0 < p) (s : Tensor) : p/36 * s 2 ^ 2 ≤ energy p s := by
  unfold energy pair
  apply mul_le_mul_of_nonneg_left _ (by positivity)
  linarith only [sq_nonneg (s 0),sq_nonneg (s 1),sq_nonneg (s 3),sq_nonneg (s 4),
    sq_nonneg (s 5)]

theorem end_lower (h : after w u) : 4 ≤ rightPair u u := by
  have he : (far u 2).1 = 2 := far_two h
  apply le_trans _ (zz_lower one_pos _)
  simp [endS,stress,hooke,eng,gradEnd,he]
  norm_num

theorem local_floor {p q : ℝ} (hp : 0<p) (hq : 0<q) (a b c : Tensor)
    (hf : p*a 2 + p*b 2 + q*c 2 = -6) :
    1/(2*p+q) ≤ energy p a + energy p b + energy q c := by
  have ht : 0 < 2*p+q := by positivity
  have cs : (p*a 2+p*b 2+q*c 2)^2 ≤ (2*p+q)*(p*a 2^2 + p*b 2^2 + q*c 2^2) := by
    linarith only [mul_nonneg (sq_nonneg p) (sq_nonneg (a 2-b 2)),
      mul_nonneg (mul_nonneg hp.le hq.le) (sq_nonneg (a 2-c 2)),
      mul_nonneg (mul_nonneg hp.le hq.le) (sq_nonneg (b 2-c 2))]
  rw [hf] at cs
  apply le_trans _ (add_le_add (add_le_add (zz_lower hp a) (zz_lower hp b)) (zz_lower hq c))
  rw [div_le_iff₀ ht]
  linarith only [cs]

theorem all_steps (hw : ∀ j, 0 < w j) (h : after w u) :
    4 + ∑ i : Fin n, 1/(2*w i.castSucc + w i.succ) ≤ applied n u := by
  rw [← h u,bil]
  exact add_le_add (end_lower h) (Finset.sum_le_sum fun i _ =>
    local_floor (hw _) (hw _) _ _ _ (flux h i))

def momentLayer (w : Width n) (u : Motion n) (i : Fin n) :=
  layer4 (w i.castSucc) (w i.succ) (u.val i.castSucc) (u.val i.succ)

def moment (ε : ℝ) (w : Width n) (u : Motion n) :=
  ε^4 + vm2 (endS (-1) (far u))^2 + ∑ i, momentLayer w u i

theorem momentLayer_nn (w : Width n) (u : Motion n) (i : Fin n) :
    0 ≤ momentLayer w u i := by unfold momentLayer layer4; positivity

theorem moment_nn (ε : ℝ) (w : Width n) (u : Motion n) :
    0 ≤ moment ε w u := add_nonneg (by positivity)
      (Finset.sum_nonneg (fun i _ => momentLayer_nn w u i))

end LocalEdit.Solid
