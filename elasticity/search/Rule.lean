module

public import Walk
import Mathlib.Tactic.NormNum

/-!
An equal-volume design choice among the checked walk states. A strict
comparison uses the lower endpoint of a work interval first. Only the
remaining states need exact readings. The thresholds are retrospective.
-/

@[expose] public section
noncomputable section
namespace BeamCert.Walk.Choice
open LocalEdit Replay Matrix

def selected : Design := ![4,0,1,2,0,5,2,6]
def holes (p : Design) : ℕ := ∑ i, if p i = 6 then 0 else 1
def charged (s : Input) : Bool := decide (holes s.design = 7)
def isSelected (s : Input) : Bool := decide (∀ i, s.design i = selected i)

def field (p : Design) : g.Field := g.solution (mask p) (g.values load 20)
def work (p : Design) := g.values load 20 ⬝ᵥ field p
def stress (p : Design) := four (g.samples (mask p) (field p))
def feasible (p : Design) : Prop :=
  |field p tip| ≤ 29/200 ∧ |field p mid| ≤ 3/100 ∧ stress p ≤ 9/10

def mark : Fraction := ⟨21379,100000⟩
def below (a b : Fraction) : Bool :=
  decide (0 < a.q ∧ 0 < b.q ∧ a.p*b.q < b.p*a.q)

theorem lt_of_below {a b : Fraction} (ok : below a b) : a.value < b.value := by
  obtain ⟨ha,hb,h⟩ := of_decide_eq_true ok
  apply (div_lt_div_iff₀ (by exact_mod_cast ha : (0:ℝ) < a.q)
    (by exact_mod_cast hb : (0:ℝ) < b.q)).mpr
  exact_mod_cast h

def pass (r : Row) : Bool :=
  r.compliance.y.le mark &&
    linear ⟨⟨-29,200⟩, r.tip.y, ⟨29,200⟩⟩ &&
    linear ⟨⟨-3,100⟩, r.mid.y, ⟨3,100⟩⟩ &&
    peakTest ⟨⟨0,1⟩, r.moment.y, ⟨9,10⟩⟩

def cut (s : Input) : Bool := below mark s.adjoint.compliance.lo
def pruned (s : Input) : Bool := charged s && cut s
def exactReject (r : Row) : Bool :=
  below mark r.compliance.y || below r.tip.y ⟨-29,200⟩

def decision (s : Input) : Bool :=
  if charged s then
    if isSelected s then pass s.adjoint
    else cut s || exactReject s.adjoint
  else true

def verified (xs : List Input) : Bool :=
  decide ((xs.filter charged).length = 359 ∧ (xs.filter pruned).length = 350) &&
    xs.any isSelected && xs.all decision

theorem readings (s : Input) (good : s.established) :
    s.adjoint.compliance.y.value = work s.design ∧
    s.adjoint.tip.y.value = field s.design tip ∧
    s.adjoint.mid.y.value = field s.design mid ∧
    peak s.adjoint.moment.y.value = stress s.design ∧
    s.adjoint.compliance.lo.value ≤ work s.design := by
  have data := good.2.2 (field s.design) (g.solves _ _)
  obtain ⟨rep,box⟩ := data.2 s.adjoint (by simp [Input.rows])
  exact ⟨rep.1, rep.2.1, rep.2.2.1, rep.2.2.2, box.1.1⟩

theorem selected_ok (s : Input) (good : s.established) (ok : pass s.adjoint) :
    work s.design ≤ mark.value ∧ feasible s.design := by
  obtain ⟨w,t,m,sig,_⟩ := readings s good
  simp only [pass, Bool.and_eq_true] at ok
  obtain ⟨⟨⟨a,b⟩,c⟩,d⟩ := ok
  refine ⟨w.symm.trans_le (Fraction.le_sound a), ?_, ?_, ?_⟩
  · rw [← t, abs_le]
    simpa only [Fraction.value, Int.cast_neg, Int.cast_ofNat, neg_div] using linear_correct b
  · rw [← m, abs_le]
    simpa only [Fraction.value, Int.cast_neg, Int.cast_ofNat, neg_div] using linear_correct c
  · rw [← sig]
    simpa only [Fraction.value, Int.cast_ofNat] using (peak_correct d).2

theorem safe (s : Input) (good : s.established) (ok : cut s) :
    mark.value < work s.design :=
  (lt_of_below ok).trans_le (readings s good).2.2.2.2

theorem reject (s : Input) (good : s.established)
    (ok : cut s || exactReject s.adjoint) (yes : feasible s.design) :
    mark.value < work s.design := by
  rw [Bool.or_eq_true, exactReject, Bool.or_eq_true] at ok
  obtain ⟨w,t,_⟩ := readings s good
  rcases ok with c | a | b
  · exact safe s good c
  · exact (lt_of_below a).trans_eq w
  · have h : field s.design tip < -(29/200) := by
      rw [← t]
      simpa only [Fraction.value,Int.cast_neg,Int.cast_ofNat,neg_div] using lt_of_below b
    exact False.elim (not_lt_of_ge (abs_le.mp yes.1).1 h)

def Optimum (xs : List Input) : Prop :=
  (xs.filter charged).length = 359 ∧ (xs.filter pruned).length = 350 ∧
  selected ∈ xs.map Input.design ∧ holes selected = 7 ∧
  work selected ≤ 21379/100000 ∧ feasible selected ∧
  (∀ s ∈ xs, pruned s → work selected < work s.design) ∧
  ∀ s ∈ xs, holes s.design = 7 → s.design ≠ selected → feasible s.design →
    work selected < work s.design

theorem solve {xs : List Input} (all : Complete xs) (ok : verified xs) : Optimum xs := by
  rw [verified, Bool.and_eq_true, Bool.and_eq_true] at ok
  obtain ⟨hc,hp⟩ := of_decide_eq_true ok.1.1
  obtain ⟨s,hs,hit⟩ := List.any_eq_true.mp ok.1.2
  have hsel : s.design = selected := funext (of_decide_eq_true hit)
  have count : holes selected = 7 := by decide +kernel
  have acted := List.all_eq_true.mp ok.2
  have proved := all.2.2.2
  have win : work selected ≤ mark.value ∧ feasible selected := by
    rw [← hsel]
    apply selected_ok s (proved s hs)
    have ch : charged s := decide_eq_true (hsel ▸ count : holes s.design = 7)
    simpa only [decision, ch, hit, ite_true] using acted s hs
  refine ⟨hc,hp,List.mem_map.mpr ⟨s,hs,hsel⟩,count,?_,win.2,?_,?_⟩
  · simpa only [mark,Fraction.value,Int.cast_ofNat] using win.1
  · intro a ha h
    rw [pruned, Bool.and_eq_true] at h
    exact win.1.trans_lt (safe a (proved a ha) h.2)
  · intro a ha size ne poss
    have skip : isSelected a = false := by
      apply Bool.eq_false_iff.mpr
      exact fun eq => ne (funext (of_decide_eq_true eq))
    have ch : charged a := decide_eq_true size
    have branch : (cut a || exactReject a.adjoint) = true := by
      simpa only [decision, ch, skip, ite_true, Bool.false_eq_true, ite_false] using acted a ha
    exact win.1.trans_lt (reject a (proved a ha) branch poss)

end BeamCert.Walk.Choice
