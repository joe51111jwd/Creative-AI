module

public import LocalEdit.BeamSupport
public import LocalEdit.VirtualWork

@[expose] public section
noncomputable section
namespace LocalEdit.Beam
open LocalEdit.Trial

theorem all_supported (d : Choice) :
    ∃! x : Space 180, Trial.Equilibrium (model d) load (embed x) :=
  equilibrium_existsUnique (rigid d) (full_scope d) (by decide +kernel)

def solution (d : Choice) : Space 180 := (all_supported d).exists.choose

def objective (d : Choice) : ℝ := C (embed (solution d))

theorem solves (d : Choice) : Trial.Equilibrium (model d) load (embed (solution d)) :=
  (all_supported d).exists.choose_spec

end LocalEdit.Beam
