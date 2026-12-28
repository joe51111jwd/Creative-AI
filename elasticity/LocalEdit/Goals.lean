module

public import Mathlib.Algebra.Order.Star.Real
public import Mathlib.LinearAlgebra.Matrix.PosDef
public import Mathlib.LinearAlgebra.Matrix.SchurComplement
public import Mathlib.LinearAlgebra.Matrix.Notation
public import Mathlib.Analysis.SpecialFunctions.Pow.Real

/-!
Reviewable mathematical targets. This module depends only on Mathlib. All
quantifiers, loads, response matrices, inequalities and observation formulas
used by the comparator are here, independently of the solution definitions.
All unknowns are finite vectors of real numbers after essential constraints.
-/
@[expose] public section
noncomputable section
open Matrix
namespace EditGoals

def Condensation : Prop :=
  ∀ {E T : Type} [Fintype E] [Fintype T] [DecidableEq E] [DecidableEq T]
    (A : Matrix E E ℝ) (B : Matrix E T ℝ) (D : Matrix T T ℝ)
    (f : E → ℝ) (g : T → ℝ),
    A.PosDef → (fromBlocks A B Bᵀ D).PosSemidef →
    let S := D - Bᵀ * A⁻¹ * B
    let b := g - Bᵀ *ᵥ (A⁻¹ *ᵥ f)
    ((fromBlocks A B Bᵀ D).PosDef ↔ IsUnit S) ∧
    (∀ (y : E → ℝ) (x : T → ℝ),
      (A *ᵥ y + B *ᵥ x = f ∧ Bᵀ *ᵥ y + D *ᵥ x = g) ↔
      (y = A⁻¹ *ᵥ f - (A⁻¹ * B) *ᵥ x ∧ S *ᵥ x = b)) ∧
    (∀ (y : E → ℝ) (x : T → ℝ),
      A *ᵥ y + B *ᵥ x = f → Bᵀ *ᵥ y + D *ᵥ x = g →
      f ⬝ᵥ y + g ⬝ᵥ x = f ⬝ᵥ (A⁻¹ *ᵥ f) + b ⬝ᵥ x ∧
      ∀ (p : E → ℝ) (q : T → ℝ),
        p ⬝ᵥ y + q ⬝ᵥ x = p ⬝ᵥ (A⁻¹ *ᵥ f) + (q - (A⁻¹ * B)ᵀ *ᵥ p) ⬝ᵥ x)

def Update : Prop :=
  ∀ {N S : Type} [Fintype N] [Fintype S] [DecidableEq N] [DecidableEq S]
    (A : Matrix N N ℝ) (P : Matrix N S ℝ) (D : Matrix S S ℝ)
    (u f : N → ℝ) (d : S → ℝ),
    let K := A + P * D * Pᵀ
    let L := A⁻¹ * P
    let H := Pᵀ * L
    let M := 1 + D * H
    A.PosDef → K.PosSemidef → A *ᵥ u = f →
    (K.PosDef ↔ IsUnit M) ∧
    (∀ (w : S → ℝ) (x : N → ℝ), IsUnit M →
      M *ᵥ w = d - D *ᵥ (Pᵀ *ᵥ u) →
      ((K *ᵥ x = f + P *ᵥ d) ↔ x = u + L *ᵥ w) ∧
      (f + P *ᵥ d) ⬝ᵥ (u + L *ᵥ w) =
        f ⬝ᵥ u + (Pᵀ *ᵥ u) ⬝ᵥ w + d ⬝ᵥ (Pᵀ *ᵥ u + H *ᵥ w))

def quadratic {N : Type} [Fintype N] (K : Matrix N N ℝ) (x y : N → ℝ) := x ⬝ᵥ K *ᵥ y

def Patch : Prop :=
  ∀ {N P I : Type} [Fintype N] [Fintype P] [Fintype I]
    (K : Matrix N N ℝ) (L : I → Matrix P P ℝ) (R : I → Matrix P N ℝ)
    (u v f w t g : N → ℝ) (z b : I → P → ℝ),
    K.PosDef → K *ᵥ u = f → K *ᵥ w = g →
    (∀ i, (L i).PosSemidef) →
    (∀ y, ∑ i, quadratic (L i) (R i *ᵥ y) (R i *ᵥ y) ≤ quadratic K y y) →
    f - K *ᵥ v = ∑ i, (R i)ᵀ *ᵥ L i *ᵥ z i →
    g - K *ᵥ t = ∑ i, (R i)ᵀ *ᵥ L i *ᵥ b i →
    let H := fun x y : I → P → ℝ => ∑ i, quadratic (L i) (x i) (y i)
    let low := 2*(f ⬝ᵥ v) - quadratic K v v
    let center := g ⬝ᵥ v + t ⬝ᵥ (f - K *ᵥ v) + H z b / 2
    (low ≤ f ⬝ᵥ u ∧ f ⬝ᵥ u ≤ low + H z z) ∧
      |g ⬝ᵥ u - center| ≤ Real.sqrt (H z z * H b b) / 2

def vmSq (x : Fin 6 → ℝ) : ℝ :=
  ((x 0-x 1)^2+(x 1-x 2)^2+(x 2-x 0)^2)/2 + 3*(x 3^2+x 4^2+x 5^2)

def VM : Matrix (Fin 6) (Fin 6) ℝ :=
  (1/2 : ℝ) • !![2,-1,-1,0,0,0; -1,2,-1,0,0,0; -1,-1,2,0,0,0;
                 0,0,0,6,0,0; 0,0,0,0,6,0; 0,0,0,0,0,6]

def Packed : Prop :=
  ∀ {E J : Type} [Fintype E] [Fintype J] [LinearOrder J]
    (M : E → Matrix (Fin 6) J ℝ) (z : J → ℝ),
    let H := fun i => (M i)ᵀ * VM * M i
    let Q : Matrix E {p : J × J // p.1 ≤ p.2} ℝ := Matrix.of fun i p =>
      H i p.val.1 p.val.2 + if p.val.1 = p.val.2 then 0 else H i p.val.2 p.val.1
    let m := fun p : {p : J × J // p.1 ≤ p.2} => z p.val.1 * z p.val.2
    m ⬝ᵥ (Qᵀ * Q) *ᵥ m = ∑ i, vmSq (M i *ᵥ z)^2

def StressTail : Prop :=
  ∀ {E : Type} [Fintype E] (s t : E → Fin 6 → ℝ),
    let a := fun i => vmSq (s i)
    let d := fun i => vmSq (t i)
    let b := fun i => vmSq (s i + t i) - a i - d i
    let c := ∑ i, ((a i)^2 + 2 * a i * (b i + d i))
    let B := Real.sqrt (∑ i, (b i)^2)
    let D := ∑ i, d i
    let M := ∑ i, vmSq (s i+t i)^2
    c + (max 0 (B-D))^2 ≤ M ∧ M ≤ c + (B+D)^2

def StressEnergy : Prop :=
  ∀ {E : Type} [Fintype E] (s t : E → Fin 6 → ℝ) (energy : E → ℝ) (c eta2 : ℝ),
    0 ≤ c → (∀ i, vmSq (s i - t i) ≤ c * energy i) → (∑ i, energy i ≤ eta2) →
    let exact := Real.sqrt (Real.sqrt (∑ i, vmSq (s i)^2))
    let trial := Real.sqrt (Real.sqrt (∑ i, vmSq (t i)^2))
    trial - Real.sqrt (c*eta2) ≤ exact ∧ exact ≤ trial + Real.sqrt (c*eta2)

def Screening : Prop :=
  ∀ (candidate incumbent lower upper stress sLow limit bestStress sHigh : ℝ),
    lower ≤ candidate → incumbent ≤ upper → sLow ≤ stress →
    bestStress ≤ sHigh → sHigh ≤ limit →
    upper ≤ lower ∨ limit < sLow →
    bestStress ≤ limit ∧ ¬ (stress ≤ limit ∧ candidate < incumbent)

def Impossibility : Prop :=
  ∀ U V : ℝ → ℝ → ℝ, ∃ k x y : ℝ,
    0 < k ∧ (1+k*(1-1)=1 ∧ 1-k*(1-1)=1) ∧
    (k*(x-y)=1 ∧ y-k*(x-y)=1) ∧ U 1 1 < x ∧ V 1 1 < x+y

/-- The unit cube is ordered lexicographically, component last. -/
def bit (u a : ℕ) : ℕ := (u / 2^(2-a)) % 2
def sign (u a : ℕ) : ℤ := 2*(bit u a:ℤ)-1
def factor (u v a b k : ℕ) : ℤ :=
  if k = a ∨ k = b then 1 else if bit u k = bit v k then 2 else 1
def grad (u v a b : ℕ) : ℤ :=
  (if a = b then 2 else 3)*sign u a*sign v b*
    factor u v a b 0*factor u v a b 1*factor u v a b 2
def entry (u v a b : ℕ) : ℤ :=
  3*grad u v a b + 2*grad u v b a +
    if a = b then 2*(grad u v 0 0+grad u v 1 1+grad u v 2 2) else 0
def cube : Matrix (Fin 24) (Fin 24) ℝ :=
  (5/1872:ℝ) • Matrix.of fun i j =>
    (entry (i.val/3) (j.val/3) (i.val%3) (j.val%3) : ℝ)
def mode (u a j : ℕ) : ℤ :=
  if j < 3 then (if a = j then 1 else 0)
  else if a = (j+1)%3 then -sign u ((j+2)%3)
  else if a = (j+2)%3 then sign u ((j+1)%3) else 0
def motions : Matrix (Fin 24) (Fin 6) ℝ :=
  Matrix.of fun i j => (mode (i.val/3) (i.val%3) j.val : ℝ)

def Brick : Prop :=
  cube.PosSemidef ∧
  (∀ y, cube *ᵥ y = 0 ↔ ∃ c, y = motions *ᵥ c) ∧
  (∀ q : Fin 24 → ℝ, motionsᵀ *ᵥ q = 0 → ∀ y,
    2*(q ⬝ᵥ y) - y ⬝ᵥ cube *ᵥ y ≤ (78:ℝ)/5 * (q ⬝ᵥ q))

end EditGoals

