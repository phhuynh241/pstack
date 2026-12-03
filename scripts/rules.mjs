export const EXCLUDED_SKILLS = new Set(["make-bot-ui"]);

export const RENAMED_FILES = new Map([
  [
    "skills/poteto-mode/references/bugbot-triage.md",
    "skills/poteto-mode/references/review-bot-triage.md",
  ],
]);

export const EXTRA_COPIES = [
  {
    from: "agents/comment-sicko.md",
    to: "skills/no-comments/references/comment-sicko.md",
  },
  {
    from: "LICENSE",
    to: "LICENSE",
  },
];

export const BINARY_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".ico",
  ".svg",
  ".woff",
  ".woff2",
  ".ttf",
  ".pdf",
]);

export const MECHANICAL_REPLACEMENTS = [
  {
    filePattern: /package\.json$/,
    pattern: /"@cursor-skill\//g,
    replacement: '"@pstack/',
  },
  {
    filePattern: /\.md$/,
    pattern: /~\/\.cursor\/rules\/pstack-models\.mdc/g,
    replacement: "~/.agents/pstack-models.md",
  },
  {
    filePattern: /\.md$/,
    pattern: /~\/\.cursor\/skills\//g,
    replacement: "~/.agents/skills/",
  },
  {
    filePattern: /\.md$/,
    pattern: /\.cursor\/skills\//g,
    replacement: ".agents/skills/",
  },
  {
    filePattern: /\.md$/,
    pattern: /references\/bugbot-triage\.md/g,
    replacement: "references/review-bot-triage.md",
  },
];

export const FORBIDDEN_PATTERNS = [
  {
    id: "model-claude-family",
    category: "model-vendor",
    pattern: /\b(?:claude|anthropic|opus|sonnet|haiku|fable)\b/i,
    reason: "Hardcoded model or vendor reference in skill files",
  },
  {
    id: "model-gemini-family",
    category: "model-vendor",
    pattern: /\b(?:gemini|carbon|neon-(?:low|medium|high|xhigh|max))\b/i,
    reason: "Hardcoded model or vendor reference in skill files",
  },
  {
    id: "model-openai-family",
    category: "model-vendor",
    pattern: /\b(?:openai|chatgpt|gpt-\d[\w.-]*|codex)\b/i,
    reason: "Hardcoded model or vendor reference in skill files",
  },
  {
    id: "model-other-vendors",
    category: "model-vendor",
    pattern: /\b(?:grok|xai|deepseek|mistral|llama)\b/i,
    reason: "Hardcoded model or vendor reference in skill files",
  },
  {
    id: "harness-cursor-brand",
    category: "harness-specific",
    pattern:
      /\bcursor\b|@cursor-skill|cursor-team-kit|cursor-plugin|api2\.cursor\.sh/i,
    reason: "Third-party harness reference in skill files",
  },
  {
    id: "harness-specific-dirs",
    category: "harness-specific",
    pattern: /(?:~\/|\.)(?:cursor|claude|codex|pi|opencode)\//i,
    reason: "Harness-specific config or skill directory path",
  },
  {
    id: "harness-other-brands",
    category: "harness-specific",
    pattern: /\b(?:claude\s+code|opencode|windsurf|github\s+copilot)\b/i,
    reason: "Third-party harness name in skill files",
  },
  {
    id: "harness-proprietary-tools",
    category: "harness-specific",
    pattern:
      /\b(?:agent-transcripts|AskQuestion|AskUserQuestion|create-skill|bugbot|alwaysApply|generalPurpose|subagent_type|deslop|control-ui|control-cli)\b|\.mdc\b|openai\.yaml/i,
    reason: "Proprietary harness tool, plugin, file, or flag name",
  },
  {
    id: "harness-task-tool",
    category: "harness-specific",
    pattern: /`Task`/,
    reason: "Harness-specific Task tool name in backticks",
  },
  {
    id: "harness-cloud-agents",
    category: "harness-specific",
    pattern: /environment:\s*"cloud"|\bcloud\s+agents?\b/i,
    reason: "Proprietary cloud agent runtime reference",
  },
  {
    id: "harness-origin-cli",
    category: "harness-specific",
    pattern: /\borigin\s+pr\b|Origin's\s+CLI|command\s+-v\s+origin/i,
    reason: "Internal proprietary PR CLI reference",
  },
  {
    id: "harness-model-mdc",
    category: "harness-specific",
    pattern: /pstack-models\.mdc/i,
    reason: "Cursor-specific model rule filename",
  },
];

export const AUDIT_ALLOWLIST = [
  {
    file: "skills/poteto-mode/scripts/watch-pr/github.ts",
    ruleId: "harness-cursor-brand",
    linePattern: /\b(?:endCursor|const cursor\s*=|cursor \? cursor : null)\b/,
  },
  {
    file: "skills/poteto-mode/scripts/watch-pr/types.ts",
    ruleId: "harness-cursor-brand",
    linePattern: /\bendCursor\b/,
  },
  {
    file: "skills/poteto-mode/scripts/watch-pr/github.test.ts",
    ruleId: "harness-cursor-brand",
    linePattern: /\bendCursor\b/,
  },
  {
    file: "skills/poteto-mode/scripts/watch-pr/fakes.test-helper.ts",
    ruleId: "harness-cursor-brand",
    linePattern: /\bendCursor\b/,
  },
  {
    file: "skills/statechart/scripts/lean/Extract.lean",
    ruleId: "harness-cursor-brand",
    linePattern: /\bcursor\b/,
  },
  {
    file: "skills/statechart/scripts/lean/frontends/facts.ts",
    ruleId: "harness-cursor-brand",
    linePattern: /\bcursor\b/,
  },
  {
    file: "skills/statechart/scripts/lean/ir.ts",
    ruleId: "harness-cursor-brand",
    linePattern: /\bcursor\b/,
  },
  {
    file: "skills/statechart/scripts/test/lean-corpus/BranchFold/facts.json",
    ruleId: "harness-cursor-brand",
    linePattern: /"cursor"/,
  },
];
