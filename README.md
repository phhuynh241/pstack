# pstack

Model-agnostic and harness-agnostic Agent Skills synced directly from canonical upstream.

Every skill under `skills/` follows the [Agent Skills](https://agentskills.io) format, defaults to single-model execution (`inherit-parent`), and contains zero hardcoded model, vendor, or third-party harness names. An automated audit gate (`npm run audit`) enforces that invariant on every sync and pull request.

## Install skills

Use the [`skills` CLI](https://skills.sh) to install skills into your project or user environment.

Interactive user-level install (search skills and pick all target harnesses such as Claude Code, Antigravity, Codex, Cursor, OpenCode, etc.):

```bash
npx skills add phhuynh241/pstack -g
```

Target harnesses non-interactively:

```bash
# User-level install across universal (~/.agents/skills/), Claude Code (~/.claude/skills/),
# and Antigravity (~/.gemini/config/skills/). Pass --copy on Windows so Antigravity does not
# skip NTFS directory junctions.
npx skills add phhuynh241/pstack -g -a universal claude-code antigravity --copy -y

# Project-level install into .agents/skills/
npx skills add phhuynh241/pstack -a universal -y

# Antigravity-only user-level install into ~/.gemini/config/skills/
npx skills add phhuynh241/pstack -g -a antigravity --copy -y

# Install specific skills only
npx skills add phhuynh241/pstack -s poteto-mode setup-pstack arena -g -a universal claude-code antigravity --copy -y
```

In Antigravity, you can also install `pstack` as a native plugin (uses the root `plugin.json`, exposing skills as `/pstack:<name>`):

```bash
agy plugin install https://github.com/phhuynh241/pstack
```

List all 59 skills in this repository without installing:

```bash
npx skills add phhuynh241/pstack --list
```

If you previously installed skills from another pstack repository, remove old global skills first (`npx skills remove -g --all` or remove specific retired skills such as `make-bot-ui`) so stale prompts do not remain alongside the sanitized skills.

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
