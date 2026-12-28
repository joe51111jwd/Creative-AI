module

public import LocalEdit.Packed
import Mathlib.Tactic.Abel

/-!
A single offline / online theorem. Only the prepared port depends on the
exterior. The local space X, its transfer R to trace coordinates, the
extra loads, the local output components and the stress samples may all
change between calls. Exterior and local observations add. The trace is
the only index of the stored fourth-order stress tensor.
-/
@[expose] public section
noncomputable section
open Matrix
namespace LocalEdit.Port

variable {E T X O I J : Type*}

/-- E contains interior unknowns of the fixed substructure, T its trace.
I indexes its stress samples. O indexes the linear outputs. -/
structure Base (E T O I : Type*) where
  A : Matrix E E ℝ
  B : Matrix E T ℝ
  D : Matrix T T ℝ
  f : E → ℝ
  g : T → ℝ
  p : O → E → ℝ
  q : O → T → ℝ
  stressE : I → Fin 6 → E → ℝ
  stressT : I → Fin 6 → T → ℝ

/-- X includes the trace and all active private unknowns. A zero column
of R lets a new private coordinate have no direct effect on the exterior. -/
structure Edit (T X O J : Type*) where
  R : Matrix T X ℝ
  D : Matrix X X ℝ
  g : X → ℝ
  q : O → X → ℝ
  stress : J → Matrix (Fin 6) X ℝ

structure Outputs (O : Type*) where
  work : ℝ
  readings : O → ℝ
  stress4 : ℝ

variable [LinearOrder (Option T)]

abbrev Idx (T : Type*) [LinearOrder (Option T)] := Packed.Upper (Option T)

structure Cache (T O : Type*) [LinearOrder (Option T)] where
  S : Matrix T T ℝ
  b : T → ℝ
  c : ℝ
  rows : O → Option T → ℝ
  H : Matrix (Idx T) (Idx T) ℝ

variable [Fintype T] [Fintype X] [Fintype E] [Fintype I] [Fintype J]
variable [DecidableEq E] (a : Base E T O I) (r : Edit T X O J)

def response (i : I) : Matrix (Fin 6) (Option T) ℝ :=
  Matrix.of (fun k => rowCache a.A a.B a.f (a.stressE i k) (a.stressT i k))

def prepare : Cache T O :=
  let Q := Packed.table (response a)
  ⟨schur a.A a.B a.D,rhs a.A a.B a.f a.g,a.f ⬝ᵥ a.A⁻¹ *ᵥ a.f,
    fun o => rowCache a.A a.B a.f (a.p o) (a.q o),Qᵀ * Q⟩

def matrix (c : Cache T O) : Matrix X X ℝ := r.Rᵀ * c.S * r.R + r.D
def load (c : Cache T O) : X → ℝ := r.Rᵀ *ᵥ c.b + r.g

/-- The two block rows of the uncondensed, changed system. -/
def full (y : E → ℝ) (x : X → ℝ) :=
  Equilibrium a.A (a.B * r.R) (r.Rᵀ * a.D * r.R + r.D) a.f (r.Rᵀ *ᵥ a.g + r.g) y x

def readFull (ε : ℝ) (y : E → ℝ) (x : X → ℝ) : Outputs O :=
  ⟨a.f ⬝ᵥ y + (r.Rᵀ *ᵥ a.g + r.g) ⬝ᵥ x,
    fun o => a.p o ⬝ᵥ y + a.q o ⬝ᵥ (r.R *ᵥ x) + r.q o ⬝ᵥ x,
    peak (ε^4 + (∑ i, vm2 (fun k => a.stressE i k ⬝ᵥ y +
      a.stressT i k ⬝ᵥ (r.R *ᵥ x))^2) + ∑ j, vm2 (r.stress j *ᵥ x)^2)⟩

/-- The only numerical arguments here are the stored cache, current edit,
regularizer and local unknowns. No E- or I-dimensional data are required. -/
def read (c : Cache T O) (ε : ℝ) (x : X → ℝ) : Outputs O :=
  let z := augment (r.R *ᵥ x)
  let w := Packed.mono z
  ⟨c.c + load r c ⬝ᵥ x,fun o => c.rows o ⬝ᵥ z + r.q o ⬝ᵥ x,
    peak (ε^4 + w ⬝ᵥ c.H *ᵥ w + ∑ j, vm2 (r.stress j *ᵥ x)^2)⟩

omit [Fintype J] [Fintype X] in
theorem schur_eq :
    schur a.A (a.B * r.R) (r.Rᵀ * a.D * r.R + r.D) = matrix r (prepare a) := by
  simp only [schur,matrix,prepare,transpose_mul,Matrix.mul_sub,Matrix.sub_mul,Matrix.mul_assoc]
  abel

omit [Fintype J] [Fintype X] in
theorem rhs_eq :
    rhs a.A (a.B * r.R) a.f (r.Rᵀ *ᵥ a.g + r.g) = load r (prepare a) := by
  simp only [rhs,load,prepare,transpose_mul,mulVec_sub,mulVec_mulVec,Matrix.mul_assoc]
  abel

omit [LinearOrder (Option T)] [Fintype I] [Fintype J] in
theorem lift_eq (x : X → ℝ) : liftExterior a.A (a.B * r.R) a.f x =
    liftExterior a.A a.B a.f (r.R *ᵥ x) := by
  simp only [liftExterior,mulVec_mulVec,Matrix.mul_assoc]

omit [Fintype J] in
theorem equilibrium_iff (h : IsUnit a.A) (y : E → ℝ) (x : X → ℝ) :
    full a r y x ↔ y = liftExterior a.A a.B a.f (r.R *ᵥ x) ∧
      matrix r (prepare a) *ᵥ x = load r (prepare a) := by
  rw [full,condense_iff _ _ _ _ _ h,lift_eq,schur_eq,rhs_eq]

theorem read_eq (h : a.A.PosDef) {y : E → ℝ} {x : X → ℝ} (he : full a r y x) (ε : ℝ) :
    read r (prepare a) ε x = readFull a r ε y x := by
  have hy := ((equilibrium_iff a r h.isUnit y x).mp he).1
  have hc : (prepare a).c + load r (prepare a) ⬝ᵥ x =
      a.f ⬝ᵥ y + (r.Rᵀ *ᵥ a.g + r.g) ⬝ᵥ x := by
    rw [hy,← lift_eq,compliance _ _ _ _ h, rhs_eq]; rfl
  have hr (o : O) : (prepare a).rows o ⬝ᵥ augment (r.R *ᵥ x) =
      a.p o ⬝ᵥ y + a.q o ⬝ᵥ (r.R *ᵥ x) := by
    rw [hy]
    exact row_cache_correct _ _ _ _ _ _
  have hs (i : I) : response a i *ᵥ augment (r.R *ᵥ x) =
      fun k => a.stressE i k ⬝ᵥ y + a.stressT i k ⬝ᵥ (r.R *ᵥ x) := by
    rw [hy]
    exact funext fun k => row_cache_correct _ _ _ _ _ _
  have hv := Packed.packed_gram (response a) (augment (r.R *ᵥ x))
  simp only [hs] at hv
  change Packed.mono (augment (r.R *ᵥ x)) ⬝ᵥ (prepare a).H *ᵥ
    Packed.mono (augment (r.R *ᵥ x)) = _ at hv
  simp only [read,readFull,hc,hr,hv]

variable [DecidableEq X]

omit [Fintype J] in
theorem stability (h : a.A.PosDef)
    (hk : (fromBlocks a.A (a.B * r.R) (a.B * r.R)ᵀ (r.Rᵀ*a.D*r.R+r.D)).PosSemidef) :
    (fromBlocks a.A (a.B * r.R) (a.B * r.R)ᵀ (r.Rᵀ*a.D*r.R+r.D)).PosDef ↔
      IsUnit (matrix r (prepare a)) := by
  rw [supported_iff _ _ _ h hk,schur_eq]

def query (c : Cache T O) (ε : ℝ) : Outputs O :=
  read r c ε ((matrix r c)⁻¹ *ᵥ load r c)

/-- Exactness of a complete query, including every fixed and local stress
sample, arbitrary signed linear outputs and load changes on X. -/
theorem certified_query (h : a.A.PosDef) (hok : IsUnit (matrix r (prepare a))) (ε : ℝ) :
    (∃! u : (E → ℝ) × (X → ℝ), full a r u.1 u.2) ∧
    ∀ y x, full a r y x → query r (prepare a) ε = readFull a r ε y x := by
  constructor
  · apply unique_equilibrium _ _ _ _ _ h.isUnit
    rwa [schur_eq]
  intro y x he
  have hx := ((equilibrium_iff a r h.isUnit y x).mp he).2
  have e := (solve_iff hok x _).mp hx
  rw [query, ← e, read_eq _ _ h he]

end LocalEdit.Port
