// Claude Code: ~/.claude/projects/<project>/<sessionId>.jsonl, subagents in <sessionId>/subagents/*.jsonl
import fs from "node:fs";
import path from "node:path";
import { HOME, jsonLines, walk, inWindow, activeMinutes, spans, toolCategory, GENERIC_BRANCH } from "../lib.mjs";

const ROOT = process.env.CLAUDE_CONFIG_DIR ? path.join(process.env.CLAUDE_CONFIG_DIR, "projects") : path.join(HOME, ".claude", "projects");

export const tool = "claude-code";
export const name = "Claude Code";

export function detect() {
  const files = walk(ROOT, (p) => p.endsWith(".jsonl"));
  // Earliest session: the first timestamp in the least recently modified transcript.
  const oldest = files.map((f) => [f, fs.statSync(f).mtimeMs]).sort((a, b) => a[1] - b[1])[0]?.[0];
  const since = oldest ? fs.readFileSync(oldest, "utf8").slice(0, 20000).match(/"timestamp":"(\d{4}-\d\d-\d\d)/)?.[1] ?? null : null;
  return { tool, found: files.length > 0, location: ROOT, files: files.length, since };
}

const isPrompt = (l) => {
  if (l.type !== "user" || l.isMeta || l.isSidechain) return false;
  const c = l.message?.content;
  if (typeof c === "string") return !c.startsWith("<command-") && !c.startsWith("<local-command");
  return Array.isArray(c) && c.some((b) => b.type === "text") && !c.some((b) => b.type === "tool_result");
};

export function read(w) {
  const out = [];
  for (const file of walk(ROOT, (p) => p.endsWith(".jsonl"))) {
    if (fs.statSync(file).mtime < w.from) continue;
    const subagent = file.includes(`${path.sep}subagents${path.sep}`);
    let start, end, cwd, entrypoint, sessionId, prompts = 0;
    const stamps = [];
    const models = {}, seen = new Set(), tools = {}, toolIds = new Set(), branches = new Set();
    let unrestricted = 0;
    const tokens = { input: 0, output: 0, cached: 0 };
    for (const l of jsonLines(fs.readFileSync(file, "utf8"))) {
      if (!l.timestamp) continue;
      start ??= l.timestamp; end = l.timestamp; stamps.push(l.timestamp);
      cwd ??= l.cwd; entrypoint ??= l.entrypoint; sessionId ??= l.sessionId;
      if (l.gitBranch && !GENERIC_BRANCH.test(l.gitBranch)) branches.add(l.gitBranch);
      if (isPrompt(l)) { prompts++; if (l.permissionMode === "bypassPermissions") unrestricted++; }
      const m = l.message;
      if (l.type === "assistant" && Array.isArray(m?.content)) for (const b of m.content) if (b.type === "tool_use" && !toolIds.has(b.id)) { toolIds.add(b.id); const c = toolCategory(b.name); tools[c] = (tools[c] || 0) + 1; }
      if (l.type === "assistant" && m?.usage && !seen.has(m.id)) {
        seen.add(m.id);
        if (m.model && !m.model.startsWith("<")) models[m.model] = (models[m.model] || 0) + 1;
        tokens.input += (m.usage.input_tokens || 0) + (m.usage.cache_creation_input_tokens || 0);
        tokens.cached += m.usage.cache_read_input_tokens || 0;
        tokens.output += m.usage.output_tokens || 0;
      }
    }
    if (!inWindow(start, w)) continue;
    out.push({
      tool, provider: "claude", nativeId: subagent ? path.basename(file, ".jsonl") : sessionId ?? path.basename(file, ".jsonl"),
      parentId: subagent ? sessionId : null, subagent, start, end, project: cwd ?? null,
      model: Object.entries(models).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
      prompts, tokens, activeMin: activeMinutes(stamps), spans: spans(stamps), branches: [...branches], tools, trust: { turns: prompts, unrestricted }, via: entrypoint === "sdk-ts" || entrypoint === "sdk-py" ? "sdk" : "cli",
    });
  }
  return out;
}
