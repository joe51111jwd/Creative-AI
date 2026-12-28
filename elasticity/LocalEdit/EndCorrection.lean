module

public import LocalEdit.Period
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Positivity

/-!
A uniform upper bound on the energy error, independent of column length.
Internal face forces telescope. The transverse endpoint imbalance can be
repaired with two prism stresses and one tether stress.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Solid
open Column Pressure

variable {n : ℕ}

def A (v : Motion n) (i : Fin n) := sa 1 (v.val i.castSucc) (v.val i.succ)
def B (v : Motion n) (i : Fin n) := sb 1 (v.val i.castSucc) (v.val i.succ)
def C (v : Motion n) (i : Fin n) := sc 1 1 (v.val i.castSucc) (v.val i.succ)
def R (v : Motion n) := endS (-1) (far v)
def unitB (v : Motion n) (i : Fin n) := layerB (Nominal.unit n) v v i

theorem split (v : Motion n) (i : Fin n) :
    unitB v i = energy 1 (A v i) + energy 1 (B v i) + energy 1 (C v i) := rfl

theorem costs (v : Motion n) (i : Fin n) :
    energy 1 (A v i) ≤ unitB v i ∧ energy 1 (B v i) ≤ unitB v i ∧
    energy 1 (C v i) ≤ unitB v i := by
  rw [split]
  have ha := nonneg one_pos (A v i)
  have hb := nonneg one_pos (B v i)
  have hc := nonneg one_pos (C v i)
  constructor
  · linarith only [hb,hc]
  exact ⟨by linarith only [ha,hc],by linarith only [ha,hb]⟩

theorem ends_cost (v : Motion n) (i j : Fin n) :
    energy 1 (A v i) + energy 1 (C v j) + energy 1 (R v) ≤ bil (Nominal.unit n) v v := by
  have h1 (k : Fin n) : 0 ≤ unitB v k := layer_nonneg Nominal.unit_pos _ _
  have he : energy 1 (A v i) + energy 1 (C v j) ≤ ∑ k, unitB v k := by
    by_cases h : i=j
    · subst j
      refine le_trans ?_ (Finset.single_le_sum (f:=unitB v) (fun k _ => h1 k)
        (Finset.mem_univ i))
      rw [split]
      linarith only [nonneg one_pos (B v i)]
    have hs := Finset.sum_le_sum_of_subset_of_nonneg (f:=unitB v)
      (Finset.subset_univ ({i,j} : Finset (Fin n))) (fun k _ _ => h1 k)
    rw [Finset.sum_pair h] at hs
    exact (add_le_add (costs v i).1 (costs v j).2.2).trans hs
  rw [add_comm _ (energy 1 (R v)),bil]
  exact add_le_add le_rfl he

def fstIdx (hn : 0<n) : Fin n := ⟨0,hn⟩
def lstIdx (hn : 0<n) : Fin n := ⟨n-1,by omega⟩

theorem telescope_slab (v : Motion n) :
    ∑ i, layerB (Nominal.unit n) (trial n) v i =
      front (v.val 0) - front (far v) := by
  have he (i : Fin n) : layerB (Nominal.unit n) (trial n) v i =
      front (v.val i.castSucc) - front (v.val i.succ) := by
    obtain ⟨j,a,b⟩ := along i
    rw [layerB,a,b]
    exact one_layer j _ _
  simp only [he,Finset.sum_sub_distrib,far]
  have a := Fin.sum_univ_castSucc (fun i => front (v.val i))
  have b := Fin.sum_univ_succ (fun i => front (v.val i))
  linarith only [a,b]

theorem residual (hn : 0<n) (v : Motion n) :
    applied n v - bil (Nominal.unit n) (trial n) v =
      pair 1 H (A v (fstIdx hn)) - pair 1 H (C v (lstIdx hn)) - pair 1 D (R v) := by
  have a : (fstIdx hn).castSucc = 0 := rfl
  have b : (lstIdx hn).succ = Fin.last n := by
    apply Fin.ext
    change (n-1)+1 = n
    omega
  rw [A,C,R,first_fix,last_fix,a,b,bil,telescope_slab,rightPair,far_trial,periodEnd,end_pair]
  change axialStart v + axialEnd v - _ = _
  simp only [front,axialStart,axialEnd,far]
  ring

theorem young (x y : Tensor) : 2*pair 1 x y ≤ energy 1 x + energy 1 y ∧
    -2*pair 1 x y ≤ energy 1 x + energy 1 y := by
  have ha := nonneg one_pos (x-y)
  have hb := nonneg one_pos (x+y)
  simp only [energy,pair,Pi.sub_apply,Pi.add_apply] at ha hb ⊢
  exact ⟨by linarith only [ha],by linarith only [hb]⟩

theorem residual_bound (hn : 0<n) (v : Motion n) :
    2*(applied n v - bil (Nominal.unit n) (trial n) v) ≤ bil (Nominal.unit n) v v + G := by
  rw [residual hn]
  linarith only [correction_cost,ends_cost v (fstIdx hn) (lstIdx hn),
    (young H (A v (fstIdx hn))).1, (young H (C v (lstIdx hn))).2,(young D (R v)).2]

variable {u : Motion n}

theorem error_eq (h : after (Nominal.unit n) u) (v : Motion n) :
    bil (Nominal.unit n) (u-trial n) v = applied n v - bil (Nominal.unit n) (trial n) v := by
  change K (Nominal.unit n) (u-trial n) v = _
  rw [map_sub,LinearMap.sub_apply]
  exact congrArg (· - bil (Nominal.unit n) (trial n) v) (h v)

theorem error_cost (hn : 0<n) (h : after (Nominal.unit n) u) :
    bil (Nominal.unit n) (u-trial n) (u-trial n) ≤ G := by
  let e := u-trial n
  have h1 := residual_bound hn e
  rw [← error_eq h] at h1
  exact (show bil (Nominal.unit n) e e ≤ G by linarith only [h1])

theorem compliance_band (hn : 0<n) (h : after (Nominal.unit n) u) :
    tariff n - 24/(36*191^2) ≤ applied n u ∧
    applied n u ≤ tariff n + 74336/(36*191^2) := by
  let e := u-trial n
  have he : bil (Nominal.unit n) e e = applied n u - tariff n + 24/(36*191^2) := by
    rw [error_eq h, symmetric]
    change applied n (u-trial n) - bil (Nominal.unit n) (u-trial n) (trial n) = _
    rw [map_sub,error_eq h,trial_load,total_cost]
    ring
  have hg := error_cost hn h
  have hl : 0 ≤ bil (Nominal.unit n) e e :=
    (right_nonneg e).trans (right_le Nominal.unit_pos _)
  change bil (Nominal.unit n) e e ≤ G at hg
  unfold G at hg
  exact ⟨by linarith only [hl,he],by linarith only [hg,he]⟩

end LocalEdit.Solid
