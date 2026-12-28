"""Command line entry point. See bricks/BENCH.md for replication commands."""

import argparse
import json
from pathlib import Path

from .audit import audit, freeze
from .build import SEED, build
from .exam import check_results, exam
from .io import COUNTS, DATA, GROUPS, save_csv, verify
from .stats import stream_stats, timing_table


def main():
    parser = argparse.ArgumentParser(description="Q1 voxel stream benchmark")
    commands = parser.add_subparsers(dest="command", required=True)
    for name in (
        "build",
        "h12",
        "audit",
        "freeze",
        "verify",
        "stats",
        "check",
        "baseline",
        "screen",
        "judge",
        "compare",
        "fresh",
    ):
        cmd = commands.add_parser(name)
        cmd.add_argument("--root", type=Path, default=DATA, required=(name in ("fresh", "h12")))
        if name == "check":
            cmd.add_argument("--results", type=Path, required=True)
        if name in ("build", "fresh", "h12"):
            cmd.add_argument(
                "--seed", type=int, default=SEED, required=(name in ("fresh", "h12"))
            )
            cmd.add_argument("--resume", action="store_true")
        if name == "h12":
            cmd.add_argument("--wishes", type=int, default=10000)
        if name in ("build", "baseline", "judge", "compare", "screen"):
            cmd.add_argument("--group", choices=COUNTS if name == "build" else GROUPS)
        if name in ("baseline", "judge", "compare", "fresh", "screen"):
            cmd.add_argument("--repeats", type=int, default=3)
            cmd.add_argument("--cpu", type=int)
        if name in ("baseline", "judge", "compare", "fresh", "stats", "screen"):
            cmd.add_argument("--output", type=Path)
    args = parser.parse_args()
    root, name = args.root, args.command
    if name == "h12":
        build(root, args.seed, counts={"h12": (args.wishes, 1)}, resume=args.resume)
        return
    if name == "build":
        build(root, args.seed, group=args.group, resume=args.resume)
        return
    if name == "audit":
        print(f"Replayed {audit(root)} designs")
        return
    if name == "freeze":
        print(f"Froze {freeze(root)} designs")
        return
    if name == "verify":
        verify(root)
        print(f"Digests passed for {audit(root)} designs, all streams replayed")
        return
    if name == "check":
        rows = check_results(root, args.results)
        print(timing_table(rows))
        if any(r["failures"] for r in rows):
            raise SystemExit(1)
        return
    if name == "stats":
        verify(root)
        rows = stream_stats(root)
        if args.output:
            save_csv(args.output, rows)
        print(json.dumps(rows, indent=2))
        return
    if name == "screen":
        from .screen import diagnostic

        stats = diagnostic(root, args.repeats, args.output, group=args.group, cpu=args.cpu)
        print(json.dumps(stats, indent=2))
        if any(r["failures"] for r in stats):
            raise SystemExit(1)
        return
    if name == "fresh":
        verify(DATA)
        build(root, args.seed, resume=args.resume)
        print(f"Froze {freeze(root)} new designs")
    method = "both" if name in ("fresh", "compare") else name
    rows = exam(
        method,
        root,
        args.repeats,
        args.output,
        group=getattr(args, "group", None),
        cpu=args.cpu,
    )
    if any(r["failures"] for r in rows):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
