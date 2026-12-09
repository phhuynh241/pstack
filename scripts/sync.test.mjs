import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { auditDirectory } from "./audit.mjs";
import { mapUpstreamPath, normalizeText } from "./normalize.mjs";
import { syncUpstream } from "./sync-upstream.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(root, rel, content) {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, "utf8");
}

function git(dir, args) {
  const res = spawnSync("git", ["-C", dir, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  assert.equal(res.status, 0, `git ${args.join(" ")} failed: ${res.stderr}`);
  return res.stdout.trim();
}

describe("audit gate", () => {
  it("passes cleanly on the repository skills tree", () => {
    const result = auditDirectory(REPO_ROOT);
    assert.equal(
      result.ok,
      true,
      `Expected 0 violations, got: ${JSON.stringify(result.violations, null, 2)}`
    );
    assert.equal(result.skillCount, 59);
  });

  it("rejects hardcoded model, vendor, harness, link, and conflict violations", () => {
    const tmp = makeTempDir("pstack-audit-neg-");
    try {
      writeFile(
        tmp,
        "skills/demo/SKILL.md",
        [
          "---",
          "name: demo",
          "description: Demo skill for negative audit tests.",
          "---",
          "",
          "# Demo",
          "Default model: claude-opus-5-5-xhigh-fast and gemini-4-neon-xhigh.",
          "Also check grok-3 and gpt-5.",
          "Use Cursor with ~/.cursor/rules/pstack-models.mdc and AskQuestion.",
          "Spawn `Task` with subagent_type: generalPurpose and environment: \"cloud\".",
          "Run /loop 1h to poll.",
          "Triage isBugbot findings.",
          "Broken link: [missing](../missing/SKILL.md).",
          "<<<<<<< local",
          "ours",
          "=======",
          "theirs",
          ">>>>>>> upstream-new",
        ].join("\n")
      );
      writeFile(
        tmp,
        "skills/make-bot-ui/SKILL.md",
        "---\nname: make-bot-ui\ndescription: Excluded skill.\n---\n# Excluded\n"
      );

      const result = auditDirectory(tmp);
      assert.equal(result.ok, false);
      const ids = new Set(result.violations.map((v) => v.ruleId));
      for (const expected of [
        "model-claude-family",
        "model-gemini-family",
        "model-openai-family",
        "model-other-vendors",
        "harness-cursor-brand",
        "harness-specific-dirs",
        "harness-model-mdc",
        "harness-proprietary-tools",
        "harness-loop-command",
        "harness-task-tool",
        "harness-cloud-agents",
        "broken-relative-link",
        "merge-conflict-marker",
        "excluded-skill-present",
      ]) {
        assert.ok(ids.has(expected), `Expected audit to catch ${expected}`);
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe("normalize", () => {
  it("excludes harness-specific files and is idempotent on text", () => {
    assert.equal(mapUpstreamPath("skills/make-bot-ui/SKILL.md"), null);
    assert.equal(mapUpstreamPath("skills/bro/agents/openai.yaml"), null);
    assert.equal(
      mapUpstreamPath("skills/poteto-mode/references/bugbot-triage.md"),
      "skills/poteto-mode/references/review-bot-triage.md"
    );

    const sample =
      "Read ~/.cursor/rules/pstack-models.mdc and .cursor/skills/verify-app/SKILL.md.\n";
    const once = normalizeText("skills/example/SKILL.md", sample);
    const twice = normalizeText("skills/example/SKILL.md", once);
    assert.equal(once, twice);
    assert.ok(!once.includes(".cursor/"));
    assert.ok(once.includes("~/.agents/pstack-models.md"));
  });
});

describe("syncUpstream 3-way merge and idempotency", () => {
  it("merges upstream updates while preserving local customizations and catches leaks", () => {
    const tmp = makeTempDir("pstack-sync-e2e-");
    const upstreamRepo = path.join(tmp, "upstream");
    const localRepo = path.join(tmp, "local");

    try {
      fs.mkdirSync(upstreamRepo, { recursive: true });
      git(upstreamRepo, ["init", "-b", "main"]);
      git(upstreamRepo, ["config", "user.email", "test@example.com"]);
      git(upstreamRepo, ["config", "user.name", "Test"]);

      writeFile(
        upstreamRepo,
        "pstack/plugin.json",
        JSON.stringify({ name: "pstack", version: "1.0.0" })
      );
      writeFile(
        upstreamRepo,
        "pstack/skills/bro/SKILL.md",
        "---\nname: bro\ndescription: Plain English restatement.\n---\n\n# Bro\n\nVersion 1.\n"
      );
      writeFile(
        upstreamRepo,
        "pstack/skills/core/SKILL.md",
        [
          "---",
          "name: core",
          "description: Core workflow.",
          "---",
          "",
          "# Core",
          "",
          "## Model",
          "Default model is claude-opus-5-5-xhigh.",
          "",
          "## Rules",
          "- Rule one.",
          "",
        ].join("\n")
      );
      writeFile(
        upstreamRepo,
        "pstack/skills/retired/SKILL.md",
        "---\nname: retired\ndescription: Old skill.\n---\n\n# Retired\n"
      );
      git(upstreamRepo, ["add", "-A"]);
      git(upstreamRepo, ["commit", "-m", "v1"]);
      const v1 = git(upstreamRepo, ["rev-parse", "HEAD"]);

      writeFile(
        upstreamRepo,
        "pstack/plugin.json",
        JSON.stringify({ name: "pstack", version: "1.1.0" })
      );
      writeFile(
        upstreamRepo,
        "pstack/skills/bro/SKILL.md",
        "---\nname: bro\ndescription: Plain English restatement.\n---\n\n# Bro\n\nVersion 2.\n"
      );
      writeFile(
        upstreamRepo,
        "pstack/skills/core/SKILL.md",
        [
          "---",
          "name: core",
          "description: Core workflow.",
          "---",
          "",
          "# Core",
          "",
          "## Model",
          "Default model is claude-opus-5-5-xhigh.",
          "",
          "## Rules",
          "- Rule one.",
          "- Rule two added upstream.",
          "",
        ].join("\n")
      );
      fs.rmSync(path.join(upstreamRepo, "pstack/skills/retired"), {
        recursive: true,
        force: true,
      });
      writeFile(
        upstreamRepo,
        "pstack/skills/fresh/SKILL.md",
        "---\nname: fresh\ndescription: Newly added skill.\n---\n\n# Fresh\n\nCheck .cursor/skills/demo/SKILL.md.\n"
      );
      git(upstreamRepo, ["add", "-A"]);
      git(upstreamRepo, ["commit", "-m", "v2"]);
      const v2 = git(upstreamRepo, ["rev-parse", "HEAD"]);

      writeFile(
        upstreamRepo,
        "pstack/plugin.json",
        JSON.stringify({ name: "pstack", version: "1.2.0" })
      );
      writeFile(
        upstreamRepo,
        "pstack/skills/leaky/SKILL.md",
        "---\nname: leaky\ndescription: Introduces a model name.\n---\n\n# Leaky\n\nAlways run gemini-4-neon-xhigh here.\n"
      );
      git(upstreamRepo, ["add", "-A"]);
      git(upstreamRepo, ["commit", "-m", "v3-leak"]);
      const v3 = git(upstreamRepo, ["rev-parse", "HEAD"]);

      fs.mkdirSync(localRepo, { recursive: true });
      writeFile(
        localRepo,
        "sync-state.json",
        JSON.stringify(
          {
            upstreamRepo,
            upstreamPath: "pstack",
            upstreamCommit: v1,
            upstreamVersion: "1.0.0",
          },
          null,
          2
        )
      );
      writeFile(
        localRepo,
        "plugin.json",
        JSON.stringify({ name: "pstack", version: "1.0.0" }, null, 2)
      );
      writeFile(
        localRepo,
        "skills/bro/SKILL.md",
        "---\nname: bro\ndescription: Plain English restatement.\n---\n\n# Bro\n\nVersion 1.\n"
      );
      writeFile(
        localRepo,
        "skills/core/SKILL.md",
        [
          "---",
          "name: core",
          "description: Core workflow.",
          "---",
          "",
          "# Core",
          "",
          "## Model",
          "Default model is inherit-parent from ~/.agents/pstack-models.md.",
          "",
          "## Rules",
          "- Rule one.",
          "",
        ].join("\n")
      );
      writeFile(
        localRepo,
        "skills/retired/SKILL.md",
        "---\nname: retired\ndescription: Old skill.\n---\n\n# Retired\n"
      );

      const first = syncUpstream({
        repoRoot: localRepo,
        upstreamRepo,
        targetRef: v2,
        force: true,
      });
      assert.equal(first.status, "synced");
      assert.equal(first.audit.ok, true);
      assert.equal(
        JSON.parse(fs.readFileSync(path.join(localRepo, "plugin.json"), "utf8"))
          .version,
        "1.1.0"
      );
      assert.deepEqual(first.summary.added, ["skills/fresh/SKILL.md"]);
      assert.deepEqual(first.summary.deleted, ["skills/retired/SKILL.md"]);
      assert.equal(first.summary.conflicted.length, 0);

      const coreText = fs.readFileSync(
        path.join(localRepo, "skills/core/SKILL.md"),
        "utf8"
      );
      assert.ok(coreText.includes("inherit-parent"));
      assert.ok(coreText.includes("Rule two added upstream."));
      assert.ok(!coreText.toLowerCase().includes("claude"));

      const freshText = fs.readFileSync(
        path.join(localRepo, "skills/fresh/SKILL.md"),
        "utf8"
      );
      assert.ok(freshText.includes(".agents/skills/demo/SKILL.md"));
      assert.ok(!freshText.includes(".cursor/"));
      assert.equal(
        fs.existsSync(path.join(localRepo, "skills/retired/SKILL.md")),
        false
      );

      const repeat = syncUpstream({
        repoRoot: localRepo,
        upstreamRepo,
        targetRef: v2,
        force: true,
      });
      assert.equal(repeat.status, "up-to-date");
      assert.equal(repeat.audit.ok, true);

      const leakSync = syncUpstream({
        repoRoot: localRepo,
        upstreamRepo,
        targetRef: v3,
        force: true,
      });
      assert.equal(leakSync.status, "needs-review");
      assert.equal(leakSync.audit.ok, false);
      assert.ok(
        leakSync.audit.violations.some((v) => v.ruleId === "model-gemini-family")
      );
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("exits non-zero when a non-skills file such as LICENSE conflicts", () => {
    const tmp = makeTempDir("pstack-sync-conflict-");
    const upstreamRepo = path.join(tmp, "upstream");
    const localRepo = path.join(tmp, "local");

    try {
      fs.mkdirSync(upstreamRepo, { recursive: true });
      git(upstreamRepo, ["init", "-b", "main"]);
      git(upstreamRepo, ["config", "user.email", "test@example.com"]);
      git(upstreamRepo, ["config", "user.name", "Test"]);

      writeFile(
        upstreamRepo,
        "pstack/plugin.json",
        JSON.stringify({ name: "pstack", version: "1.0.0" })
      );
      writeFile(upstreamRepo, "pstack/LICENSE", "MIT License\nLine 1\n");
      writeFile(
        upstreamRepo,
        "pstack/skills/bro/SKILL.md",
        "---\nname: bro\ndescription: Plain words.\n---\n\n# Bro\n"
      );
      git(upstreamRepo, ["add", "-A"]);
      git(upstreamRepo, ["commit", "-m", "v1"]);
      const v1 = git(upstreamRepo, ["rev-parse", "HEAD"]);

      writeFile(upstreamRepo, "pstack/LICENSE", "MIT License\nUpstream change\n");
      git(upstreamRepo, ["add", "-A"]);
      git(upstreamRepo, ["commit", "-m", "v2"]);
      const v2 = git(upstreamRepo, ["rev-parse", "HEAD"]);

      fs.mkdirSync(localRepo, { recursive: true });
      writeFile(
        localRepo,
        "sync-state.json",
        JSON.stringify(
          {
            upstreamRepo,
            upstreamPath: "pstack",
            upstreamCommit: v1,
            upstreamVersion: "1.0.0",
          },
          null,
          2
        )
      );
      writeFile(localRepo, "LICENSE", "MIT License\nLocal incompatible edit\n");
      writeFile(
        localRepo,
        "plugin.json",
        JSON.stringify({ name: "pstack", version: "1.0.0" }, null, 2)
      );
      writeFile(
        localRepo,
        "skills/bro/SKILL.md",
        "---\nname: bro\ndescription: Plain words.\n---\n\n# Bro\n"
      );

      const cli = spawnSync(
        process.execPath,
        [
          path.join(REPO_ROOT, "scripts/sync-upstream.mjs"),
          "--repo-root",
          localRepo,
          "--upstream-repo",
          upstreamRepo,
          "--target-ref",
          v2,
          "--force",
        ],
        { encoding: "utf8" }
      );
      assert.equal(cli.status, 1, `Expected exit 1 on LICENSE conflict, got ${cli.status}: ${cli.stdout} ${cli.stderr}`);
      assert.ok(cli.stderr.includes("LICENSE"), cli.stderr);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
