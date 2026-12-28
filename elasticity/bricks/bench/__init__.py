"""Streams for the independent voxel benchmark.

Calling iter_cases opens the inputs only. Evaluation code calls truth
separately, after collecting the solver's predictions.
"""

from .io import DATA, Case, iter_cases, truth, verify

__all__ = ["DATA", "Case", "iter_cases", "truth", "verify"]
