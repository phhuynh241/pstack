import path from "node:path";
import {
  BINARY_EXTENSIONS,
  EXCLUDED_SKILLS,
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
