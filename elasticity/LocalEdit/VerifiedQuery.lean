module

public import LocalEdit.Port
public import LocalEdit.PropagationError

/-!
End-to-end certified intervals from an approximate LOCAL solve. Assume
the fixed exterior operator is positive definite. Verify two families of
row inequalities on the reduced system. Then the full edited equations
have a unique solution and the enclosures apply simultaneously to all
outputs. No statement about the speed or correctness of BLAS is needed.
-/
@[expose] public section
noncomputable section
open Matrix
namespace LocalEdit.Port
open Radius

variable {E T X O I J : Type*} [LinearOrder (Option T)]
variable [Fintype T] [Fintype X] [Fintype J]
variable (r : Edit T X O J) (c : Cache T O) (ε : ℝ) (v ρ : X → ℝ)

structure Box (O : Type*) where
  lo : Outputs O
  hi : Outputs O

def Box.holds (b : Box O) (u : Outputs O) :=
  (b.lo.work ≤ u.work ∧ u.work ≤ b.hi.work) ∧
  (∀ o, b.lo.readings o ≤ u.readings o ∧ u.readings o ≤ b.hi.readings o) ∧
  (b.lo.stress4 ≤ u.stress4 ∧ u.stress4 ≤ b.hi.stress4)

def moment (x : X → ℝ) :=
  let w := Packed.mono (augment (r.R *ᵥ x))
  ε^4 + w ⬝ᵥ c.H *ᵥ w + ∑ j, vm2 (r.stress j *ᵥ x)^2

def rowRadius (o : O) :=
  spread (c.rows o) (affineRow 0 (radius r.R ρ)) + spread (r.q o) ρ

def momentRadius :=
  let z := augment (r.R *ᵥ v)
  quadratic c.H (Packed.mono z) (monomials z (affineRow 0 (radius r.R ρ))) +
    ∑ j, stress (r.stress j) v ρ

def interval : Box O :=
  let a := read r c ε v
  let d := spread (load r c) ρ
  let p := rowRadius r c ρ
  let m := moment r c ε v
  let e := momentRadius r c v ρ
  ⟨⟨a.work-d,fun o => a.readings o-p o,peak (m-e)⟩,
   ⟨a.work+d,fun o => a.readings o+p o,peak (m+e)⟩⟩

theorem moment_error {x : X → ℝ} (h : Near x v ρ) :
    |moment r c ε x - moment r c ε v| ≤ momentRadius r c v ρ := by
  unfold moment momentRadius
  dsimp only
  refine add_bound ?_ (sum_bound fun j => stress_bound (r.stress j) h)
  rw [add_sub_add_left_eq_sub]
  exact quadratic_bound _ (mono_bound (augment_bound (mapped r.R h)))

theorem endpoints {a b d : ℝ} (h : |a-b| ≤ d) : b-d ≤ a ∧ a ≤ b+d := by
  rw [abs_le] at h
  constructor <;> linarith only [h.1,h.2]

theorem valid_interval {x : X → ℝ} (h : Near x v ρ) :
    (interval r c ε v ρ).holds (read r c ε x) := by
  have hw : |(read r c ε x).work - (read r c ε v).work| ≤ spread (load r c) ρ := by
    simp only [read,add_sub_add_left_eq_sub]
    exact linear _ h
  have hr (o : O) : |(read r c ε x).readings o - (read r c ε v).readings o| ≤
      rowRadius r c ρ o :=
    add_bound (linear _ (augment_bound (mapped r.R h))) (linear _ h)
  have hs := endpoints (moment_error r c ε v ρ h)
  exact ⟨endpoints hw,fun o => endpoints (hr o),peak_mono hs.1,peak_mono hs.2⟩

variable [Fintype E] [Fintype I] [DecidableEq E] [DecidableEq X]

/-- The numerical certificate and all the output interval calculations
use only T, X, J, O. A preconditioner R need not be trusted or invertible
a priori. In particular it may have been proposed by a floating-point solve. -/
theorem guaranteed (a : Base E T O I) (R : Matrix X X ℝ)
    (h : a.A.PosDef) (check : Valid (matrix r (prepare a)) R (load r (prepare a)) v ρ) :
    (∃! u : (E → ℝ) × (X → ℝ), full a r u.1 u.2) ∧
    ∀ y x, full a r y x →
      (interval r (prepare a) ε v ρ).holds (readFull a r ε y x) := by
  obtain ⟨hu,hn⟩ := enclosure check
  obtain ⟨unique,outputs⟩ := certified_query a r h hu ε
  refine ⟨unique,?_⟩
  intro y x he
  rw [← outputs _ _ he]
  exact valid_interval r (prepare a) ε v ρ hn

end LocalEdit.Port
