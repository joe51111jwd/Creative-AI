"""Guard the certificate's IEEE 754 gradual-underflow assumption."""

import sys

from .certificate import Certificate as _CoreCertificate
from .certificate import _endpoints


def require_gradual_underflow():
    # Force one exact subnormal output and two subnormal inputs. FTZ breaks
    # the first operation, DAZ the second. Never change the caller's mode.
    smallest_normal = sys.float_info.min
    half = smallest_normal * 0.5
    if half + half != smallest_normal:
        raise ArithmeticError("compliance endpoints require gradual underflow")


class Certificate(_CoreCertificate):
    """The fixed integer checker with a guard on the floating environment."""

    def __init__(self, cubes, held, force):
        require_gradual_underflow()
        super().__init__(cubes, held, force)
        require_gradual_underflow()

    def bounds(self, v, upper=True):
        """Enclose compliance or refuse a non-IEEE floating-point mode."""
        require_gradual_underflow()
        sums = self._sums(v, upper)
        require_gradual_underflow()
        result = _endpoints(sums, upper)
        require_gradual_underflow()
        return result
