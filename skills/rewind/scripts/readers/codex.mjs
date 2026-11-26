// Codex: $CODEX_HOME/sessions/YYYY/MM/DD/rollout-*.jsonl[.zst]
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { HOME, jsonLines, walk, inWindow, activeMinutes, spans, toolCategory, GENERIC_BRANCH } from "../lib.mjs";

const ROOT = path.join(process.env.CODEX_HOME ?? path.join(HOME, ".codex"), "sessions");
const isRollout = (p) => /rollout-.*\.jsonl(\.zst)?$/.test(p);

export const tool = "codex";
export const name = "Codex";

export function detect() {
  const files = walk(ROOT, isRollout);
  const since = files.map((f) => path.basename(f).match(/rollout-(\d{4}-\d\d-\d\d)/)?.[1]).filter(Boolean).sort()[0] ?? null;
  return { tool, found: files.length > 0, location: ROOT, files: files.length, since };
}

const load = (f) => (f.endsWith(".zst") ? zlib.zstdDecompressSync(fs.readFileSync(f)).toString("utf8") : fs.readFileSync(f, "utf8"));

export function read(w) {
  const out = [];
  for (const file of walk(ROOT, isRollout)) {
    const m = path.basename(file).match(/rollout-(\d{4}-\d\d-\d\d)/);
    if (m && m[1] < w.fromISO.slice(0, 10)) continue;
    let meta, start, end, model, prompts = 0, tasks = 0, total;
    const stamps = [], tools = {};
    let turns = 0, unrestricted = 0;
    for (const l of jsonLines(load(file))) {
      if (l.timestamp) { start ??= l.timestamp; end = l.timestamp; stamps.push(l.timestamp); }
      if (l.type === "session_meta") meta = l.payload;
      else if (l.type === "turn_context") {
        model = l.payload?.model ?? model; turns++;
        if (l.payload?.approval_policy === "never" && l.payload?.sandbox_policy?.type === "danger-full-access") unrestricted++;
      } else if (l.type === "response_item" && (l.payload?.type === "function_call" || l.payload?.type === "custom_tool_call")) { const c = toolCategory(l.payload.name); tools[c] = (tools[c] || 0) + 1; }
      else if (l.type === "event_msg") {
        const t = l.payload?.type;
        if (t === "user_message") prompts++;
        else if (t === "task_started") tasks++;
        else if (t === "token_count" && l.payload.info?.total_token_usage) total = l.payload.info.total_token_usage;
      }
    }
    if (!meta || !inWindow(start, w)) continue;
    const branch = meta.git?.branch && !GENERIC_BRANCH.test(meta.git.branch) ? meta.git.branch : null;
    const subagent = Boolean(meta.source?.subagent) || (meta.parent_thread_id && meta.parent_thread_id !== meta.id);
    out.push({
      tool, provider: "codex", nativeId: meta.id, parentId: subagent ? meta.parent_thread_id ?? null : null, subagent,
      start, end, project: meta.cwd ?? null, model: model ?? null, prompts: prompts || tasks, activeMin: activeMinutes(stamps), spans: spans(stamps), branches: branch ? [branch] : [], tools,
      trust: { turns: prompts || tasks, unrestricted: turns ? Math.round(((prompts || tasks) * unrestricted) / turns) : 0 },
      tokens: total ? { input: total.input_tokens - (total.cached_input_tokens || 0), output: total.output_tokens, cached: total.cached_input_tokens || 0 } : { input: 0, output: 0, cached: 0 },
      via: meta.originator ?? "cli",
    });
  }
  return out;
}
