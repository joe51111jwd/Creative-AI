# Creative AI

## Certified reanalysis after a local edit

[Read the study](elasticity/README.md) · [Illustrated brief](elasticity/output/pdf/elasticity-bounds.pdf) · [Lean proofs](elasticity/LEAN.md) · [Tests and timings](elasticity/results/README.md)

The [elasticity project](elasticity/) bounds compliance, point displacements and a smooth stress measure after changing a 3D finite-element model. It includes Python solvers, exact references, formal proofs and the limits of the guarantees. The main results concern the discrete model. [Continuous bounds](elasticity/continuum.md) require additional assumptions.

To check the two archived walks with Python 3.12 and its standard library, run these commands from the repository root.

```sh
cd elasticity
python3 -m scripts.verify_walks
```

The check compares 16,384 intervals against the recorded answers for 4,096 edits. See [reproduction instructions](elasticity/REPRODUCE.md) for fresh solves, the full test suite and Lean builds. To explore the [359-design decision](elasticity/results/tiny.md), open [the tip-limit example](examples/beam-tip-limit.html) in a browser from a local checkout.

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
