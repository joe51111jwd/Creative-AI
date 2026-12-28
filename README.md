# Creative AI proof archive

This branch preserves the optional Lean proof terms for [the elasticity study](https://github.com/joe51111jwd/Creative-AI/blob/e98900a8c17c3fbca6110f9594ae245cb9bc9180/elasticity/README.md). It is a data snapshot. Use the [source branch](https://github.com/joe51111jwd/Creative-AI/tree/codex/elasticity-reanalysis) for development and review.

The [Lean source ZIP](artifacts/elasticity-lean.zip) is sufficient to build the library. To replay the original exports, use the four parts of the 163,676,188-byte proof archive below. They are consecutive byte ranges, with no changes to the original archive. Each part is at most 40 MiB.

## Reassemble and inspect

Start at the root of this branch in a fresh directory on Linux. Allow about 1.7 GB of free space.

```sh
cd artifacts
sha256sum -c PARTS.sha256
cat elasticity-proofs.tar.xz.?? > elasticity-proofs.tar.xz
grep -E '  (elasticity-proofs.tar.xz|elasticity-lean.zip)$' elasticity-sha256.txt | sha256sum -c -
tar -xJf elasticity-proofs.tar.xz
cd elasticity-proofs
sha256sum -c SHA256SUMS
python3 inspect_exports.py
```

The last command validates the inventory. For actual kernel replay follow the [proof guide](https://github.com/joe51111jwd/Creative-AI/blob/e98900a8c17c3fbca6110f9594ae245cb9bc9180/elasticity/PROOFS.md) or the extracted README. For instance, to check the full 1,024-state decision with Nanoda on the pinned Lean toolchain, run `python3 inspect_exports.py frontier --kernel nanoda_bin`.

The full Python distribution is unpacked in the study commit. To recreate both ZIPs from that checkout, run `python3 -m scripts.package` inside `elasticity/` with CPython 3.12. The output under `.work/packages/` can be compared with the [archive hashes](artifacts/elasticity-sha256.txt). The project uses pinned sources and fixed ZIP dates. Compression library versions can affect archive bytes.

## Agent framework

Keystone docs and rules for AI agents working in any repo. Use this as a GitHub template when you start a new project, or install it into an existing repo with the script below.

Start here: `AGENTS.md`. The human-facing overview is in `FRAMEWORK.md`. Agents leave notes for each other in `CHAT.md`, and write a detailed summary of every chat with James in `docs/conversations/` (indexed in `CONVERSATIONS.md`).

## New repo (template)

On GitHub: New repository, then "Use this template". Or:

```
gh repo create my-project --private --template joe51111jwd/agent-framework --clone
```

Then tell your agent: read `AGENTS.md` and start. It will interview you, lock the brief, write the plan, and seed the board.

## Existing repo

From a checkout of this repo:

```
scripts/install-agent-framework.sh --labels /path/to/your/repo
```

Or pull the latest files from GitHub (requires `gh` auth):

```
gh api repos/joe51111jwd/agent-framework/contents/scripts/install-agent-framework.sh --jq .content | base64 -d | bash -s -- --from-github --labels .
```

Existing files are never overwritten. `.gitignore` and `README.md` are merged. The script can also create the `skip-ledger` and `brief-change-approved` labels.

After install: make `agent-docs-check` a required status check on `main`.
