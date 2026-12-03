# How to sync upstream updates

This repository pulls changes directly from canonical upstream (`sync-state.json` records the upstream repository, path, version, and last synced commit SHA) without relying on a third-party mirror.

The `main` branch never stores raw upstream commits or hardcoded vendor text. Instead, `scripts/sync-upstream.mjs` computes the normalized delta between the last synced upstream commit and the latest upstream commit, then merges only changed files into `main` with `git merge-file`.

## Automated daily sync

`.github/workflows/sync-upstream.yml` runs daily at 14:17 UTC (and on manual workflow dispatch). When upstream has no new commits under `pstack/`, the job exits cleanly and makes no changes.

When upstream advances, the workflow runs `scripts/sync-upstream.mjs`, runs `npm run audit` and `npm test`, pushes branch `sync/upstream`, and opens or updates a pull request assigned to the repository owner with an `@mention` in the body:

- If sync, audit, and tests all pass, review the diff, merge the pull request, and run `npx skills update -g -y` locally.
- If a merge conflict or new model or harness reference is detected, the pull request opens with `[action required]` and exact violation lines, and the Actions job fails so you are notified. Check out `sync/upstream`, resolve the flagged lines, verify `npm run audit && npm test`, push, and merge.

## Prerequisites

- Git
- Node.js 20 or newer

## Check for upstream updates

Run a read-only check without modifying your working tree:

```bash
npm run sync:check
```

The command prints `UP_TO_DATE` when no new upstream commit touched `pstack/`, or `UPDATE_AVAILABLE` with the old and new commit SHAs.

## Pull and merge updates

1. Confirm your working tree is clean (`git status`).
2. Run the sync script:

```bash
npm run sync
```

The script performs four steps:

1. Sparse-fetches canonical upstream at both the recorded commit and the latest `pstack/` commit into a temporary directory.
2. Normalizes both snapshots with `scripts/normalize.mjs` (drops excluded harness-only skills such as `make-bot-ui`, drops `agents/openai.yaml`, bundles `comment-sicko.md`, and rewrites mechanical paths).
3. Runs a 3-way `git merge-file` on each upstream-modified file, adds new normalized files, and deletes files removed upstream.
4. Updates `sync-state.json` and runs `npm run audit`.

## Resolve conflicts or audit failures

If upstream edited a line that this repository customized, `git merge-file` writes standard conflict markers and `npm run sync` exits with code 1. If upstream introduced a new model name or third-party harness reference, `npm run audit` prints each offending `file:line` and exits with code 1.

1. Resolve each conflict by keeping upstream's new workflow improvement while preserving model-agnostic and harness-agnostic wording.
2. Rewrite any newly introduced model or harness references flagged by `npm run audit`.
3. Re-run verification until both commands pass:

```bash
npm run audit
npm test
```

4. Review `git diff`, then commit and push `main`.

## Update compliance rules

All exclusion lists, mechanical rewrites, and forbidden patterns live in one file, `scripts/rules.mjs`. Add new mechanical rewrites or forbidden tokens there, then add a matching test in `scripts/sync.test.mjs`.
