module

public import Rule
import Mathlib.Tactic.NormNum
import Mathlib.Tactic.Linarith

/-!
Vary the allowed tip motion continuously. Only the nine unresolved rows
are read at full precision. No additional equilibrium solves are required.
-/

@[expose] public section
noncomputable section
namespace BeamCert.Walk.Choice
open LocalEdit Replay

def loose : Design := ![3,0,0,0,2,2,2,6]
def isLoose (s : Input) : Bool := decide (∀ i, s.design i = loose i)
def cap (p : Design) := |field p tip|
def allowed (t : ℝ) (p : Design) : Prop :=
  cap p ≤ t ∧ |field p mid| ≤ 3/100 ∧ stress p ≤ 9/10
def unique (xs : List Input) (t : ℝ) (p : Design) : Prop :=
  p ∈ xs.map Input.design ∧ holes p = 7 ∧ allowed t p ∧
    ∀ s ∈ xs, holes s.design = 7 → s.design ≠ p → allowed t s.design → work p < work s.design

def target : Fraction := ⟨21321,100000⟩

def solutions (pivot : Fraction) (r : Row) : Bool :=
  r.compliance.y.le target &&
    r.tip.y.le pivot && pivot.le r.tip.y &&
    below ⟨-14779500,100000000⟩ pivot && below pivot ⟨-14779499,100000000⟩ &&
    linear ⟨⟨-3,100⟩, r.mid.y, ⟨3,100⟩⟩ &&
    peakTest ⟨⟨0,1⟩, r.moment.y, ⟨9,10⟩⟩

def compareAt (pivot : Fraction) (s : Input) : Bool :=
  if charged s then
    if cut s then true
    else if isLoose s then solutions pivot s.adjoint
    else below target s.adjoint.compliance.y &&
      (isSelected s || below mark s.adjoint.compliance.y || s.adjoint.tip.y.le pivot)
  else true

def control (xs : List Input) (pivot : Fraction) : Bool :=
  xs.any (fun s => isLoose s && !cut s) && xs.all (compareAt pivot)

def Exchange (xs : List Input) : Prop :=
  14779499/100000000 < cap loose ∧ cap loose < 14779500/100000000 ∧
  work loose < work selected ∧
  (∀ t, cap selected ≤ t → t < cap loose → unique xs t selected) ∧
  (∀ t, cap loose ≤ t → unique xs t loose)

theorem loose_ok {pivot : Fraction} {s : Input} (good : s.established)
    (same : s.design = loose) (ok : solutions pivot s.adjoint) :
    work loose ≤ target.value ∧ cap loose = -pivot.value ∧
    14779499/100000000 < cap loose ∧ cap loose < 14779500/100000000 ∧
    |field loose mid| ≤ 3/100 ∧ stress loose ≤ 9/10 := by
  obtain ⟨w,t,m,sig,_⟩ := readings s good
  rw [same] at w t m sig
  simp only [solutions, Bool.and_eq_true] at ok
  obtain ⟨⟨⟨⟨⟨⟨a,b⟩,c⟩,d⟩,e⟩,j⟩,k⟩ := ok
  have eq : field loose tip = pivot.value :=
    t.symm.trans ((Fraction.le_sound b).antisymm (Fraction.le_sound c))
  have neg : pivot.value < -(14779499/100000000) := by
    simpa only [Fraction.value,Int.cast_neg,Int.cast_ofNat,neg_div] using lt_of_below e
  have pos : -(14779500/100000000) < pivot.value := by
    simpa only [Fraction.value,Int.cast_neg,Int.cast_ofNat,neg_div] using lt_of_below d
  have val : cap loose = -pivot.value := by
    rw [cap,eq,abs_of_neg (by linarith : pivot.value < 0)]
  refine ⟨w.symm.trans_le (Fraction.le_sound a),val,?_,?_,?_,?_⟩
  · rw [val]; linarith
  · rw [val]; linarith
  · rw [← m, abs_le]
    simpa only [Fraction.value,Int.cast_neg,Int.cast_ofNat,neg_div] using linear_correct j
  · rw [← sig]
    simpa only [Fraction.value,Int.cast_ofNat] using (peak_correct k).2

theorem rates : target.value < mark.value := by norm_num [target,mark,Fraction.value]

theorem transitions {xs : List Input} {pivot : Fraction}
    (all : Complete xs) (initial : Optimum xs) (ok : control xs pivot) : Exchange xs := by
  obtain ⟨_,_,has,sz,c,accept,_,_⟩ := initial
  have bound : work selected ≤ mark.value := by
    simpa only [mark,Fraction.value,Int.cast_ofNat] using c
  rw [control,Bool.and_eq_true] at ok
  obtain ⟨s,hs,cert⟩ := List.any_eq_true.mp ok.1
  rw [Bool.and_eq_true,Bool.not_eq_true'] at cert
  have same : s.design = loose := funext (of_decide_eq_true cert.1)
  have size : holes loose = 7 := by decide +kernel
  have live : charged s := decide_eq_true (same ▸ size : holes s.design = 7)
  have acts := List.all_eq_true.mp ok.2
  have checked := all.2.2.2
  have first : solutions pivot s.adjoint := by
    simpa only [compareAt,live,cert.2,cert.1,ite_true,Bool.false_eq_true,ite_false] using acts s hs
  obtain ⟨low,idtip,l,u,y,z⟩ := loose_ok (checked s hs) same first
  have key : ∀ r ∈ xs, holes r.design = 7 → r.design ≠ loose →
      work loose < work r.design ∧
      (r.design = selected ∨ work selected < work r.design ∨ cap loose ≤ cap r.design) := by
    intro r member mass neq
    by_cases okcut : cut r
    · have h := safe r (checked r member) okcut
      exact ⟨low.trans_lt (rates.trans h),Or.inr (Or.inl (bound.trans_lt h))⟩
    have skip : isLoose r = false := by
      apply Bool.eq_false_iff.mpr
      exact fun eq => neq (funext (of_decide_eq_true eq))
    have read := acts r member
    have ch : charged r := decide_eq_true mass
    simp only [compareAt,ch,okcut,skip,ite_true,ite_false,Bool.false_eq_true,Bool.and_eq_true,
      Bool.or_eq_true] at read
    obtain ⟨w,t,_⟩ := readings r (checked r member)
    refine ⟨low.trans_lt ((lt_of_below read.1).trans_eq w),?_⟩
    rcases read.2 with (eq|win)|mv
    · exact Or.inl (funext (of_decide_eq_true eq))
    · exact Or.inr (Or.inl (bound.trans_lt ((lt_of_below win).trans_eq w)))
    · right; right
      rw [idtip,cap,← t]
      exact (neg_le_neg (Fraction.le_sound mv)).trans (neg_le_abs _)
  refine ⟨l,u,?_,?_,?_⟩
  · obtain ⟨r,hr,eq⟩ := List.mem_map.mp has
    have no : selected ≠ loose := by
      intro bad
      have h := congrFun bad 0
      exact (by decide +kernel : selected 0 ≠ loose 0) h
    exact (key r hr (eq ▸ sz) (eq ▸ no)).1.trans_eq (congrArg work eq)
  · intro level above lt
    refine ⟨has,sz,⟨above,accept.2⟩,?_⟩
    intro r hr mass neq valid
    have h := valid.1.trans_lt lt
    have no : r.design ≠ loose := fun bad => (ne_of_lt h) (congrArg cap bad)
    exact ((key r hr mass no).2.resolve_left neq).resolve_right (not_le.mpr h)
  · intro level above
    exact ⟨List.mem_map.mpr ⟨s,hs,same⟩,size,⟨above,y,z⟩,
      fun r hr mass neq _ => (key r hr mass neq).1⟩

end BeamCert.Walk.Choice
