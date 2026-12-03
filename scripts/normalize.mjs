import fs from "node:fs";
import path from "node:path";
import {
  BINARY_EXTENSIONS,
  EXCLUDED_SKILLS,
  EXTRA_COPIES,
  MECHANICAL_REPLACEMENTS,
  RENAMED_FILES,
} from "./rules.mjs";

export function toPosix(filePath) {
  return filePath.split(path.sep).join("/");
}

export function isBinaryPath(relPath) {
  return BINARY_EXTENSIONS.has(path.extname(relPath).toLowerCase());
}

export function mapUpstreamPath(upstreamRelPath) {
  const rel = toPosix(upstreamRelPath);
  if (!rel.startsWith("skills/")) return null;

  const parts = rel.split("/");
  if (parts.length < 3) return null;
  const skillName = parts[1];
  if (EXCLUDED_SKILLS.has(skillName)) return null;

  if (parts.slice(2).join("/") === "agents/openai.yaml") return null;

  return RENAMED_FILES.get(rel) ?? rel;
}

export function normalizeText(relPath, content) {
  const posixPath = toPosix(relPath);
  let output = content.replace(/\r\n/g, "\n");
  for (const rule of MECHANICAL_REPLACEMENTS) {
    if (rule.filePattern.test(posixPath)) {
      output = output.replace(rule.pattern, rule.replacement);
    }
  }
  return output;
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

export function collectNormalizedFiles(upstreamDir) {
  const entries = new Map();
  const skillsRoot = path.join(upstreamDir, "skills");
  for (const { full, rel } of walkFiles(skillsRoot, upstreamDir)) {
    const mapped = mapUpstreamPath(rel);
    if (!mapped) continue;
    const binary = isBinaryPath(mapped);
    const data = binary
      ? fs.readFileSync(full)
      : Buffer.from(normalizeText(mapped, fs.readFileSync(full, "utf8")), "utf8");
    entries.set(mapped, { binary, data });
  }

  for (const extra of EXTRA_COPIES) {
    const src = path.join(upstreamDir, extra.from);
    if (!fs.existsSync(src)) continue;
    const mapped = toPosix(extra.to);
    const binary = isBinaryPath(mapped);
    const data = binary
      ? fs.readFileSync(src)
      : Buffer.from(normalizeText(mapped, fs.readFileSync(src, "utf8")), "utf8");
    entries.set(mapped, { binary, data });
  }

  return entries;
}

export function writeNormalizedTree(upstreamDir, destRoot) {
  const files = collectNormalizedFiles(upstreamDir);
  for (const [rel, { data }] of files) {
    const target = path.join(destRoot, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
  }
  return files.size;
}
