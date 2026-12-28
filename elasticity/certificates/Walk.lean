module

public import GridEvidence
import Mathlib.Data.List.Chain

/-!
The independent walking test. The solver provides candidate output boxes,
a displacement witness and an integer deletion code per cube. The grid,
numbering, force and both probe sites are fixed in this module.
-/

@[expose] public section
noncomputable section
namespace BeamCert.Walk
open LocalEdit Replay

abbrev g : Grid := ⟨2,2,2,by decide,by decide⟩
abbrev Design := Fin 8 → Fin 7

def cubeID : g.Cell ≃ Fin 8 :=
  (Equiv.prodCongr (Equiv.refl _) finProdFinEquiv).trans finProdFinEquiv

def loss (k : Fin 7) : Option (Fin 6) := if h : k.val < 6 then some ⟨k,h⟩ else none
def mask (p : Design) (c : g.Cell) := loss (p (cubeID c))

theorem loss_unique : ∀ i j, loss i = loss j → i = j := by decide +kernel

theorem injective : Function.Injective mask := by
  intro p q h
  funext i
  apply loss_unique
  obtain ⟨c,rfl⟩ := cubeID.surjective i
  exact congrFun h c

def tip : g.Dof := g.encode (1,0,0,2)
def mid : g.Dof := g.encode (0,2,0,1)
def loaded (i : Fin 3) := g.encode (1,2,2,i)

theorem indexing : tip.val = 29 ∧ mid.val = 19 ∧ (loaded 0).val = 51 ∧
    (loaded 1).val = 52 ∧ (loaded 2).val = 53 := by decide +kernel

def load (i : g.Dof) : ℤ :=
  if i = loaded 0 then 4 else if i = loaded 1 then 2 else
  if i = loaded 2 then -5 else 0

structure Input where
  design : Design
  x : g.ZField
  d : ℤ
  ledger : Row
  adjoint : Row
  ledger64 : Row
  adjoint64 : Row

def Input.rows (s : Input) := [s.ledger, s.adjoint, s.ledger64, s.adjoint64]

def Input.good (s : Input) : Bool :=
  g.verified (mask s.design) load 20 s.x s.d tip mid s.rows

def Input.established (s : Input) : Prop :=
  g.Certificate (mask s.design) load 20 s.x s.d tip mid s.rows

theorem result {s : Input} (h : s.good) : s.established :=
  g.valid (mask s.design) load 20 s.x s.d tip mid h

abbrev step (p q : Design) : Prop :=
  ∃ j, p j ≠ q j ∧ (p j = 6 ∨ q j = 6) ∧ ∀ i, i ≠ j → p i = q i

def initial : Design := fun _ => 6

/-- The integer key need not be injective. Proving all keys distinct is sufficient. -/
def key (p : Design) := ∑ i : Fin 8, (p i).val * 7^i.val

def follow : Design → List Design → Bool
  | _, [] => true
  | p, q :: qs =>
    decide (step p q) &&
      follow q qs

theorem follows (p : Design) (ps : List Design) (ok : follow p ps) :
    (p :: ps).IsChain step := by
  induction ps generalizing p with
  | nil => exact List.isChain_singleton _
  | cons q qs ih =>
    rw [follow, Bool.and_eq_true] at ok
    exact List.isChain_cons_cons.mpr ⟨of_decide_eq_true ok.1, ih q ok.2⟩

def trace (xs : List Input) := initial :: xs.map Input.design

/-- The proposed decoder is arbitrary. Distinct positions read back from
  the keys prove that no mask has occurred twice, including the anchor. -/
def history (rank : ℕ → ℕ) (xs : List Input) : Bool :=
  decide (xs.length = 1024) && follow initial (xs.map Input.design) &&
    decide ((trace xs).map (rank ∘ key) = List.range 1025)

def Complete (xs : List Input) : Prop :=
  xs.length = 1024 ∧ (trace xs).IsChain step ∧ ((trace xs).map mask).Nodup ∧
    ∀ s ∈ xs, s.established

theorem complete {xs : List Input} {rank : ℕ → ℕ}
    (checked : xs.all Input.good) (ok : history rank xs) :
    Complete xs := by
  rw [history, Bool.and_eq_true, Bool.and_eq_true] at ok
  have u : ((trace xs).map (rank ∘ key)).Nodup := by
    rw [of_decide_eq_true ok.2]
    exact List.nodup_range
  exact ⟨of_decide_eq_true ok.1.1, follows _ _ ok.1.2, u.of_map.map injective,
    fun _ hs => result (List.all_eq_true.mp checked _ hs)⟩

end BeamCert.Walk
