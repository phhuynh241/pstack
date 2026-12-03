---
name: setup-pstack
description: Configure how pstack assigns models and reasoning budgets per role. Defaults to single-model mode (inherit-parent) and supports optional multi-model configuration in ~/.agents/pstack-models.md. Use for /setup-pstack, "configure pstack models", "pstack budget", or changing pstack's model choices.
---

# Setup pstack

Write pstack's model configuration to `~/.agents/pstack-models.md` (or `.agents/pstack-models.md` when the user asks for a project-local override). Every pstack skill reads `.agents/pstack-models.md` first, then `~/.agents/pstack-models.md`, and falls back to `inherit-parent` when absent.

## Steps

### 1. Detect available models

Check whether your active harness exposes a list of selectable model identifiers for subagents (via tool schema, session context, or a harness CLI command). If none can be enumerated automatically, ask the user which model identifiers they want to configure, or keep `inherit-parent` so every subagent uses the active session model. Never write a model identifier that has not been confirmed available in the user's harness. The aliases `inherit-parent` and `auto` are always valid.

### 2. Load current state

If the target settings file already exists, read its `mode`, `budget`, and role lines as the starting choices. Drop any retired role name not listed in step 5 and report each dropped line.

If no settings file exists yet, start from the single-model default in step 5: `mode: single`, `budget: auto`, and `inherit-parent` for every role.

### 3. Choose mode, budget, and role mapping

Use your harness's structured question tool when available, otherwise ask in chat with numbered options.

**(a) Ask for execution mode.** Offer these two options, naming the current mode when a file already exists:

- `single` (default) - run all roles and subagents on one model (`inherit-parent`, or one chosen model identifier). Parallel panels still run independent subagents with separate worktrees or angles.
- `multi` - assign distinct models per role and multi-model lists for review and design panels (`arena runners`, `arena cross-judge pool`, `interrogate reviewers`, `trail reviewer`).

**(b) Ask for reasoning budget.** Offer these four options, naming the current budget when recorded:

- `auto` - use the harness default without overriding reasoning effort
- `large` - highest reasoning effort supported by the harness
- `medium` - balanced reasoning effort
- `small` - lower reasoning effort for cost or speed

**(c) Show the role table and confirm.** Present every role and its assigned value.

- In `single` mode, default every single-seat role to `inherit-parent` (or the user's one chosen model), default panel roles (`arena runners`, `interrogate reviewers`) to two entries (`inherit-parent, inherit-parent`) unless the user chooses a different count, and default `arena cross-judge pool` and `trail reviewer` to `inherit-parent`.
- In `multi` mode, let the user assign confirmed model identifiers (or `inherit-parent` / `auto`) to any role. For panel roles (`arena runners`, `interrogate reviewers`), the list length sets the number of parallel subagents. For `arena cross-judge pool` and `trail reviewer`, order preferred secondary models first so skills pick the first model that differs from the active session model.

Ask the user to accept the table as shown or edit specific roles.

### 4. Validate

Confirm that every non-alias model identifier is available in the user's active harness. `inherit-parent` and `auto` always pass. If a chosen identifier is unavailable, stop and ask again.

### 5. Write the configuration file

Overwrite the target file idempotently with plain key-value lines and no harness-specific frontmatter.

Single-model default shape:

```
# pstack model configuration. One line per role. Delete a line to fall back to inherit-parent.
# `inherit-parent` or `auto`: run on the active session model (omit subagent `model`).
# schema: 1
mode: single
budget: auto
feature, refactoring: inherit-parent
bug-fix: inherit-parent
perf-issue: inherit-parent
hillclimb: inherit-parent
judgment and prose: inherit-parent
swarm workers: inherit-parent
arena runners: inherit-parent, inherit-parent
arena cross-judge pool: inherit-parent
interrogate reviewers: inherit-parent, inherit-parent
trail reviewer: inherit-parent
```

Multi-model example shape (populated only with confirmed identifiers from step 1):

```
# schema: 1
mode: multi
budget: large
feature, refactoring: <primary-model>
bug-fix: <primary-model>
perf-issue: <primary-model>
hillclimb: <primary-model>
judgment and prose: <primary-model>
swarm workers: <fast-model>
arena runners: <primary-model>, <secondary-model>
arena cross-judge pool: <secondary-model>, <primary-model>
interrogate reviewers: <primary-model>, <secondary-model>
trail reviewer: <secondary-model>
```

### 6. Confirm

Tell the user which file was written (`~/.agents/pstack-models.md` or `.agents/pstack-models.md`) and summarize the active mode and budget. Note that re-running `/setup-pstack` updates it cleanly, including switching between `single` and `multi` mode later.

### 7. Offer a verification skill (optional)

Check whether the project has a scripted way to drive the real app for proof (a `verify-*` skill or an existing verification script). If not, offer once: "Want a project-local verification skill so agents can drive the app the way a user does and prove changes work? I can generate one with `/create-verification-skill`." On yes, run `/create-verification-skill`. On no, move on.

### 8. Offer a formal verification skill (optional)

Check whether the project already has a formal verification skill. If not, offer once: "Want a formal verification skill so agents can prove a key property of your code holds across all cases in scope? I can generate one with `/create-formal-verification-skill`." On yes, run `/create-formal-verification-skill`. On no, move on.
