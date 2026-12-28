module

public import BeamRecords
import Mathlib.Tactic.NormNum
import Mathlib.Tactic.Linarith

/-!
The actual 32 × 8 × 6 beam with its two probes, tip load, and numbering
for all possible single cuts. An omitted tetrahedron has identically zero
response. All computations of solutions here mean exact real equilibrium.
-/

@[expose] public section
noncomputable section
namespace BeamCert.Large
open Matrix LocalEdit LocalEdit.ResidualBox CutMargins

set_option maxRecDepth 32768
set_option maxHeartbeats 2000000

abbrev g : Grid := ⟨32,8,6,by decide,by decide⟩

def cubeID : g.Cell ≃ Fin 1536 :=
  (Equiv.prodCongr (Equiv.refl _) finProdFinEquiv).trans finProdFinEquiv

def cutID : g.Tet ≃ Fin 9216 :=
  (Equiv.prodCongr cubeID (Equiv.refl _)).trans finProdFinEquiv

def mask (i : ℕ) (c : g.Cell) : Option (Fin 6) :=
  if h : i < 9216 then
    let t := cutID.symm ⟨i,h⟩
    if c = t.1 then some t.2 else none
  else none

theorem missing (i : Fin 9216) (c : g.Cell) (k : Fin 6) :
    mask i.val c = some k ↔ cutID (c,k) = i := by
  rw [mask, dite_eq_left i.isLt, ← Equiv.eq_symm_apply]
  simp only
  split <;> simp_all [Prod.ext_iff]
  exact eq_comm

theorem exactly_one (i : Fin 9216) :
    ∃! t : g.Tet, mask i.val t.1 = some t.2 := by
  refine ⟨cutID.symm i, (missing i _ _).mpr (cutID.apply_symm_apply i), ?_⟩
  intro t h
  apply cutID.injective
  rw [cutID.apply_symm_apply]
  exact (missing i _ _).mp h

def tip : g.Dof := g.encode (31,0,0,2)
def mid : g.Dof := g.encode (15,8,0,1)
def loaded (t : Fin 3) : g.Dof := g.encode (31,8,6,t)

theorem indices : tip.val = 5861 ∧ mid.val = 3004 ∧
    (loaded 0).val = 6045 ∧ (loaded 1).val = 6046 ∧ (loaded 2).val = 6047 := by
  decide +kernel

theorem winning_location : cutID ((30,6,5),3) = 8889 := by decide +kernel

def f (i : g.Dof) : ℝ :=
  if i = loaded 0 then 1/5 else
  if i = loaded 1 then 1/10 else
  if i = loaded 2 then -(1/4) else 0

theorem magnitude : ∑ i, |f i| = 11/20 := by
  have h₀ : loaded 0 ≠ loaded 1 := by decide +kernel
  have h₁ : loaded 0 ≠ loaded 2 := by decide +kernel
  have h₂ : loaded 1 ≠ loaded 2 := by decide +kernel
  have abs_val (i : g.Dof) : |f i| =
      (if i = loaded 0 then 1/5 else 0) +
      (if i = loaded 1 then 1/10 else 0) +
      (if i = loaded 2 then 1/4 else 0) := by
    unfold f
    split_ifs with a b c
    all_goals first | subst i; contradiction | norm_num
  rw [Finset.sum_congr rfl (fun i _ => abs_val i)]
  norm_num [Finset.sum_add_distrib]

def u (i : ℕ) := g.solution (mask i) f
def work (i : ℕ) := f ⬝ᵥ u i
def motion (i : ℕ) := u i tip
def other (i : ℕ) := u i mid
def stress (i : ℕ) := four (g.samples (mask i) (u i))

theorem supported (i : ℕ) :
    (g.K (mask i)).PosDef ∧ g.K (mask i) *ᵥ u i = f ∧
      ∀ v, g.K (mask i) *ᵥ v = f → v = u i :=
  ⟨g.supported _, g.solves _ _, fun _ h => Matrix.mulVec_injective_of_isUnit
    (g.supported _).isUnit (h.trans (g.solves _ _).symm)⟩

def numbers (e : Receipt) : Bool :=
  decide (e.C = 122305904640 ∧ e.load.p = 11 ∧ e.load.q = 20)

theorem inputs {e : Receipt} (ok : numbers e) :
    coefficient g.nx ≤ (e.C:ℝ) ∧ e.load.value = ∑ i, |f i| := by
  obtain ⟨h₁,h₂,h₃⟩ := of_decide_eq_true ok
  refine ⟨(coefficient_le g.nx).trans ?_, ?_⟩
  · rw [h₁]
    norm_num [g]
  · rw [magnitude, Replay.Fraction.value, h₂, h₃]
    norm_num

/-- The remaining assumptions concern trial data only, evaluated on the
given 6048-coordinate system. No exact equilibrium values are inputs. -/
def Trial (i : ℕ) (w : g.Field) (e : Receipt) := g.Trial (mask i) f tip mid w e

def output (i : ℕ) (e : Receipt) : Prop :=
  Receipt.fits e.core (work i) (motion i) (other i) (stress i) ∧
  Binary64.ExactDisplay e.display (work i) (motion i) (other i) (stress i) ∧
  ∀ b ∈ e.variants, Receipt.fits b (work i) (motion i) (other i) (stress i)

def Optimal : Prop :=
  ∀ i < 9216, work i ≤ (256687:ℝ)/100000 ∧ |motion i| ≤ (734288:ℝ)/100000 ∧
    (i ≠ 8889 → stress 8889 < stress i)

theorem same_objective (i : ℕ) (w : g.Field) :
    (g.instanceOf (mask i) f tip mid w).objective = stress i :=
  g.four_indexed (mask i) (u i)

/-- Keep the grid abstract during the proof so that reduction does not
try to enumerate its finite element index while rewriting the outputs. -/
private theorem family (b : Grid) (m : ℕ → b.Mask) (load : b.Field) (j k : b.Dof)
    {xs : List Sample} {goal : Ranking.Goal}
    (winner : goal.winner = 8889)
    (workCap : goal.workLimit = 2566870000000)
    (tipCap : goal.motionLimit = 7342880000000) (scale : goal.scale = 1000000000000)
    (ok : Valid goal 0 9216 xs)
    (v : ℕ → b.Field)
    (hs : ∀ s ∈ xs, coefficient b.nx ≤ (s.control.C:ℝ) ∧
      s.control.load.value = ∑ i, |load i|)
    (trial : ∀ s ∈ xs, b.Trial (m s.selection.id) load j k (v s.selection.id) s.control) :
    let x := fun i => b.solution (m i) load
    let C := fun i => load ⬝ᵥ x i
    let X := fun i => x i j
    let Y := fun i => x i k
    let S := fun i => four (b.samples (m i) (x i))
    (∀ s ∈ xs, let i := s.selection.id
      Receipt.fits s.control.core (C i) (X i) (Y i) (S i) ∧
      Binary64.ExactDisplay s.control.display (C i) (X i) (Y i) (S i) ∧
      ∀ r ∈ s.control.variants, Receipt.fits r (C i) (X i) (Y i) (S i)) ∧
    (∀ i < 9216, C i ≤ (256687:ℝ)/100000 ∧ |X i| ≤ (734288:ℝ)/100000 ∧
      (i ≠ 8889 → S 8889 < S i)) := by
  let D := fun i => b.instanceOf (m i) load j k (v i)
  have match_all : ∀ s ∈ xs, (D s.selection.id).Matches s.control := by
    intro s h
    obtain ⟨h₁,h₂⟩ := hs s h
    exact b.of_trial (m s.selection.id) load j k h₁ h₂ (trial s h)
  have win : goal.winner < 9216 := by rw [winner]; decide
  have pos : 0 < goal.scale := by rw [scale]; decide
  obtain ⟨outputs, choice⟩ := conclude ok win pos match_all
  have obj (i : ℕ) : (D i).objective = four (b.samples (m i) (b.solution (m i) load)) :=
    b.four_indexed _ _
  constructor
  · intro s h
    have ho := outputs s h
    simp only [Instance.Outputs, obj] at ho
    exact ho
  · intro i h
    have hc := choice i h
    rw [workCap,tipCap,scale,winner] at hc
    simp only [obj] at hc
    refine ⟨hc.1.trans_eq ?_, hc.2.1.trans_eq ?_, hc.2.2⟩ <;> norm_num

theorem from_summaries {xs : List Sample} {goal : Ranking.Goal}
    (winner : goal.winner = 8889)
    (workCap : goal.workLimit = 2566870000000)
    (tipCap : goal.motionLimit = 7342880000000) (scale : goal.scale = 1000000000000)
    (ok : Valid goal 0 9216 xs) (hs : ∀ s ∈ xs, numbers s.control)
    (v : ℕ → g.Field) (trial : ∀ s ∈ xs, Trial s.selection.id (v s.selection.id) s.control) :
    (∀ s ∈ xs, output s.selection.id s.control) ∧ Optimal :=
  family g mask f tip mid winner workCap tipCap scale ok v (fun s h => inputs (hs s h)) trial

end BeamCert.Large
