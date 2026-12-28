module

public import Switch
import Mathlib.Tactic.NormNum
import Mathlib.Tactic.Linarith

/-!
The nine-solve proof identifies two winners for limits at or above the
motion of the original winner. Reading additional full measurements now
closes the smaller-limit range and proves an infeasibility threshold.
-/
@[expose] public section
noncomputable section
namespace BeamCert.Walk.Choice
open LocalEdit Replay

def strictest : Design := ![3,0,5,0,2,4,2,6]
def fourth : Design := ![3,0,5,0,2,2,2,6]
def fixed (p : Design) := |field p mid| ≤ 3/100 ∧ stress p ≤ 9/10

def tag (s : Input) (p : Design) := decide (∀ i, s.design i = p i)
def named (s : Input) :=
  tag s strictest || tag s selected || tag s loose || tag s fourth
def checkedFixed (r : Row) : Bool :=
  linear ⟨⟨-3,100⟩, r.mid.y, ⟨3,100⟩⟩ &&
    peakTest ⟨⟨0,1⟩, r.moment.y, ⟨9,10⟩⟩

def failFixed (r : Row) : Bool :=
  below r.mid.y ⟨-3,100⟩ || below (Fraction.pow4 ⟨9,10⟩) r.moment.y

theorem fixed_ok {s : Input} (good : s.established)
    (h : checkedFixed s.adjoint) : fixed s.design := by
  obtain ⟨_,_,m,sig,_⟩ := readings s good
  rw [checkedFixed,Bool.and_eq_true] at h
  constructor
  · rw [← m,abs_le]
    simpa only [Fraction.value,Int.cast_neg,Int.cast_ofNat,neg_div] using linear_correct h.1
  · rw [← sig]
    simpa only [Fraction.value,Int.cast_ofNat] using (peak_correct h.2).2

theorem fixed_no {s : Input} (good : s.established)
    (h : failFixed s.adjoint) : ¬ fixed s.design := by
  intro allowed
  obtain ⟨_,_,m,sig,_⟩ := readings s good
  rw [failFixed,Bool.or_eq_true] at h
  rcases h with h|h
  · have low : field s.design mid < -(3/100) := by
      rw [← m]
      simpa only [Fraction.value,Int.cast_neg,Int.cast_ofNat,neg_div] using lt_of_below h
    exact (not_lt_of_ge (abs_le.mp allowed.1).1) low
  · have big : (9/10:ℝ)^4 < s.adjoint.moment.y.value := by
      have le := lt_of_below h
      rw [Fraction.pow4_value] at le
      simpa only [Fraction.value,Int.cast_ofNat] using le
    have pos : 0 ≤ s.adjoint.moment.y.value := (by norm_num : (0:ℝ) ≤ (9/10)^4).trans big.le
    have known := allowed.2
    rw [← sig] at known
    have hi := pow_le_pow_left₀ (by exact Real.sqrt_nonneg _ : 0 ≤ peak s.adjoint.moment.y.value) known 4
    rw [show 4 = 2 * 2 from rfl, pow_mul, peak, Real.sq_sqrt (Real.sqrt_nonneg _),
      Real.sq_sqrt pos] at hi
    exact (not_lt_of_ge hi) big

def narrow (r : Row) (n : ℤ) : Bool :=
  below ⟨-(n+1),100000000⟩ r.tip.y && below r.tip.y ⟨-n,100000000⟩

theorem narrow_ok {s : Input} (good : s.established) {n : ℤ}
    (positive : 0 < n) (tight : narrow s.adjoint n) :
    (n:ℝ)/100000000 < cap s.design ∧ cap s.design < ((n:ℝ)+1)/100000000 := by
  rw [narrow, Bool.and_eq_true] at tight
  have c := (readings s good).2.1
  have lo := lt_of_below tight.1
  have hi := lt_of_below tight.2
  rw [c] at lo hi
  simp only [Fraction.value,Int.cast_neg,Int.cast_one,Int.cast_add,Int.cast_ofNat,neg_div] at lo hi
  have np : 0 < (n:ℝ) := by exact_mod_cast positive
  rw [cap,abs_of_neg (by linarith : field s.design tip < 0)]
  constructor <;> linarith

/-- Every rejected candidate either violates a fixed constraint or has
strictly too large a tip reading throughout the inspection range. -/
def ruledOut (s : Input) : Bool :=
  failFixed s.adjoint || below s.adjoint.tip.y ⟨-1483,10000⟩

def exhaustive (xs : List Input) : Bool :=
  xs.all (fun s => !charged s || named s || ruledOut s)

theorem enumerate {xs : List Input} (valid : Complete xs) (ok : exhaustive xs)
    (s : Input) (hs : s ∈ xs) (mass : holes s.design = 7)
    (allowedHere : allowed (1483/10000) s.design) :
    s.design = strictest ∨ s.design = selected ∨ s.design = loose ∨ s.design = fourth := by
  have h := List.all_eq_true.mp ok s hs
  have ch : charged s := decide_eq_true mass
  simp only [ch,Bool.not_true,Bool.false_or,Bool.or_eq_true] at h
  rcases h with h|h
  · simp only [named,Bool.or_eq_true,tag,decide_eq_true_eq] at h
    rcases h with ((a|b)|c)|d
    · exact Or.inl (funext a)
    · exact Or.inr (Or.inl (funext b))
    · exact Or.inr (Or.inr (Or.inl (funext c)))
    · exact Or.inr (Or.inr (Or.inr (funext d)))
  · rw [ruledOut,Bool.or_eq_true] at h
    have good := valid.2.2.2 s hs
    rcases h with h|h
    · exact False.elim (fixed_no good h allowedHere.2)
    · have low : field s.design tip < -(1483/10000) := by
        rw [← (readings s good).2.1]
        simpa only [Fraction.value,Int.cast_neg,Int.cast_ofNat,neg_div] using lt_of_below h
      exact False.elim ((not_lt_of_ge (abs_le.mp allowedHere.1).1) low)

def Present (xs : List Input) (p : Design) :=
  p ∈ xs.map Input.design ∧ holes p = 7 ∧ fixed p

theorem info {xs : List Input} (cert : Complete xs) (s : Input) (i : ℕ)
    (hit : xs[i]? = some s) (p : Design) (eq : ∀ j, s.design j = p j) (vol : holes p = 7)
    (ok : checkedFixed s.adjoint) (n : ℤ) (pos : 0 < n) (bb : narrow s.adjoint n) :
    Present xs p ∧ (n:ℝ)/100000000 < cap p ∧ cap p < ((n:ℝ)+1)/100000000 := by
  have hi : s ∈ xs := List.mem_of_getElem? hit
  have good := cert.2.2.2 s hi
  rw [← funext eq] at vol ⊢
  exact ⟨⟨List.mem_map_of_mem hi,vol,fixed_ok good ok⟩,narrow_ok good pos bb⟩

def Four (xs : List Input) : Prop :=
  ∀ p, (p ∈ xs.map Input.design ∧ holes p = 7 ∧ allowed (1483/10000) p) ↔
    p = strictest ∨ p = selected ∨ p = loose ∨ p = fourth

def Frontier (xs : List Input) : Prop :=
  Four xs ∧ cap strictest < cap selected ∧ cap selected < cap fourth ∧ cap fourth < cap loose ∧
  (∀ z, z < cap strictest → ∀ s ∈ xs, holes s.design = 7 → ¬ allowed z s.design) ∧
  (∀ z, cap strictest ≤ z → z < cap selected → unique xs z strictest) ∧
  (∀ z, cap selected ≤ z → z < cap loose → unique xs z selected) ∧
  (∀ z, cap loose ≤ z → unique xs z loose)

theorem reduced {xs : List Input} (four : Four xs) {z : ℝ} (small : z < cap selected)
    (order : cap selected < cap fourth ∧ cap fourth < cap loose ∧ cap selected ≤ 1483/10000)
    {s : Input} (hs : s ∈ xs) (vol : holes s.design = 7) (ok : allowed z s.design) :
    s.design = strictest := by
  have h := ok.1.trans_lt small
  have b : allowed (1483/10000) s.design := ⟨h.le.trans order.2.2,ok.2⟩
  have r := (four s.design).mp ⟨List.mem_map_of_mem hs,vol,b⟩
  rcases r with d|d|d|d
  · exact d
  · rw [d] at h; exact False.elim (lt_irrefl _ h)
  · rw [d] at h; exact False.elim ((not_lt_of_ge (order.1.trans order.2.1).le) h)
  · rw [d] at h; exact False.elim ((not_lt_of_ge order.1.le) h)

theorem finish {xs : List Input} (cert : Complete xs) (passAll : exhaustive xs)
    (prior : Exchange xs) (p : Present xs strictest) (q : Present xs selected)
    (r : Present xs fourth) (s : Present xs loose)
    (a : cap strictest < cap selected) (b : cap selected < cap fourth)
    (c : cap fourth < cap loose) : Frontier xs := by
  have upper : cap loose ≤ 1483/10000 := prior.2.1.le.trans (by norm_num)
  have lib (u : Design) (member : Present xs u) (h : cap u ≤ cap loose) :
      u ∈ xs.map Input.design ∧ holes u = 7 ∧ allowed (1483/10000) u :=
    ⟨member.1, member.2.1, h.trans upper, member.2.2⟩
  have four : Four xs := by
    intro y
    constructor
    · rintro ⟨hy,vol,ok⟩
      obtain ⟨w,hw,rfl⟩ := List.mem_map.mp hy
      exact enumerate cert passAll w hw vol ok
    · rintro (rfl|rfl|rfl|rfl)
      · exact lib _ p ((a.trans b).trans c).le
      · exact lib _ q (b.trans c).le
      · exact lib _ s le_rfl
      · exact lib _ r c.le
  refine ⟨four,a,b,c,?_,?_,prior.2.2.2.1,prior.2.2.2.2⟩
  · intro z h w hw vol ok
    have d := reduced four (h.trans a) ⟨b,c,(b.trans c).le.trans upper⟩ hw vol ok
    have le := ok.1
    rw [d] at le
    exact (not_lt_of_ge le) h
  · intro z lo hi
    refine ⟨p.1,p.2.1,⟨lo,p.2.2⟩,?_⟩
    intro w hw vol other ok
    exact False.elim (other (reduced four hi ⟨b,c,(b.trans c).le.trans upper⟩ hw vol ok))

end BeamCert.Walk.Choice
