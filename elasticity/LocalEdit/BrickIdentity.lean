module

public import LocalEdit.BrickData
public import LocalEdit.Brick
import Mathlib.Tactic.Ring

/-! A finite integer certificate for a fully integrated 8-node elastic brick. -/
@[expose] public section
open Matrix
namespace LocalEdit.Brick.Data

set_option maxHeartbeats 8000000
set_option maxRecDepth 32768

def entryDecider {m n : ℕ} (M N : Matrix (Fin m) (Fin n) ℤ) :
    Decidable (∀ i j, M i j = N i j) :=
    (@Nat.decidableForallFin m (fun i => ∀ j, M i j = N i j) (fun i =>
      @Nat.decidableForallFin n (fun j => M i j = N i j) (fun _ => inferInstance)))

def checkEntries {m n : ℕ} (M N : Matrix (Fin m) (Fin n) ℤ) : Bool :=
  @decide _ (entryDecider M N)

theorem checked {m n : ℕ} {M N : Matrix (Fin m) (Fin n) ℤ}
    (h : checkEntries M N = true) : M = N := by
  unfold checkEntries at h
  exact Matrix.ext (@of_decide_eq_true _ (entryDecider M N) h)

theorem w_nonnegative : ∀ i, 0 ≤ w i := by decide +kernel

theorem symmetric : Aᵀ = A := by
  apply checked
  decide +kernel

theorem rigid : A * R = 0 := by
  apply checked
  decide +kernel

theorem projection : T = (16:ℤ) • (1 : Matrix (Fin 24) (Fin 24) ℤ) - R * Uᵀ := by
  apply checked
  decide +kernel

def weighted : Matrix (Fin 16) (Fin 24) ℤ := Matrix.of (fun i j => w i * V i j)

theorem weighted_eq : weighted = diagonal w * V := by
  ext i j
  rw [diagonal_mul]
  rfl

theorem sos :
    (399:ℤ) • ((32:ℤ) • A - (3:ℤ) • (Tᵀ * T)) = Vᵀ * (diagonal w * V) := by
  rw [← weighted_eq]
  apply checked
  decide +kernel

end LocalEdit.Brick.Data

