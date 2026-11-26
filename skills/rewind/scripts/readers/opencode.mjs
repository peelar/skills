// opencode: ~/.local/share/opencode/opencode.db (session_v2 carries tokens and model per session)
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { HOME, inWindow } from "../lib.mjs";

const DB = path.join(process.env.XDG_DATA_HOME ?? path.join(HOME, ".local", "share"), "opencode", "opencode.db");

export const tool = "opencode";
export const name = "OpenCode";

const open = () => (fs.existsSync(DB) ? new DatabaseSync(DB, { readOnly: true }) : null);

export function detect() {
  const db = open();
  if (!db) return { tool, found: false, location: DB, files: 0 };
  let n = 0, since = null;
  try { const r = db.prepare("select count(*) n, min(time_created) since from session_v2").get(); n = r.n; since = r.since ? new Date(r.since).toISOString().slice(0, 10) : null; } catch {}
  db.close();
  return { tool, found: n > 0, location: DB, files: n, since };
}

export function read(w) {
  const db = open();
  if (!db) return [];
  let rows = [];
  try { rows = db.prepare("select * from session_v2").all(); } catch {}
  db.close();
  return rows.map((r) => ({
    tool, provider: String(r.model ?? "").split("/")[0] || "opencode", nativeId: r.id, parentId: r.parent_id, subagent: Boolean(r.parent_id),
    start: new Date(r.time_created).toISOString(), end: new Date(r.time_updated).toISOString(), project: r.directory, model: r.model,
    prompts: 0, tokens: { input: r.tokens_input, output: r.tokens_output + r.tokens_reasoning, cached: r.tokens_cache_read }, via: "cli",
  })).filter((s) => inWindow(s.start, w));
}
