// T3 Code: ~/.t3/userdata/statev2.sqlite. Each thread points at the native provider session it drives.
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { HOME, inWindow, GENERIC_BRANCH } from "../lib.mjs";

const DB = path.join(process.env.T3_HOME ?? path.join(HOME, ".t3"), "userdata", "statev2.sqlite");
const PROVIDER = { claudeAgent: "claude", codex: "codex", antigravity: "antigravity" };

export const tool = "t3-code";
export const name = "T3 Code";

function open() {
  return fs.existsSync(DB) ? new DatabaseSync(DB, { readOnly: true }) : null;
}

export function detect() {
  const db = open();
  if (!db) return { tool, found: false, location: DB, files: 0 };
  const { n, since } = db.prepare("select count(*) n, min(created_at) since from orchestration_v2_projection_threads where deleted_at is null").get();
  db.close();
  return { tool, found: n > 0, location: DB, files: n, since: since?.slice(0, 10) ?? null };
}

export function read(w) {
  const db = open();
  if (!db) return [];
  const threads = db.prepare(`
    select t.thread_id id, t.default_provider provider, t.created_at start, t.updated_at end_, p.workspace_root root,
      json_extract(t.payload_json, '$.modelSelection.model') model, json_extract(t.payload_json, '$.branch') branch, t.runtime_mode mode
    from orchestration_v2_projection_threads t
    left join projection_projects p on p.project_id = t.project_id
    where t.deleted_at is null`).all();
  const natives = db.prepare(`
    select thread_id id, json_extract(payload_json, '$.nativeThreadRef.nativeId') native
    from orchestration_v2_projection_provider_threads`).all();
  const turns = db.prepare(`
    select thread_id id, count(*) n, max(completed_at) last,
      sum(min(max((julianday(completed_at) - julianday(started_at)) * 1440, 0), 240)) active,
      sum(json_extract(payload_json, '$.tokenUsage.inputTokens')) input,
      sum(json_extract(payload_json, '$.tokenUsage.cachedInputTokens')) cached,
      sum(json_extract(payload_json, '$.tokenUsage.outputTokens')) output
    from orchestration_v2_projection_provider_turns group by thread_id`).all();
  const spanRows = db.prepare(`select thread_id id, cast(strftime('%s', started_at) as integer) a, cast(strftime('%s', completed_at) as integer) b
    from orchestration_v2_projection_provider_turns where started_at is not null and completed_at is not null`).all();
  const subagentIds = new Set(safe(() => db.prepare("select child_thread_id id from orchestration_v2_projection_subagents").all().map((r) => r.id), []));
  db.close();
  const nativeBy = Map.groupBy(natives, (r) => r.id);
  const turnBy = new Map(turns.map((r) => [r.id, r]));
  const spanBy = Map.groupBy(spanRows.filter((r) => r.b > r.a), (r) => r.id);
  return threads.filter((t) => inWindow(t.start, w)).map((t) => {
    const u = turnBy.get(t.id);
    return {
      tool, provider: PROVIDER[t.provider] ?? t.provider, nativeId: null, t3Id: t.id,
      nativeIds: [...(nativeBy.get(t.id) ?? []).map((r) => r.native), t.id.match(/^import:\w+:(.+)$/)?.[1]].filter(Boolean),
      imported: t.id.startsWith("import:"),
      subagent: subagentIds.has(t.id), start: t.start, end: u?.last ?? t.end_, project: t.root ?? null, model: t.model ?? null,
      prompts: u?.n ?? 0, activeMin: Math.round(u?.active ?? 0),
      spans: (spanBy.get(t.id) ?? []).map((r) => [r.a, Math.min(r.b, r.a + 240 * 60)]), branches: t.branch && !GENERIC_BRANCH.test(t.branch) ? [t.branch] : [], tools: {},
      trust: { turns: u?.n ?? 0, unrestricted: t.mode === "full-access" ? u?.n ?? 0 : 0 },
      tokens: { input: (u?.input ?? 0) - (u?.cached ?? 0), output: u?.output ?? 0, cached: u?.cached ?? 0 },
      via: "t3",
    };
  });
}

function safe(f, fallback) { try { return f(); } catch { return fallback; } }
