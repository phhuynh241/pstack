import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    ...opts,
  });
  if (res.error) throw res.error;
  return {
    status: res.status ?? 1,
    stdout: (res.stdout || "").trim(),
    stderr: (res.stderr || "").trim(),
  };
}

function runOrThrow(cmd, args) {
  const res = run(cmd, args);
  if (res.status !== 0) {
    throw new Error(
      `${cmd} ${args.join(" ")} failed (${res.status}): ${res.stderr || res.stdout}`
    );
  }
  return res.stdout;
}

const beforeState = JSON.parse(fs.readFileSync("sync-state.json", "utf8"));
const check = run(process.execPath, ["scripts/sync-upstream.mjs", "--check"]);
if (check.stdout) console.log(check.stdout);
if (check.stderr) console.error(check.stderr);
if (check.status !== 0) process.exit(check.status);
if (check.stdout.startsWith("UP_TO_DATE:")) {
  console.log("No upstream changes. Exiting cleanly.");
  process.exit(0);
}

const branch = "sync/upstream";
const owner = process.env.REPO_OWNER;
if (!owner) {
  throw new Error("REPO_OWNER environment variable is required");
}

const openPrJson = runOrThrow("gh", [
  "pr",
  "list",
  "--state",
  "open",
  "--head",
  branch,
  "--json",
  "number,url",
]);
const existingPr = JSON.parse(openPrJson)[0] || null;

runOrThrow("git", ["checkout", "-B", branch]);
const syncRes = run(process.execPath, ["scripts/sync-upstream.mjs", "--force"]);
if (syncRes.stdout) console.log(syncRes.stdout);
if (syncRes.stderr) console.error(syncRes.stderr);

const afterState = JSON.parse(fs.readFileSync("sync-state.json", "utf8"));
const newSha = afterState.upstreamCommit;
const shortOld = beforeState.upstreamCommit.slice(0, 7);
const shortNew = newSha.slice(0, 7);

if (existingPr) {
  const fetchBranch = run("git", ["fetch", "origin", branch]);
  if (fetchBranch.status === 0) {
    const existingBranchState = run("git", [
      "show",
      `origin/${branch}:sync-state.json`,
    ]);
    if (existingBranchState.status === 0) {
      try {
        const parsed = JSON.parse(existingBranchState.stdout);
        if (parsed.upstreamCommit === newSha) {
          console.log(
            `Open PR #${existingPr.number} already targets ${shortNew}. Skipping duplicate push.`
          );
          process.exit(0);
        }
      } catch {
      }
    }
  }
}

const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
const auditRes = run(npmCmd, ["run", "audit"]);
const testRes = run(npmCmd, ["test"]);
const clean =
  syncRes.status === 0 && auditRes.status === 0 && testRes.status === 0;

runOrThrow("git", ["config", "user.name", "github-actions[bot]"]);
runOrThrow("git", [
  "config",
  "user.email",
  "41898282+github-actions[bot]@users.noreply.github.com",
]);
runOrThrow("git", ["add", "-A"]);

const staged = runOrThrow("git", ["status", "--porcelain"]);
if (!staged) {
  console.log("No tracked changes after normalization. Exiting cleanly.");
  process.exit(0);
}

const commitMsg = `chore(sync): update upstream pstack to ${afterState.upstreamVersion} @ ${shortNew}`;
runOrThrow("git", ["commit", "-m", commitMsg]);
runOrThrow("git", ["push", "--force", "origin", branch]);

const statusTag = clean ? "Ready for review" : "Action required";
const title = clean
  ? `chore(sync): upstream pstack ${afterState.upstreamVersion} @ ${shortNew}`
  : `chore(sync): [action required] upstream pstack ${afterState.upstreamVersion} @ ${shortNew}`;

const clip = (s, max = 2500) =>
  s.length > max ? `${s.slice(0, max)}\n... (truncated)` : s;

const bodyLines = [
  `@${owner} Automated daily sync from canonical upstream \`pstack\`.`,
  "",
  "## Why",
  `Canonical upstream advanced from \`${beforeState.upstreamVersion} @ ${shortOld}\` to \`${afterState.upstreamVersion} @ ${shortNew}\`.`,
  "",
  "## Status",
  `- Overall: **${statusTag}**`,
  `- Sync script: ${syncRes.status === 0 ? "PASS" : `FAIL (exit ${syncRes.status})`}`,
  `- Compliance audit (\`npm run audit\`): ${auditRes.status === 0 ? "PASS" : `FAIL (exit ${auditRes.status})`}`,
  `- Test suite (\`npm test\`): ${testRes.status === 0 ? "PASS" : `FAIL (exit ${testRes.status})`}`,
  "",
  "## Sync output",
  "```text",
  clip([syncRes.stdout, syncRes.stderr].filter(Boolean).join("\n")),
  "```",
];

if (!clean) {
  bodyLines.push(
    "",
    "## Audit and test details",
    "```text",
    clip(
      [auditRes.stdout, auditRes.stderr, testRes.stdout, testRes.stderr]
        .filter(Boolean)
        .join("\n")
    ),
    "```",
    "",
    "## Next steps",
    `1. Check out \`${branch}\` locally (\`git fetch origin && git checkout ${branch}\`).`,
    "2. Resolve any merge conflicts or rewrite newly introduced model/harness wording.",
    "3. Run `npm run audit && npm test`, push the fix, and merge."
  );
} else {
  bodyLines.push(
    "",
    "## Next steps",
    "1. Review the diff and merge this pull request.",
    "2. Run `npx skills update -g -y` on each machine to pull the updated skills."
  );
}

const bodyPath = path.join(os.tmpdir(), "sync-pr-body.md");
fs.writeFileSync(bodyPath, `${bodyLines.join("\n")}\n`, "utf8");

if (existingPr) {
  runOrThrow("gh", [
    "pr",
    "edit",
    String(existingPr.number),
    "--title",
    title,
    "--body-file",
    bodyPath,
    "--add-assignee",
    owner,
    "--add-label",
    "upstream-sync",
  ]);
  runOrThrow("gh", [
    "pr",
    "comment",
    String(existingPr.number),
    "--body",
    `@${owner} Updated this sync PR to upstream \`${afterState.upstreamVersion} @ ${shortNew}\` (**${statusTag}**).`,
  ]);
  console.log(`Updated existing PR #${existingPr.number}: ${existingPr.url}`);
} else {
  const url = runOrThrow("gh", [
    "pr",
    "create",
    "--base",
    "main",
    "--head",
    branch,
    "--title",
    title,
    "--body-file",
    bodyPath,
    "--assignee",
    owner,
    "--label",
    "upstream-sync",
  ]);
  console.log(`Created PR: ${url}`);
}

if (!clean) {
  process.exit(1);
}
