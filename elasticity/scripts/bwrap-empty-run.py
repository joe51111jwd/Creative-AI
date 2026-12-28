#!/usr/bin/python3
"""Mount an empty /run first on hosts without /run/user.

Lean 4.37.1 asks bwrap for /run/user after a read-only root but before
mounting an empty /run. Retain every original option and add one mount.
"""
import os
import sys

args = sys.argv[1:]
if args[:3] != ["--ro-bind", "/", "/"]:
    raise SystemExit("unexpected bwrap arguments")
args[3:3] = ["--tmpfs", "/run"]
os.execv("/usr/bin/bwrap", ["bwrap", *args])

