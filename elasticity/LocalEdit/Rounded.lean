module

public import LocalEdit.FourBounds
public import LocalEdit.RoundedCheck
public import LocalEdit.MomentCheck
public import LocalEdit.Tie
import Mathlib.Tactic.Ring

/-!
Numerical all-output certificate. The input fields are rounded guesses
and statically admissible local fields. No equilibrium displacement of a
four-hole beam, Green columns, or precomputed stress matrices are inputs.
There is no numerical hypothesis in the final statement about solution d.
-/
@[expose] public section
noncomputable section
namespace LocalEdit.Beam.Broken
open Trial Witness Witnesses

def Enclosed (d : Choice) (u : State) : Prop :=
  holds limit0 (C u) ∧ holds limit1 (u 146) ∧ holds limit2 (u 64) ∧
    holds limit3 ((Part.geometry d).smooth (conform u))

theorem checked_work {u : State} (he : Trial.Equilibrium board.body load u) :
    holds limit0 (C u) := by
  have a := work_bounds (a:=w0) positive balance0 he
  rw [lo00,hi00] at a
  rw [show limit0 = (L00,U00,60*D^2) by decide +kernel]
  exact a

theorem checked_tip {u : State} (he : Trial.Equilibrium board.body load u) :
    holds limit1 (u 146) := by
  have hr : 0 ≤ tipRadius ∧ Gap board D load w0 * Gap board D tip w1 ≤ tipRadius^2 := by
    rw [Gap,Gap,lo00,hi00,lo11,hi11]; exact tip_radius
  have a := point_bounds (a:=w0) (b:=w1) positive balance0 balance1 he hr
  rw [lo01,hi01] at a
  rw [show limit1 = (L01+U01-tipRadius,L01+U01+tipRadius,120*D^2) by decide +kernel]
  simpa [tip,applyRow] using a

theorem checked_mid {u : State} (he : Trial.Equilibrium board.body load u) :
    holds limit2 (u 64) := by
  have hr : 0 ≤ midRadius ∧ Gap board D load w0 * Gap board D middle w2 ≤ midRadius^2 := by
    rw [Gap,Gap,lo00,hi00,lo22,hi22]; exact mid_radius
  have a := point_bounds (a:=w0) (b:=w2) positive balance0 balance2 he hr
  rw [lo02,hi02] at a
  rw [show limit2 = (L02+U02-midRadius,L02+U02+midRadius,120*D^2) by decide +kernel]
  simpa [middle,applyRow] using a

theorem checked_stress {u : State} (he : Trial.Equilibrium board.body load u) :
    holds limit3 (board.smooth (conform u)) := by
  have h : 0 ≤ ms ∧ 3*Gap board D load w0 ≤ 10*ms^2 := by
    rw [Gap,lo00,hi00]; exact ms_ok
  rw [show limit3 = (ml-ms,mh+ms,2*D) by decide +kernel]
  exact stress_bounds (a:=w0) positive balance0 he m4_eq roots h

theorem join_sum (x : V) (p q : Part) :
    (p.join q).total x = p.total x + q.total x := by
  simp only [Part.total,Part.list,List.map_append,List.sum_append]

theorem piece_tie (x : V) : m4 x (0,3) = m4 x (0,5) := rfl

theorem total_tie (x : V) : (Part.cube 0 3).total x = (Part.cube 0 5).total x := by
  have e : Part.cube 0 3 = .join
      (.join (.join (.piece 0 0) (.piece 0 1)) (.join (.piece 0 2) .empty))
      (.join (.piece 0 4) (.piece 0 5)) := rfl
  have f : Part.cube 0 5 = .join
      (.join (.join (.piece 0 0) (.piece 0 1)) (.join (.piece 0 2) (.piece 0 3)))
      (.join (.piece 0 4) .empty) := rfl
  rw [e,f]
  simp only [join_sum]
  simp only [Part.total,Part.list,List.map_nil,List.map_cons,List.sum_nil,
    List.sum_cons,piece_tie]
  ring

theorem stress_tie (x : V) :
    (Part.geometry winner₁).smooth x = (Part.geometry winner₂).smooth x := by
  simp only [Part.smooth,Part.geometry,winner₁,winner₂,join_sum]
  change peak (_ + (Part.common.total x + (((Part.cube 0 3).total x + _) + _))) =
    peak (_ + (Part.common.total x + (((Part.cube 0 5).total x + _) + _)))
  rw [total_tie]

theorem rounded_holds (d : Choice) (hd : d = winner₁ ∨ d = winner₂)
    {u : State} (he : Trial.Equilibrium (model d) load u) : Enclosed d u := by
  have ha : Trial.Equilibrium board.body load u := by
    rw [board,Part.body_eq]
    rcases hd with rfl|rfl
    · exact he
    · intro v
      rw [same_model,same_model,same_model]
      exact he v
  refine ⟨checked_work ha,checked_tip ha,checked_mid ha,?_⟩
  rcases hd with rfl|rfl
  · exact checked_stress ha
  · rw [← stress_tie]
    exact checked_stress ha

/-- Outward rounded to eleven decimal places. -/
theorem all_four (d : Choice) (hd : d = winner₁ ∨ d = winner₂) :
    let u := embed (solution d)
    (67670899980/100000000000 ≤ C u ∧ C u ≤ 67670936154/100000000000) ∧
    (-115961315914/100000000000 ≤ u 146 ∧ u 146 ≤ -115961063455/100000000000) ∧
    (436865277/100000000000 ≤ u 64 ∧ u 64 ≤ 437053222/100000000000) ∧
    (103063248207/100000000000 ≤ (Part.geometry d).smooth (conform u) ∧
      (Part.geometry d).smooth (conform u) ≤ 103318420125/100000000000) := by
  obtain ⟨hc,ht,hm,hs⟩ := rounded_holds d hd (solves d)
  refine ⟨?_,?_,?_,?_⟩
  · simpa only [Int.cast_ofNat] using
      weaken (a:=(67670899980,67670936154,100000000000)) (by decide +kernel) hc
  · simpa only [Int.cast_neg,Int.cast_ofNat] using
      weaken (a:=(-115961315914,-115961063455,100000000000)) (by decide +kernel) ht
  · simpa only [Int.cast_ofNat] using
      weaken (a:=(436865277,437053222,100000000000)) (by decide +kernel) hm
  · simpa only [Int.cast_ofNat] using
      weaken (a:=(103063248207,103318420125,100000000000)) (by decide +kernel) hs

end LocalEdit.Beam.Broken
