import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  AUDIT_ALLOWLIST,
  BINARY_EXTENSIONS,
  EXCLUDED_SKILLS,
  FORBIDDEN_PATTERNS,
} from "./rules.mjs";

const CONFLICT_MARKER = /^(?:<{7}|={7}|>{7})(?:\s|$)/;
const MARKDOWN_LINK = /\[[^\]]*\]\(([^)]+)\)/g;

function toPosix(filePath) {
  return filePath.split(path.sep).join("/");
}

function walkFiles(dirPath, rootDir, out = []) {
  if (!fs.existsSync(dirPath)) return out;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, rootDir, out);
    } else if (entry.isFile()) {
      out.push({ full, rel: toPosix(path.relative(rootDir, full)) });
    }
  }
  return out;
}

function parseFrontmatter(text) {
  const match = text.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if (!match) return null;
  const fields = {};
  const lines = match[1].split("\n");
  let activeKey = null;
  for (const line of lines) {
    const keyMatch = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (keyMatch && !line.startsWith(" ")) {
      activeKey = keyMatch[1];
      fields[activeKey] = keyMatch[2].trim();
    } else if (activeKey && /^\s+/.test(line)) {
      fields[activeKey] = `${fields[activeKey]} ${line.trim()}`.trim();
    }
  }
  return fields;
}

function isAllowlisted(relPath, ruleId, line) {
  return AUDIT_ALLOWLIST.some(
    (entry) =>
      entry.file === relPath &&
      entry.ruleId === ruleId &&
      entry.linePattern.test(line)
  );
}

function stripCodeFences(lines) {
  const active = [];
  let inFence = false;
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      active.push("");
      continue;
    }
    active.push(inFence ? "" : line);
  }
  return active;
}

export function auditDirectory(targetRoot, options = {}) {
  const skillsDir = options.skillsDir ?? path.join(targetRoot, "skills");
  const violations = [];

  if (!fs.existsSync(skillsDir)) {
    return {
      ok: false,
      skillCount: 0,
      fileCount: 0,
      violations: [
        {
          file: toPosix(path.relative(targetRoot, skillsDir)) || "skills",
          line: 1,
          ruleId: "missing-skills-dir",
          detail: "skills directory does not exist",
        },
      ],
    };
  }

  const skillDirs = fs
    .readdirSync(skillsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  for (const skillName of skillDirs) {
    if (EXCLUDED_SKILLS.has(skillName)) {
      violations.push({
        file: `skills/${skillName}`,
        line: 1,
        ruleId: "excluded-skill-present",
        detail: `Excluded harness-specific skill "${skillName}" is present`,
      });
    }

    const skillMd = path.join(skillsDir, skillName, "SKILL.md");
    if (!fs.existsSync(skillMd)) {
      violations.push({
        file: `skills/${skillName}`,
        line: 1,
        ruleId: "missing-skill-md",
        detail: "Skill directory is missing SKILL.md",
      });
      continue;
    }

    const raw = fs.readFileSync(skillMd, "utf8").replace(/\r\n/g, "\n");
    const fm = parseFrontmatter(raw);
    const relSkillMd = toPosix(path.relative(targetRoot, skillMd));
    if (!fm) {
      violations.push({
        file: relSkillMd,
        line: 1,
        ruleId: "invalid-frontmatter",
        detail: "SKILL.md is missing YAML frontmatter",
      });
    } else {
      const parsedName = (fm.name ?? "").replace(/^["']|["']$/g, "");
      if (parsedName !== skillName) {
        violations.push({
          file: relSkillMd,
          line: 1,
          ruleId: "frontmatter-name-mismatch",
          detail: `Frontmatter name "${parsedName}" does not match folder "${skillName}"`,
        });
      }
      if (!fm.description || fm.description.replace(/^[>|]-?$/, "").trim() === "") {
        violations.push({
          file: relSkillMd,
          line: 1,
          ruleId: "frontmatter-missing-description",
          detail: "Frontmatter description is missing or empty",
        });
      }
    }
  }

  const files = walkFiles(skillsDir, targetRoot);
  for (const { full, rel } of files) {
    if (BINARY_EXTENSIONS.has(path.extname(rel).toLowerCase())) continue;

    let raw;
    try {
      raw = fs.readFileSync(full, "utf8");
    } catch {
      continue;
    }

    const lines = raw.replace(/\r\n/g, "\n").split("\n");
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      const lineNo = index + 1;

      if (CONFLICT_MARKER.test(line)) {
        violations.push({
          file: rel,
          line: lineNo,
          ruleId: "merge-conflict-marker",
          detail: `Unresolved merge conflict marker: ${line.slice(0, 80)}`,
        });
      }

      for (const rule of FORBIDDEN_PATTERNS) {
        const match = line.match(rule.pattern);
        if (match && !isAllowlisted(rel, rule.id, line)) {
          violations.push({
            file: rel,
            line: lineNo,
            ruleId: rule.id,
            detail: `Matched "${match[0]}" (${rule.reason}): ${line.trim().slice(0, 120)}`,
          });
        }
      }
    }

    if (rel.endsWith(".md")) {
      const proseLines = stripCodeFences(lines);
      for (let index = 0; index < proseLines.length; index += 1) {
        const line = proseLines[index];
        for (const match of line.matchAll(MARKDOWN_LINK)) {
          const href = match[1].trim().split(/\s+/)[0];
          if (
            !href ||
            href.startsWith("#") ||
            href.startsWith("http://") ||
            href.startsWith("https://") ||
            href.startsWith("mailto:")
          ) {
            continue;
          }
          const cleanTarget = href.split("#")[0].split("?")[0];
          if (!cleanTarget) continue;
          const resolved = path.resolve(path.dirname(full), cleanTarget);
          if (!fs.existsSync(resolved)) {
            violations.push({
              file: rel,
              line: index + 1,
              ruleId: "broken-relative-link",
              detail: `Link target "${href}" does not exist`,
            });
          }
        }
      }
    }
  }

  return {
    ok: violations.length === 0,
    skillCount: skillDirs.length,
    fileCount: files.length,
    violations,
  };
}

function resolveSkillsDir(targetRoot) {
  const nested = path.join(targetRoot, "skills");
  if (fs.existsSync(nested)) return nested;
  const entries = fs.existsSync(targetRoot)
    ? fs.readdirSync(targetRoot, { withFileTypes: true })
    : [];
  const looksLikeSkillsRoot = entries.some(
    (entry) =>
      entry.isDirectory() &&
      fs.existsSync(path.join(targetRoot, entry.name, "SKILL.md"))
  );
  return looksLikeSkillsRoot ? targetRoot : nested;
}

function main() {
  const argPath = process.argv[2];
  const targetRoot = argPath ? path.resolve(argPath) : process.cwd();
  const skillsSubdir = resolveSkillsDir(targetRoot);

  const result = auditDirectory(targetRoot, { skillsDir: skillsSubdir });
  if (result.ok) {
    console.log(
      `PASS: audited ${result.skillCount} skills (${result.fileCount} files), 0 violations.`
    );
    process.exit(0);
  }

  console.error(
    `FAIL: found ${result.violations.length} violation(s) across ${result.skillCount} skills (${result.fileCount} files):`
  );
  for (const v of result.violations) {
    console.error(`  ${v.file}:${v.line} [${v.ruleId}] ${v.detail}`);
  }
  process.exit(1);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main();
}
