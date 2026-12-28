module

public import LocalEdit.ShortData

@[expose] public section
namespace LocalEdit.Beam.Cert
set_option maxRecDepth 65536
set_option maxHeartbeats 64000000

theorem profile0 : data0.valid x0 = true := by decide +kernel
theorem profile1 : data1.valid x1 = true := by decide +kernel
theorem all_covered : cover data0 data1 = true := by decide +kernel

end LocalEdit.Beam.Cert
