module

public import GridAssembly
import Mathlib.Tactic.FieldSimp
import Mathlib.Tactic.Ring
import Mathlib.Tactic.Positivity

/-!
Check measurements and full equilibrium by integer arithmetic. In
particular the input does not supply a matrix, a stability constant or
an assumption about the accuracy of an external solver.
-/

@[expose] public section
noncomputable section
namespace BeamCert.Grid
open LocalEdit Replay Matrix ResidualField
variable (g : Grid) (m : g.Mask) (b : g.ZField) (q : ℤ) (x : g.ZField) (d : ℤ)

def balanced : Bool := decide (0 < d ∧ 0 < q ∧
    ∀ i : g.Dof, q * g.forces m x i = 6*d*b i)

theorem exact_solution (ok : g.balanced m b q x d) :
    g.K m *ᵥ g.values x d = g.values b q := by
  obtain ⟨hd,hq,h⟩ := of_decide_eq_true ok
  funext i
  rw [g.assembled_action]
  change _ = (b i:ℝ)/(q:ℝ)
  apply (div_eq_div_iff (by positivity) (by positivity)).mpr
  have h' := congrArg (fun z : ℤ => (z:ℝ)) (h i)
  simp only [Int.cast_mul,Int.cast_ofNat] at h'
  rw [mul_comm, h', mul_comm]

def workRatio : Fraction := ⟨∑ i, b i * x i, q*d⟩

theorem workRatio_eq :
    (g.workRatio b q x d).value = g.values b q ⬝ᵥ g.values x d := by
  simp only [workRatio,Fraction.value, Int.cast_sum, Int.cast_mul, dotProduct,
    values, div_eq_mul_inv, Finset.sum_mul, _root_.mul_inv_rev]
  apply Finset.sum_congr rfl
  intro i _
  ring

variable (j k : g.Dof)

def truthful (r : Row) : Bool :=
  same r.compliance.y (g.workRatio b q x d) && same r.tip.y ⟨x j,d⟩ &&
    same r.mid.y ⟨x k,d⟩ && same r.moment.y (g.ratio m x d)

def recorded (r : Row) (u : g.Field) :=
  r.compliance.y.value = g.values b q ⬝ᵥ u ∧ r.tip.y.value = u j ∧ r.mid.y.value = u k ∧
  peak r.moment.y.value = four (g.samples m u)

def covers (r : Row) (u : g.Field) :=
  ResidualBox.Receipt.fits r (g.values b q ⬝ᵥ u) (u j) (u k) (four (g.samples m u))

theorem truthful_eq {r : Row} (hd : 0 < d) (h : g.truthful m b q x d j k r) :
    g.recorded m b q j k r (g.values x d) := by
  simp only [truthful, Bool.and_eq_true] at h
  obtain ⟨⟨⟨a₁,a₂⟩,a₃⟩,a₄⟩ := h
  refine ⟨(same_value a₁).trans (g.workRatio_eq b q x d),
    same_value a₂, same_value a₃, ?_⟩
  rw [same_value a₄, g.assembled_peak m x d hd]

def verified (rows : List Row) : Bool :=
  g.balanced m b q x d && rows.all (fun r => g.truthful m b q x d j k r && check r)

def Certificate (rows : List Row) : Prop :=
  (g.K m).PosDef ∧ g.K m *ᵥ g.values x d = g.values b q ∧
    ∀ u, g.K m *ᵥ u = g.values b q →
      u = g.values x d ∧ ∀ r ∈ rows, g.recorded m b q j k r u ∧ g.covers m b q j k r u

theorem valid {rows : List Row} (h : g.verified m b q x d j k rows) :
    g.Certificate m b q x d j k rows := by
  rw [verified, Bool.and_eq_true] at h
  have eq := g.exact_solution m b q x d h.1
  refine ⟨g.supported m, eq, fun u hu => ?_⟩
  have ident := Matrix.mulVec_injective_of_isUnit (g.supported m).isUnit
    (hu.trans eq.symm)
  refine ⟨ident, ?_⟩
  rw [ident]
  intro r hr
  have hr' := List.all_eq_true.mp h.2 r hr
  rw [Bool.and_eq_true] at hr'
  have rep := g.truthful_eq m b q x d j k (of_decide_eq_true h.1).1 hr'.1
  refine ⟨rep, ?_⟩
  have bounds := check_sound hr'.2
  rw [Valid, rep.1, rep.2.1, rep.2.2.1, rep.2.2.2] at bounds
  exact bounds

end BeamCert.Grid
