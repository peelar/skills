#!/usr/bin/env node
// Reads every detected agent tool, de-duplicates sessions, writes <out>/agents.json (metadata only: times, folder, branch, model, tokens, tool names, permission mode; no message text).
// Usage: node agents.mjs [--year 2026] [--out ~/.rewind/2026] [--only claude-code,codex]
import path from "node:path";
import { args, window, outDir, writeJSON, countBy, sum, longestStreak, local, subjectLogin } from "./lib.mjs";
import { READERS } from "./readers/index.mjs";

const opts = args(["only"]);
// Agent history on this machine belongs to whoever sits at it, never to the person a --login rewind is about.
if (subjectLogin(opts)) { console.error(`agents.mjs reads your own agent history; it does not run for --login ${opts.login}.`); process.exit(1); }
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
  for (const h of hits) { h.surface = s.imported ? h.surface : "t3"; if (!h.branches?.length && s.branches?.length) h.branches = s.branches; }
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

// Peak party size: most top-level sessions active in the same moment (sweep over active stretches, not start-to-end).
const events = human.flatMap((s) => (s.spans ?? []).flatMap(([a, b]) => [[a, 1], [b, -1]])).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
let live = 0, peak = { sessions: 0, at: null };
for (const [t, d] of events) { live += d; if (live > peak.sessions) peak = { sessions: live, at: new Date(t * 1000).toISOString() }; }

// Tool calls by category, across every session including subagents.
const tools = {};
for (const s of sessions) for (const [k, v] of Object.entries(s.tools ?? {})) tools[k] = (tools[k] || 0) + v;

// First and last day each model shows up, per tool (each tool's history starts on its own date).
const models = {};
for (const s of human) if (s.model) { const k = `${s.tool}:${s.model}`, d = local(s.start).day; const m = (models[k] ??= { tool: s.tool, model: s.model, first: d, last: d, sessions: 0 }); m.sessions++; if (d < m.first) m.first = d; if (d > m.last) m.last = d; }

// Work per branch, for linking sessions to the PRs they produced (score.mjs matches on repo folder + branch).
const branchWork = {};
for (const s of human) for (const b of s.branches ?? []) {
  const project = projectName(s.project), k = `${project}\u0000${b}`;
  const e = (branchWork[k] ??= { project, branch: b, sessions: 0, activeMin: 0, first: s.start, last: s.end });
  e.sessions++; e.activeMin += s.durationMin || 0; if (s.start < e.first) e.first = s.start; if (s.end > e.last) e.last = s.end;
}

const result = {
  window: { from: w.fromISO, to: w.toISO },
  // Local history is often shorter than the year (tools prune old transcripts); the page says when it starts.
  coverage: { from: [...days].sort()[0] ?? null, to: [...days].sort().at(-1) ?? null },
  sources: sources.map((x) => ({ ...x, from: sessions.filter((s) => s.tool === x.tool || s.surface === x.tool).map((s) => local(s.start).day).sort()[0] ?? null })),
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
  peak,
  tools,
  trust: { turns: sum(human, (s) => s.trust?.turns), unrestricted: sum(human, (s) => s.trust?.unrestricted) },
  models: Object.values(models).sort((a, b) => a.first.localeCompare(b.first)),
  // Coverage per provider: compare providers only over the days both have history.
  providerFrom: Object.fromEntries(Object.entries(Object.groupBy(human, (s) => s.provider)).map(([k, v]) => [k, v.map((s) => local(s.start).day).sort()[0]])),
  branchWork: Object.values(branchWork),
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
