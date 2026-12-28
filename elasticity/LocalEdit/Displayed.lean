module

public import LocalEdit.Binary64
public import LocalEdit.Observations

/-! Connect the exact endpoint gap argument to a complete sparse solution.
The field verifier derives all four outputs from the supplied equations
and sample maps. It ignores the middle entries of the endpoint records. -/
@[expose] public section
noncomputable section
namespace LocalEdit.Binary64
open Replay Witness Observed

structure Screen where
  work : Gap
  first : Gap
  second : Gap
  stress : Gap

def passes (g : Screen) (r : Row) : Bool :=
  test g.work r.compliance && test g.first r.tip &&
  test g.second r.mid && test g.stress r.moment

def ExactDisplay (g : Screen) (c x y s : ℝ) :=
  Best g.work c ∧ Best g.first x ∧ Best g.second y ∧ Best g.stress s

theorem pass_sound {g : Screen} {r : Row} {c x y s : ℝ} (h : passes g r)
    (hc : Encases r.compliance c) (hx : Encases r.tip x)
    (hy : Encases r.mid y) (hs : Encases r.moment s) :
    ExactDisplay g c x y s := by
  simp only [passes,Bool.and_eq_true] at h
  exact ⟨best h.1.1.1 hc,best h.1.1.2 hx,best h.1.2 hy,best h.2 hs⟩

def Optimal (f : Field) (q : Rows) (inner wider : Row) (g : Screen) : Prop :=
  Confirmed f q inner ∧ Confirmed f q wider ∧
  ExactDisplay g (applyRow (displacement f) (loadWork f) / f.kScale)
    (applyRow (displacement f) q.first / q.denom)
    (applyRow (displacement f) q.second / q.denom)
    (fullPeak f)

theorem optimal {f : Field} {q : Rows} {inner wider : Row} {g : Screen}
    (h : accepted f q inner) (w : outer inner wider) (p : passes g inner) :
    Optimal f q inner wider g := by
  have hv := sound h
  refine ⟨hv,?_,?_⟩
  · obtain ⟨hb,hc,hx,hy,hs⟩ := hv
    simp only [outer,Bool.and_eq_true] at w
    exact ⟨hb,widen w.1.1.1 hc,widen w.1.1.2 hx,widen w.1.2 hy,widen w.2 hs⟩
  · obtain ⟨_,hc,hx,hy,hs⟩ := hv
    exact pass_sound p hc hx hy hs

/-- For archives where sparse fields were checked separately. -/
structure Evidence where
  g : Screen
  r : Row

def Evidence.test (e : Evidence) : Bool := passes e.g e.r && check e.r

def Evidence.proves (e : Evidence) : Prop :=
  Valid e.r ∧ ExactDisplay e.g e.r.compliance.y.value e.r.tip.y.value
    e.r.mid.y.value (peak e.r.moment.y.value)

theorem evidence {items : List Evidence} (h : items.all Evidence.test) :
    ∀ e ∈ items, e.proves := by
  intro e he
  have v := List.all_eq_true.mp h e he
  obtain ⟨a,b⟩ := Bool.and_eq_true_iff.mp v
  obtain ⟨c,x,y,s⟩ := check_sound b
  exact ⟨⟨c,x,y,s⟩,pass_sound a c x y s⟩

end LocalEdit.Binary64
