#!/usr/bin/env node
// Reads every detected agent tool, de-duplicates sessions, writes <out>/agents.json (metadata only, no message text).
// Usage: node agents.mjs [--year 2026] [--out ~/.rewind/2026] [--only claude-code,codex]
import path from "node:path";
import { args, window, outDir, writeJSON, countBy, sum, longestStreak, local } from "./lib.mjs";
import { READERS } from "./readers/index.mjs";

const opts = args();
const w = window(opts);
const only = opts.only ? new Set(String(opts.only).split(",")) : null;

const raw = [];
const sources = [];
for (const r of READERS) {
  if (only && !only.has(r.tool)) continue;
  const d = r.detect();
  if (!d.found) continue;
  const s = r.read(w);
  sources.push({ tool: r.tool, sessions: s.length });
  raw.push(...s);
}

// T3 threads drive native Claude/Codex sessions. Keep the native record (it has exact tokens), tag it as launched from T3.
const native = new Map(raw.filter((s) => s.nativeId).map((s) => [s.nativeId, s]));
const sessions = [];
for (const s of raw) {
  if (s.tool !== "t3-code") { sessions.push(s); continue; }
  const hits = s.nativeIds.map((id) => native.get(id)).filter(Boolean);
  for (const h of hits) h.surface = s.imported ? h.surface : "t3";
  if (hits.length === 0) sessions.push({ ...s, surface: "t3" });
}
for (const s of sessions) {
  s.surface ??= s.via === "sdk" ? "sdk" : "cli";
  const ms = Date.parse(s.end) - Date.parse(s.start);
  s.durationMin = s.activeMin ?? Math.max(0, Math.round(ms / 60000));
  s.automated = ms < 30000 && s.prompts <= 1;
}

const human = sessions.filter((s) => !s.subagent && !s.automated);
const tok = (s) => s.tokens.input + s.tokens.output + s.tokens.cached;
const days = human.map((s) => local(s.start).day);
// Project = repo folder. Worktree tools nest checkouts as <root>/worktrees/<repo>/<branch> (T3) or <repo>/.worktrees/<branch>.
const projectName = (p) => {
  if (!p) return null;
  const nested = p.match(/\/worktrees\/([^/]+)\/[^/]+/);
  if (nested && !/\.worktrees\//.test(p)) return nested[1];
  if (/\/scratch(\/|$)/.test(p)) return "scratch";
  return path.basename(p.replace(/\/\.worktrees\/.*$/, "")) || null;
};
const projects = countBy(human, (s) => projectName(s.project));
const top = (m, n) => Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => ({ key: k, count: v }));
const longest = [...human].sort((a, b) => b.durationMin - a.durationMin)[0];

const result = {
  window: { from: w.fromISO, to: w.toISO },
  // Local history is often shorter than the year (tools prune old transcripts); the page says when it starts.
  coverage: { from: [...days].sort()[0] ?? null, to: [...days].sort().at(-1) ?? null },
  sources,
  totals: {
    sessions: human.length,
    subagents: sessions.filter((s) => s.subagent).length,
    automated: sessions.filter((s) => s.automated).length,
    prompts: sum(human, (s) => s.prompts),
    tokens: {
      input: sum(sessions, (s) => s.tokens.input), output: sum(sessions, (s) => s.tokens.output),
      cached: sum(sessions, (s) => s.tokens.cached), total: sum(sessions, tok),
    },
    activeDays: new Set(days).size,
    hours: Math.round(sum(human, (s) => s.durationMin) / 60),
  },
  byProvider: countBy(human, (s) => s.provider),
  bySurface: countBy(human, (s) => s.surface),
  byModel: top(countBy(human, (s) => s.model), 8),
  byMonth: countBy(human, (s) => s.start.slice(0, 7)),
  byHour: Array.from({ length: 24 }, (_, h) => human.filter((s) => local(s.start).hour === h).length),
  byWeekday: Array.from({ length: 7 }, (_, d) => human.filter((s) => local(s.start).weekday === d).length),
  byDay: countBy(human, (s) => local(s.start).day),
  streak: longestStreak(days),
  longestSession: longest ? { minutes: longest.durationMin, provider: longest.provider, day: local(longest.start).day } : null,
  // Project folder names are private by default; build.mjs only shows them when the user opts in.
  topProjects: top(projects, 10),
};

const dir = outDir(opts);
writeJSON(path.join(dir, "agents.json"), result);
console.log(JSON.stringify({ wrote: path.join(dir, "agents.json"), sources, coverage: result.coverage, totals: result.totals, byProvider: result.byProvider, bySurface: result.bySurface }, null, 2));
