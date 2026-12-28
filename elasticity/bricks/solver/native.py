"""Compile the private C++ certificate bridge on first use."""

import ctypes as ct
import hashlib
import os
import platform
import subprocess
import tempfile
from functools import lru_cache
from pathlib import Path


def build_library(name, sources, extra_flags=()):
    folder = Path(__file__).resolve().parent
    cache = folder / "__pycache__"
    cache.mkdir(exist_ok=True)
    cxx = os.environ.get("CXX", "c++")
    flags = ["-std=c++20", "-O3", "-march=native", "-fPIC", "-shared", *extra_flags]
    digest = hashlib.sha256(repr([cxx, flags, platform.machine()]).encode())
    for source in sources:
        digest.update((folder / source).read_bytes())
    target = cache / f"{name}-{digest.hexdigest()[:20]}.so"
    if not target.exists():
        with tempfile.TemporaryDirectory(dir=cache) as build:
            out = Path(build) / f"{name}.so"
            subprocess.run(
                [cxx, *flags, str(folder / sources[0]), "-o", str(out)], check=True
            )
            os.replace(out, target)
    return ct.CDLL(str(target))


@lru_cache(maxsize=1)
def library():
    lib = build_library(
        "libbrick", ["bridge.cpp", "mesh.hpp", "certificate.hpp"], ["-ffp-contract=off"]
    )
    p, i = ct.c_void_p, ct.c_int
    lib.brick_create.argtypes = (i, i, i, p, p, p, p, p)
    lib.brick_create.restype = p
    lib.brick_free_nodes.argtypes = (p, p)
    lib.brick_free_nodes.restype = None
    lib.brick_destroy.argtypes = (p,)
    lib.brick_destroy.restype = None
    lib.brick_certificate.argtypes = (p, p, i, p, p)
    lib.brick_certificate.restype = i
    return lib
