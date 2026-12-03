---
name: arena
description: "Spawn N parallel candidates at the same task, pick a base, graft the strongest parts of the losers into it. Use for /arena, 'arena this', 'throw it in the arena', or when one attempt at a non-trivial artifact would lock in the wrong shape."
disable-model-invocation: true
---

# Arena

Open a todolist with one entry per phase (Frame, Fan out, Cross-judge, Pick, Graft, Verify) before launching anything.

## Phase A: Frame

Every candidate gets the same prompt, so the prompt is the contract.

1. State the artifact each candidate is producing.
2. Derive the rubric, 3-6 concrete gradeable criteria for what success looks like on *this* task. It is the picker's tool in Phase D. Candidates only see the task.
3. Pick the runners from the `arena runners` line in `.agents/pstack-models.md` or `~/.agents/pstack-models.md`. When no config or line exists, default to two parallel candidates on `inherit-parent` (omit the subagent `model` parameter so each candidate runs on the active session model). When multiple candidates share one model, assign each a distinct framing or design axis so candidates explore genuinely different shapes instead of duplicating each other. In multi-model mode, if the subagent tool rejects a configured model slug, omit `model` for that seat, keep at least two runners, and say so. Apply the configured reasoning budget per the Subagents and model configuration section of the **poteto-mode** skill.
4. Give each candidate its own output location (a git worktree where possible, otherwise `/tmp/arena-<slug>/candidate-<n>/`), per the **separate-before-serializing-shared-state** principle skill.

## Phase B: Fan out

Spawn all N subagents in parallel (in the background when supported), each with the task, the path to the shared grounding, its own output path, and instructions to produce the artifact and a short rationale naming the alternatives it considered and what it rejected.

If a candidate produces no output, proceed with N-1 and note the dropout.

## Phase C: Cross-judge

After all Phase B candidates complete, spawn one fresh, read-only blind judge using the `arena cross-judge pool` line in `.agents/pstack-models.md` or `~/.agents/pstack-models.md`.

- When `mode: multi` is configured and the pool includes a confirmed model identifier that differs from the active session model, pick the first such entry.
- When running in single-model mode, or when no distinct secondary model is configured or accepted, run the judge as a fresh independent subagent on `inherit-parent` (omit `model`), blind to which candidate is which, and note in the synthesis that cross-model judging was not configured.

While you read in Phase D, the judge scores each candidate, by path label only, on each rubric criterion and recommends a base.

## Phase D: Pick a base

Read every candidate end to end before picking. Score each against the rubric criterion by criterion, not on holistic feel, and compare with the judge's verdict from Phase C. Agreement on the base confirms the pick. Disagreement means one of you is biased or the rubric was ambiguous. Read both rationales before deciding.

Pick the base a future maintainer can extend most easily without breaking invariants. When two feel tied, prefer the cleaner boundary or smaller API, per the Laziness Protocol.

## Phase E: Graft

Walk each losing candidate once more for what is worth porting into the base, usually one or two things per candidate, not most of it. Fold each graft in by hand, per the **redesign-from-first-principles** principle skill, so the result stays coherent under one mental model. Don't paste mechanically.

If the candidates converge on one shape, that is strong agreement. Note it and ship the consensus shape. No graft is needed. If they wildly diverge, Phase A was under-specified. Reframe and re-run rather than averaging the divergence.

## Phase F: Verify

Verify the synthesized artifact like any other output, per the **prove-it-works** principle skill. If verification finds a problem the arena missed, either Phase A was wrong (re-frame and re-run) or a candidate caught it and you missed the graft (go back to Phase E). Don't paper over it.

## Outputs

One synthesized artifact, with a short synthesis note alongside naming the base and why, the judge's verdict (and whether cross-model judging ran), each graft with its source candidate, what was rejected and why, any convergence or dropouts, and the verification result.
