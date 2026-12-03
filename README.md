# pstack

Model-agnostic and harness-agnostic Agent Skills synced directly from canonical upstream.

Every skill under `skills/` follows the [Agent Skills](https://agentskills.io) format, defaults to single-model execution (`inherit-parent`), and contains zero hardcoded model, vendor, or third-party harness names. An automated audit gate (`npm run audit`) enforces that invariant on every sync and pull request.

## Install skills

Use the [`skills` CLI](https://skills.sh) to install skills into your project or user environment.

Interactive install (select skills and your target harness):

```bash
npx skills add phhuynh241/pstack
```

Install into a specific harness non-interactively:

```bash
# Project-level install into .agents/skills/ (Antigravity, Orca workspaces, and universal agents)
npx skills add phhuynh241/pstack -a antigravity -y

# Install specific skills only
npx skills add phhuynh241/pstack -s poteto-mode setup-pstack arena -a antigravity -y

# User-level (global) install
npx skills add phhuynh241/pstack -g
```

List all 58 skills in this repository without installing:

```bash
npx skills add phhuynh241/pstack --list
```

Note on skill directories:

- Project-level installs with `-a antigravity` or `-a universal` place skills in `.agents/skills/<skill>/`, which Orca and other Agent Skills harnesses read automatically.
- User-level installs with `-g` place skills in the selected harness's global skills directory. Run `npx skills add phhuynh241/pstack -g` interactively to confirm the exact target directory for your harness.

## Configure models

By default, every skill and subagent runs in single-model mode (`inherit-parent`), using whatever model is active in your current session.

Run `/setup-pstack` to write `~/.agents/pstack-models.md` (or `.agents/pstack-models.md` for a project-local override). That file lets you:

- Keep `mode: single` (default) with `inherit-parent` or one explicit model available in your harness.
- Set a reasoning budget (`auto`, `large`, `medium`, or `small`).
- Opt into `mode: multi` later by assigning distinct available models to individual roles and panels (`arena runners`, `arena cross-judge pool`, `interrogate reviewers`, `trail reviewer`).

Skills check `.agents/pstack-models.md` first, then `~/.agents/pstack-models.md`, and fall back to `inherit-parent` when absent.

## Verify and sync

Check compliance and run tests locally:

```bash
npm run audit
npm test
```

See [SYNC.md](SYNC.md) to pull future updates from canonical upstream while keeping your model-agnostic and harness-agnostic rules intact.

## License

MIT. See [LICENSE](LICENSE).
