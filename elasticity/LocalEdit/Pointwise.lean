module

public import LocalEdit.Displayed
import Mathlib.Tactic.FieldSimp
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Ring

/-!
Exact non-nodal P1 readings. A point and four vertices use one coordinate
denominator. The weights have a separate denominator. The checker tests
membership by nonnegative affine reproduction and reads three components
of a displacement from the field. Each magnitude, work and stress has its
own bounds and binary64 minimality check.
-/
@[expose] public section
noncomputable section

namespace LocalEdit.Pointwise
open Replay Witness

structure Node where
  addr : Nat
  w : Int
  x : Int
  y : Int
  z : Int

structure Point where
  verts : List Node
  scale : Int
  den : Int
  x : Int
  y : Int
  z : Int

def total (g : Node → Int) (vs : List Node) : Int :=
  (vs.map fun n => n.w*g n).sum

def geometry (p : Point) : Bool :=
  decide (p.verts.length = 4 ∧ 0 < p.scale ∧ 0 < p.den ∧
      total (fun _ => 1) p.verts = p.den ∧
      total Node.x p.verts = p.den*p.x ∧
      total Node.y p.verts = p.den*p.y ∧
      total Node.z p.verts = p.den*p.z) &&
  p.verts.all (fun n => decide (0 ≤ n.w))

def row (vs : List Node) (j : Nat) : Sparse :=
  vs.map fun n => (n.addr + j,n.w)

def reading (u : Nat → ℝ) (p : Point) (j : Nat) :=
  applyRow u (row p.verts j) / (p.den:ℝ)

def affine (a b c d : ℝ) (s x y z : Int) : ℝ :=
  a + b*(x:ℝ)/s + c*(y:ℝ)/s + d*(z:ℝ)/s

theorem affine_sum (a b c d : ℝ) (s : Int) (j : Nat) (u : Nat → ℝ)
    (vs : List Node) (h : ∀ n ∈ vs, u (n.addr + j) = affine a b c d s n.x n.y n.z) :
    applyRow u (row vs j) = a*(total (fun _ => 1) vs:ℝ) +
      b*(total Node.x vs:ℝ)/s + c*(total Node.y vs:ℝ)/s + d*(total Node.z vs:ℝ)/s := by
  induction vs with
  | nil => simp [total,row,applyRow]
  | cons n ns ih =>
    have hn := h n (by simp)
    have ht := ih fun m hm => h m (List.mem_cons_of_mem _ hm)
    rw [show row (n::ns) j = (n.addr+j,n.w) :: row ns j from rfl,applyRow,hn,ht]
    simp only [affine,total,List.map_cons,List.sum_cons,Int.cast_add,Int.cast_mul,Int.cast_one]
    ring

theorem interpolate {p : Point} (ok : geometry p) (u : Nat → ℝ) (j : Nat)
    (a b c d : ℝ)
    (h : ∀ n ∈ p.verts, u (n.addr+j) = affine a b c d p.scale n.x n.y n.z) :
    reading u p j = affine a b c d p.scale p.x p.y p.z := by
  simp only [geometry,Bool.and_eq_true,decide_eq_true_eq] at ok
  obtain ⟨⟨_,_,hp,hw,hx,hy,hz⟩,_⟩ := ok
  have hd : (p.den:ℝ) ≠ 0 := by positivity
  rw [reading,affine_sum a b c d p.scale _ _ _ h,hw,hx,hy,hz,
    Int.cast_mul,Int.cast_mul,Int.cast_mul,div_eq_iff hd,affine]
  ring

theorem convex {p : Point} (ok : geometry p) :
    p.verts.length = 4 ∧ 0 < p.scale ∧ 0 < p.den ∧
    (∀ n ∈ p.verts, 0 ≤ n.w) ∧
    total (fun _ => 1) p.verts = p.den ∧
    total Node.x p.verts = p.den*p.x ∧ total Node.y p.verts = p.den*p.y ∧
    total Node.z p.verts = p.den*p.z := by
  simp only [geometry,Bool.and_eq_true,decide_eq_true_eq,List.all_eq_true] at ok
  exact ⟨ok.1.1,ok.1.2.1,ok.1.2.2.1,ok.2,ok.1.2.2.2⟩

def length (u : Nat → ℝ) (p : Point) : ℝ := Real.sqrt (
  (reading u p 0)^2 + (reading u p 1)^2 + (reading u p 2)^2)

def power (f : Field) (p : Point) : Fraction :=
  let v := fun j => dot f.x (row p.verts j)
  ⟨(v 0^2 + v 1^2 + v 2^2)^2,(f.denom*p.den)^4⟩

theorem power_value (f : Field) (p : Point) :
    peak (power f p).value = length (displacement f) p := by
  let v := fun j => dot f.x (row p.verts j)
  have hx : 0 ≤ ((v 0:ℝ)^2 + (v 1:ℝ)^2 + (v 2:ℝ)^2) /
               ((f.denom:ℝ)*p.den)^2 := by positivity
  have he : (power f p).value =
      (((v 0:ℝ)^2 + (v 1:ℝ)^2 + (v 2:ℝ)^2) / ((f.denom:ℝ)*p.den)^2)^2 := by
    simp only [power, Fraction.value, Int.cast_mul, Int.cast_add, Int.cast_pow, v]
    rw [div_pow,← pow_mul]
  rw [he,peak,Real.sqrt_sq hx]
  simp only [length,reading,dot_sound,div_div,div_pow,v]
  rw [add_div,add_div]

/-- Lower and upper squared component bounds. They include a zero crossing. -/
def low (l h : ℝ) : ℝ := if l ≤ 0 ∧ 0 ≤ h then 0 else min (l^2) (h^2)
def high (l h : ℝ) := max (l^2) (h^2)

theorem squares {l x h : ℝ} (hx : l ≤ x) (xh : x ≤ h) :
    low l h ≤ x^2 ∧ x^2 ≤ high l h := by
  unfold low high
  rcases le_total 0 x with h0|h0
  · have pos := pow_le_pow_left₀ h0 xh 2
    refine ⟨?_, pos.trans (le_max_right _ _)⟩
    split
    · exact sq_nonneg _
    · rename_i hn
      have hl : 0 ≤ l := (not_le.mp fun hl => hn ⟨hl,h0.trans xh⟩).le
      exact (min_le_left _ _).trans (pow_le_pow_left₀ hl hx 2)
  · have neg : x^2 ≤ l^2 := by
      simpa using pow_le_pow_left₀ (neg_nonneg.mpr h0) (neg_le_neg hx) 2
    refine ⟨?_, neg.trans (le_max_left _ _)⟩
    split
    · exact sq_nonneg _
    · rename_i hn
      have hh : h ≤ 0 := (not_le.mp fun hh => hn ⟨hx.trans h0,hh⟩).le
      have hm : h^2 ≤ x^2 := by
        simpa using pow_le_pow_left₀ (neg_nonneg.mpr hh) (neg_le_neg xh) 2
      exact (min_le_right _ _).trans hm

theorem norm_bounds {ι : Type*} [Fintype ι] (l u h : ι → ℝ)
    (h₁ : ∀ i, l i ≤ u i) (h₂ : ∀ i, u i ≤ h i) :
    Real.sqrt (∑ i, low (l i) (h i)) ≤ Real.sqrt (∑ i, (u i)^2) ∧
    Real.sqrt (∑ i, (u i)^2) ≤ Real.sqrt (∑ i, high (l i) (h i)) :=
  ⟨Real.sqrt_le_sqrt (Finset.sum_le_sum fun i _ => (squares (h₁ i) (h₂ i)).1),
   Real.sqrt_le_sqrt (Finset.sum_le_sum fun i _ => (squares (h₁ i) (h₂ i)).2)⟩

structure Bound where
  t : Test
  gap : Binary64.Gap

def Holds (b : Bound) (x : ℝ) := Encases b.t x ∧ Binary64.Best b.gap x

def axis (f : Field) (p : Point) (j : Nat) (b : Bound) :=
  linear { b.t with y := Observed.evaluate f (row p.verts j) p.den } &&
  Binary64.test b.gap b.t

theorem axis_sound {f : Field} {p : Point} {j : Nat} {b : Bound} (ok : axis f p j b) :
    Holds b (reading (displacement f) p j) := by
  rcases Bool.and_eq_true_iff.mp ok with ⟨ht,hg⟩
  have h := linear_correct ht
  simp only [Observed.functional] at h
  exact ⟨h, Binary64.best hg h⟩

def size (f : Field) (p : Point) (b : Bound) :=
  peakTest { b.t with y := power f p } && Binary64.test b.gap b.t

theorem size_sound {f : Field} {p : Point} {b : Bound} (ok : size f p b) :
    Holds b (length (displacement f) p) := by
  rcases Bool.and_eq_true_iff.mp ok with ⟨ht,hg⟩
  have h := peak_correct ht
  simp only [power_value] at h
  exact ⟨h, Binary64.best hg h⟩

structure Probe where
  p : Point
  a : Bound
  b : Bound
  c : Bound
  mag : Bound

def probe (f : Field) (r : Probe) : Bool :=
  geometry r.p && axis f r.p 0 r.a && axis f r.p 1 r.b && axis f r.p 2 r.c &&
  size f r.p r.mag

def Located (f : Field) (r : Probe) :=
  geometry r.p = true ∧
  Holds r.a (reading (displacement f) r.p 0) ∧
  Holds r.b (reading (displacement f) r.p 1) ∧
  Holds r.c (reading (displacement f) r.p 2) ∧
  Holds r.mag (length (displacement f) r.p)

theorem located {f : Field} {r : Probe} (h : probe f r) : Located f r := by
  simp only [probe,Bool.and_eq_true] at h
  exact ⟨h.1.1.1.1,axis_sound h.1.1.1.2,axis_sound h.1.1.2,axis_sound h.1.2,
    size_sound h.2⟩

structure Output where
  work : Bound
  p : Probe
  r : Probe
  stress : Bound

def blank : Test := ⟨⟨0,1⟩,⟨0,1⟩,⟨0,1⟩⟩

def baseline (f : Field) (b : Output) := Observed.accepted f ⟨[],[],1⟩
  ⟨b.work.t,blank,blank,b.stress.t⟩ && Binary64.test b.work.gap b.work.t &&
  Binary64.test b.stress.gap b.stress.t

def Result (f : Field) (b : Output) :=
  balanced f ∧ Holds b.work (applyRow (displacement f) (loadWork f) / f.kScale) ∧
  Located f b.p ∧ Located f b.r ∧ Holds b.stress (fullPeak f)

theorem certified {f : Field} {b : Output}
    (h : baseline f b) (hp : probe f b.p) (hr : probe f b.r) : Result f b := by
  simp only [baseline,Bool.and_eq_true] at h
  obtain ⟨he,hc,_,_,hs⟩ := Observed.sound h.1.1
  exact ⟨he, ⟨hc,Binary64.best h.1.2 hc⟩,located hp,located hr,⟨hs,Binary64.best h.2 hs⟩⟩

end LocalEdit.Pointwise
