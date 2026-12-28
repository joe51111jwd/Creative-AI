module

public import LocalEdit.P1
import Mathlib.Tactic.FinCases

/-!
Arbitrary clamped rectangular grids of Kuhn tetrahedra with at most one
missing tetrahedron per cube. Covering every vertex follows by induction on
the beam length, even if cells are removed in every cube. Extra vertices
can be appended through any sequence of three-vertex attachments.
-/
@[expose] public section
namespace LocalEdit.P1

def triangulation : Fin 6 → Fin 4 → Fin 8 :=
  ![![0,4,6,7], ![0,4,5,7], ![0,2,6,7], ![0,2,3,7], ![0,1,5,7], ![0,1,3,7]]

/-- Closure of a vertex coloring under all surviving faces. A skip of 6
means that all six tetrahedra are present. -/
def Step (p : Fin 8 → Prop) (lost : Fin 7) :=
  ∀ i : Fin 6, i.val ≠ lost.val →
    ∀ k, (∀ j, j ≠ k → p (triangulation i j)) → p (triangulation i k)

set_option maxRecDepth 16384 in
set_option maxHeartbeats 8000000 in
theorem table : ∀ a b c d : Bool, ∀ lost : Fin 7,
    let p := ![true,true,true,true,a,b,c,d]
    (∀ i : Fin 6, i.val ≠ lost.val →
      ∀ k, (∀ j, j ≠ k → p (triangulation i j) = true) → p (triangulation i k) = true) →
    (∀ i, p i = true) := by
  decide +kernel

theorem cube_closed {p : Fin 8 → Prop} {lost : Fin 7}
    (ha : p 0) (hb : p 1) (hc : p 2) (hd : p 3) (hs : Step p lost) : ∀ i, p i := by
  classical
  let f (i : Fin 8) := decide (p i)
  have he : ![true,true,true,true,f 4,f 5,f 6,f 7] = f := by
    funext i
    fin_cases i <;> simp [f,ha,hb,hc,hd]
  have test := table (f 4) (f 5) (f 6) (f 7) lost
  dsimp only at test
  rw [he] at test
  simp only [f,decide_eq_true_eq] at test
  exact test hs

variable {I V : Type*} {fixed : V → Prop} {cell : I → Fin 4 → V}

def nodes (v : ℕ → ℕ → ℕ → V) (x y z : ℕ) : Fin 8 → V :=
  ![v x y z,v x y (z+1),v x (y+1) z,v x (y+1) (z+1),
    v (x+1) y z,v (x+1) y (z+1),v (x+1) (y+1) z,v (x+1) (y+1) (z+1)]

def Covered (cell : I → Fin 4 → V) (v : ℕ → ℕ → ℕ → V) (nx ny nz : ℕ) :=
  ∀ x, x < nx → ∀ y, y < ny → ∀ z, z < nz →
    ∃ lost : Fin 7, ∀ i : Fin 6, i.val ≠ lost.val →
      ∃ e : I, ∀ j : Fin 4, cell e j = nodes v x y z (triangulation i j)

theorem parent {n i : ℕ} (hn : 0 < n) (hi : i ≤ n) :
    ∃ j, j < n ∧ (i = j ∨ i = j+1) := by
  cases i with
  | zero => exact ⟨0,hn,Or.inl rfl⟩
  | succ i => exact ⟨i,hi,Or.inr rfl⟩

/-- No assumption that the uncut portion contains a fully intact layer. -/
theorem beam {v : ℕ → ℕ → ℕ → V} {nx ny nz : ℕ}
    (hy : 0 < ny) (hz : 0 < nz)
    (base : ∀ y, y ≤ ny → ∀ z, z ≤ nz → fixed (v 0 y z))
    (cover : Covered cell v nx ny nz) :
    ∀ x, x ≤ nx → ∀ y, y ≤ ny → ∀ z, z ≤ nz → Held fixed cell (v x y z) := by
  intro x
  induction x with
  | zero => exact fun _ y hj z hk => Held.root _ (base y hj z hk)
  | succ x ih =>
    intro hx y hj z hk
    obtain ⟨j,hj',hj''⟩ := parent hy hj
    obtain ⟨k,hk',hk''⟩ := parent hz hk
    obtain ⟨lost,hc⟩ := cover x hx j hj' k hk'
    let p (t : Fin 8) := Held fixed cell (nodes v x j k t)
    have hs : Step p lost := by
      intro i hi b hl
      obtain ⟨e,he⟩ := hc i hi
      unfold p
      rw [← he]
      apply Held.step
      intro a ha
      rw [he]
      exact hl a ha
    have prev := ih (Nat.le_of_succ_le hx)
    have h : ∀ t, p t := cube_closed
      (prev j hj'.le k hk'.le) (prev j hj'.le (k+1) hk')
      (prev (j+1) hj' k hk'.le) (prev (j+1) hj' (k+1) hk') hs
    rcases hj'' with rfl|rfl <;> rcases hk'' with rfl|rfl
    · exact h 4
    · exact h 5
    · exact h 6
    · exact h 7

theorem attached {a b c d : V} (ha : Held fixed cell a) (hb : Held fixed cell b)
    (hc : Held fixed cell c) (he : ∃ i, cell i = ![a,b,c,d]) :
    Held fixed cell d := by
  obtain ⟨i,hi⟩ := he
  have h : Held fixed cell (cell i 3) := by
    apply Held.step
    intro j hj
    rw [hi]
    fin_cases j
    · exact ha
    · exact hb
    · exact hc
    · exact (hj rfl).elim
  rw [hi] at h
  exact h

theorem fin_tip {a b c d apex tip : V}
    (ha : Held fixed cell a) (hb : Held fixed cell b)
    (hc : Held fixed cell c) (hd : Held fixed cell d)
    (pyramid : ∃ i, cell i = ![a,b,c,apex]) (fin : ∃ i, cell i = ![a,d,apex,tip]) :
    Held fixed cell tip :=
  attached ha hd (attached ha hb hc pyramid) fin


open Matrix Elasticity
noncomputable section

/-- Composition permits an arbitrary number of local additions. -/
theorem bind {seeds : V → Prop} (h0 : ∀ y, seeds y → Held fixed cell y)
    {v : V} (h : Held seeds cell v) : Held fixed cell v := by
  induction h with
  | root y hy => exact h0 y hy
  | step i k _ ih => exact Held.step i k ih

def Grid (v : ℕ → ℕ → ℕ → V) (nx ny nz : ℕ) (p : V) : Prop :=
  ∃ x, x ≤ nx ∧ ∃ y, y ≤ ny ∧ ∃ z, z ≤ nz ∧ p = v x y z

theorem extend_beam {v : ℕ → ℕ → ℕ → V} {nx ny nz : ℕ}
    (hy : 0 < ny) (hz : 0 < nz)
    (base : ∀ y, y ≤ ny → ∀ z, z ≤ nz → fixed (v 0 y z))
    (cover : Covered cell v nx ny nz)
    (extra : ∀ p, Held (Grid v nx ny nz) cell p) : ∀ p, Held fixed cell p := by
  intro p
  refine bind ?_ (extra p)
  rintro w ⟨x,hx,y,hy',z,hz',rfl⟩
  exact beam hy hz base cover x hx y hy' z hz'

/-- G and c give the four affine nodal shape functions per tetrahedron.
Only the usual four interpolation identities for each function are needed. -/
def Nodal (cell : I → Fin 4 → V) (p : V → Vec) (G : I → Fin 4 → Vec)
    (c : I → Fin 4 → ℝ) :=
  ∀ i j k, G i j ⬝ᵥ p (cell i k) + c i j = if j=k then 1 else 0

theorem gradients {p : V → Vec} {G : I → Fin 4 → Vec} {c : I → Fin 4 → ℝ}
    (h : Nodal cell p G c) (i : I) (k : Fin 4) : G i k ≠ 0 := by
  obtain ⟨j,hj⟩ := exists_ne k
  have h1 := h i k k
  have h0 := h i k j
  rw [ite_eq_left rfl] at h1
  rw [ite_eq_right hj.symm] at h0
  apply gradient_nonzero (x := p (cell i k)) (y := p (cell i j))
  rw [dotProduct_sub]
  linarith only [h1,h0]

def block (g : Vec) : Matrix (Fin 6) (Fin 3) ℝ :=
  !![g 0,0,0; 0,g 1,0; 0,0,g 2; g 1,g 0,0; 0,g 2,g 1; g 2,0,g 0]

theorem block_read (g u : Vec) : block g *ᵥ u = single u g := by
  ext i
  fin_cases i <;> simp [block,mulVec,dotProduct,Fin.sum_univ_succ,single] <;> ring

variable {N : Type*}

/-- U maps the free coordinates to the three components at each vertex. -/
def strain (cell : I → Fin 4 → V) (G : I → Fin 4 → Vec) (U : V → Matrix (Fin 3) N ℝ)
    (i : I) := ∑ j, block (G i j) * U (cell i j)

theorem strain_read [Fintype N] (cell : I → Fin 4 → V) (G : I → Fin 4 → Vec)
    (U : V → Matrix (Fin 3) N ℝ) (x : N → ℝ) (i : I) :
    strain cell G U i *ᵥ x =
      ∑ j, single (U (cell i j) *ᵥ x) (G i j) := by
  rw [strain,sum_mulVec]
  exact Finset.sum_congr rfl fun j _ => by rw [← mulVec_mulVec,block_read]

/-- Arbitrary positive active material, arbitrary locations admitting the
affine shape functions, any subset of one loss per cube, any attached
extras supplied by the propagation certificate and every load. -/
theorem perforated [Fintype I] [Fintype N]
    {v : ℕ → ℕ → ℕ → V} {nx ny nz : ℕ}
    (hy : 0 < ny) (hz : 0 < nz)
    (base : ∀ y, y ≤ ny → ∀ z, z ≤ nz → fixed (v 0 y z))
    (cover : Covered cell v nx ny nz)
    (extra : ∀ p, Held (Grid v nx ny nz) cell p)
    {p : V → Vec} {G : I → Fin 4 → Vec} {c : I → Fin 4 → ℝ} (shape : Nodal cell p G c)
    {l m vol : I → ℝ} (hm : ∀ i, 0 < m i) (hb : ∀ i, 0 < 3*l i+2*m i)
    (hv : ∀ i, 0 < vol i) (U : V → Matrix (Fin 3) N ℝ)
    (clamp : ∀ p, fixed p → U p = 0)
    (active : ∀ x, (∀ p, U p *ᵥ x = 0) → x = 0) :
    let K := stiffness l m vol (strain cell G U)
    K.PosDef ∧ ∀ f, ∃! x, K *ᵥ x = f := by
  have hh := extend_beam hy hz base cover extra
  have hd := support (cell := cell) (fixed := fixed) hm hb hv
    (fun x p => U p *ᵥ x) G (gradients shape) (strain_read cell G U)
    (fun x p hp => by rw [clamp p hp,zero_mulVec])
    (fun x hx => active x fun p => hx p (hh p))
  refine ⟨hd,?_⟩
  intro f
  classical
  obtain ⟨x,hx⟩ := (mulVec_surjective_iff_isUnit.mpr hd.isUnit) f
  exact ⟨x,hx,fun _ hy' => hd.mulVec_injective (hy'.trans hx.symm)⟩

end

end LocalEdit.P1
