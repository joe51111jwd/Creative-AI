"""Serialize changes to python-flint's process-wide Arb precision."""

from contextlib import contextmanager
from operator import index
from threading import RLock

from flint import ctx

_lock = RLock()


@contextmanager
def workprec(bits):
    """Allow nested calls and always restore the enclosing precision.

    This guards calls made through editbounds. Independent programs that
    set flint.ctx directly must use their own synchronization or processes.
    """
    bits = index(bits)
    if bits < 2:
        raise ValueError("Arb precision must be at least two bits")
    with _lock, ctx.workprec(bits):
        yield
