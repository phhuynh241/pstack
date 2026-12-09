import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { auditDirectory } from "./audit.mjs";
import { collectNormalizedFiles } from "./normalize.mjs";

function runGit(args, options = {}) {
  const result = spawnSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    ...options,
  });
  if (result.error) throw result.error;
  return result;
}

function runGitOrThrow(args, options = {}) {
  const result = runGit(args, options);
  if (result.status !== 0) {
    throw new Error(
      `git ${args.join(" ")} failed (exit ${result.status}): ${(result.stderr || result.stdout || "").trim()}`
    );
  }
  return result.stdout.trim();
}

function pruneEmptyParents(dirPath, stopRoot) {
  let current = path.resolve(dirPath);
  const stop = path.resolve(stopRoot);
  while (current !== stop && current.startsWith(stop)) {
    if (!fs.existsSync(current)) break;
    if (fs.readdirSync(current).length > 0) break;
    fs.rmdirSync(current);
    current = path.dirname(current);
  }
}

export function applyUpstreamDelta({ repoRoot, oldUpstreamDir, newUpstreamDir }) {
  const oldFiles = collectNormalizedFiles(oldUpstreamDir);
  const newFiles = collectNormalizedFiles(newUpstreamDir);
  const tmpMergeDir = fs.mkdtempSync(path.join(os.tmpdir(), "pstack-merge-"));

  const summary = {
    added: [],
    updated: [],
    merged: [],
    conflicted: [],
    deleted: [],
    unchanged: 0,
  };

  try {
    for (const [rel, nextEntry] of newFiles.entries()) {
      const destPath = path.join(repoRoot, rel);
      const prevEntry = oldFiles.get(rel);

      if (!prevEntry) {
        if (fs.existsSync(destPath)) {
          const existing = fs.readFileSync(destPath);
          if (Buffer.compare(existing, nextEntry.data) === 0) {
            summary.unchanged += 1;
            continue;
          }
          if (!nextEntry.binary) {
            const emptyBase = path.join(tmpMergeDir, "empty-base");
            const nextTmp = path.join(tmpMergeDir, "next-file");
            fs.writeFileSync(emptyBase, "");
            fs.writeFileSync(nextTmp, nextEntry.data);
            const merge = runGit([
              "merge-file",
              "-L",
              "local",
              "-L",
              "upstream-base",
              "-L",
              "upstream-new",
              destPath,
              emptyBase,
              nextTmp,
            ]);
            if (merge.status === 0) summary.merged.push(rel);
            else if (merge.status > 0 && merge.status < 128)
              summary.conflicted.push(rel);
            else
              throw new Error(`git merge-file failed on ${rel}: ${merge.stderr}`);
            continue;
          }
        }
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        fs.writeFileSync(destPath, nextEntry.data);
        summary.added.push(rel);
        continue;
      }

      if (Buffer.compare(prevEntry.data, nextEntry.data) === 0) {
        summary.unchanged += 1;
        continue;
      }

      if (nextEntry.binary || !fs.existsSync(destPath)) {
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        fs.writeFileSync(destPath, nextEntry.data);
        summary.updated.push(rel);
        continue;
      }

      const currentData = fs.readFileSync(destPath);
      if (Buffer.compare(currentData, nextEntry.data) === 0) {
        summary.unchanged += 1;
        continue;
      }

      const baseTmp = path.join(tmpMergeDir, "base-file");
      const otherTmp = path.join(tmpMergeDir, "other-file");
      fs.writeFileSync(baseTmp, prevEntry.data);
      fs.writeFileSync(otherTmp, nextEntry.data);

      const merge = runGit([
        "merge-file",
        "-L",
        "local",
        "-L",
        "upstream-old",
        "-L",
        "upstream-new",
        destPath,
        baseTmp,
        otherTmp,
      ]);

      if (merge.status === 0) {
        summary.merged.push(rel);
      } else if (merge.status > 0 && merge.status < 128) {
        summary.conflicted.push(rel);
      } else {
        throw new Error(`git merge-file failed on ${rel}: ${merge.stderr}`);
      }
    }

    for (const rel of oldFiles.keys()) {
      if (newFiles.has(rel)) continue;
      const destPath = path.join(repoRoot, rel);
      if (fs.existsSync(destPath)) {
        fs.unlinkSync(destPath);
        pruneEmptyParents(path.dirname(destPath), repoRoot);
        summary.deleted.push(rel);
      }
    }
  } finally {
    fs.rmSync(tmpMergeDir, { recursive: true, force: true });
  }

  return summary;
}

function readUpstreamVersion(upstreamDir) {
  const pluginPath = path.join(upstreamDir, "plugin.json");
  if (!fs.existsSync(pluginPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(pluginPath, "utf8")).version ?? null;
  } catch {
    return null;
  }
}

function exportTreeAtRef(cloneDir, ref, subdir, outDir) {
  runGitOrThrow(["-C", cloneDir, "checkout", "--force", "--detach", ref]);
  const src = path.join(cloneDir, subdir);
  if (!fs.existsSync(src)) {
    throw new Error(`Upstream path "${subdir}" not found at ${ref}`);
  }
  const dest = path.join(outDir, subdir);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true });
  return dest;
}

export function syncUpstream(options = {}) {
  const repoRoot = path.resolve(options.repoRoot ?? process.cwd());
  const statePath = path.join(repoRoot, "sync-state.json");
  const state = JSON.parse(fs.readFileSync(statePath, "utf8"));

  const upstreamRepo = options.upstreamRepo ?? state.upstreamRepo;
  const upstreamPath = state.upstreamPath;
  const oldCommit = state.upstreamCommit;
  const targetRef = options.targetRef ?? "HEAD";
  const checkOnly = Boolean(options.checkOnly);
  const force = Boolean(options.force);

  if (!checkOnly && !force && fs.existsSync(path.join(repoRoot, ".git"))) {
    const dirty = runGitOrThrow([
      "-C",
      repoRoot,
      "status",
      "--porcelain",
      "--",
      "skills",
      "sync-state.json",
      "LICENSE",
    ]);
    if (dirty.length > 0) {
      throw new Error(
        "Working tree has uncommitted changes in skills/, sync-state.json, or LICENSE. Commit or stash them, or pass --force."
      );
    }
  }

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "pstack-sync-"));
  const cloneDir = path.join(tmpRoot, "upstream");

  try {
    const isLocalPath = fs.existsSync(upstreamRepo);
    if (isLocalPath) {
      runGitOrThrow(["clone", "--no-hardlinks", upstreamRepo, cloneDir]);
    } else {
      runGitOrThrow([
        "clone",
        "--filter=blob:none",
        "--no-checkout",
        "--sparse",
        upstreamRepo,
        cloneDir,
      ]);
      runGitOrThrow(["-C", cloneDir, "sparse-checkout", "set", upstreamPath]);
    }

    const newCommit = runGitOrThrow([
      "-C",
      cloneDir,
      "rev-list",
      "-n",
      "1",
      targetRef,
      "--",
      upstreamPath,
    ]);

    if (newCommit === oldCommit) {
      return {
        status: "up-to-date",
        oldCommit,
        newCommit,
        oldVersion: state.upstreamVersion,
        newVersion: state.upstreamVersion,
        summary: null,
        audit: auditDirectory(repoRoot),
      };
    }

    if (checkOnly) {
      return {
        status: "update-available",
        oldCommit,
        newCommit,
        oldVersion: state.upstreamVersion,
        newVersion: null,
        summary: null,
        audit: null,
      };
    }

    const oldTree = exportTreeAtRef(
      cloneDir,
      oldCommit,
      upstreamPath,
      path.join(tmpRoot, "old")
    );
    const newTree = exportTreeAtRef(
      cloneDir,
      newCommit,
      upstreamPath,
      path.join(tmpRoot, "new")
    );

    const summary = applyUpstreamDelta({
      repoRoot,
      oldUpstreamDir: oldTree,
      newUpstreamDir: newTree,
    });

    const newVersion = readUpstreamVersion(newTree) ?? state.upstreamVersion;
    const nextState = {
      ...state,
      upstreamCommit: newCommit,
      upstreamVersion: newVersion,
    };
    fs.writeFileSync(statePath, `${JSON.stringify(nextState, null, 2)}\n`, "utf8");

    for (const manifestName of ["package.json", "plugin.json"]) {
      const manifestPath = path.join(repoRoot, manifestName);
      if (fs.existsSync(manifestPath) && newVersion) {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
        if (manifest.version !== newVersion) {
          manifest.version = newVersion;
          fs.writeFileSync(
            manifestPath,
            `${JSON.stringify(manifest, null, 2)}\n`,
            "utf8"
          );
        }
      }
    }

    const audit = auditDirectory(repoRoot);
    return {
      status:
        summary.conflicted.length > 0 || !audit.ok ? "needs-review" : "synced",
      oldCommit,
      newCommit,
      oldVersion: state.upstreamVersion,
      newVersion,
      summary,
      audit,
    };
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

function parseArgs(argv) {
  const opts = { checkOnly: false, force: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--check") opts.checkOnly = true;
    else if (arg === "--force") opts.force = true;
    else if (arg === "--target-ref") opts.targetRef = argv[++i];
    else if (arg === "--upstream-repo") opts.upstreamRepo = argv[++i];
    else if (arg === "--repo-root") opts.repoRoot = argv[++i];
    else throw new Error(`Unknown option: ${arg}`);
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const result = syncUpstream(opts);

  if (result.status === "up-to-date") {
    console.log(
      `UP_TO_DATE: already synced to ${result.newVersion} @ ${result.newCommit.slice(0, 7)}.`
    );
    process.exit(result.audit?.ok === false ? 1 : 0);
  }

  if (result.status === "update-available") {
    console.log(
      `UPDATE_AVAILABLE: ${result.oldCommit.slice(0, 7)} -> ${result.newCommit.slice(0, 7)}.`
    );
    process.exit(0);
  }

  const s = result.summary;
  console.log(
    `Synced ${result.oldVersion} @ ${result.oldCommit.slice(0, 7)} -> ${result.newVersion} @ ${result.newCommit.slice(0, 7)}`
  );
  console.log(
    `  added=${s.added.length} merged=${s.merged.length} updated=${s.updated.length} deleted=${s.deleted.length} conflicted=${s.conflicted.length} unchanged=${s.unchanged}`
  );
  if (s.conflicted.length > 0) {
    console.error("Conflicts to resolve manually:");
    for (const file of s.conflicted) console.error(`  ${file}`);
  }
  if (!result.audit.ok) {
    console.error(
      `Audit failed with ${result.audit.violations.length} violation(s):`
    );
    for (const v of result.audit.violations) {
      console.error(`  ${v.file}:${v.line} [${v.ruleId}] ${v.detail}`);
    }
  }
  if (s.conflicted.length > 0 || !result.audit.ok) {
    process.exit(1);
  }
  console.log(
    `PASS: audited ${result.audit.skillCount} skills (${result.audit.fileCount} files), 0 violations.`
  );
  process.exit(0);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main();
}
