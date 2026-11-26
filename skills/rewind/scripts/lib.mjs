// Shared helpers for rewind scripts. Node >= 22.15 (node:sqlite, zlib zstd). No dependencies.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";

export const HOME = os.homedir();

export function args(argv = process.argv.slice(2)) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const [k, v] = a.slice(2).split("=");
      if (v !== undefined) out[k] = v;
      else if (argv[i + 1] && !argv[i + 1].startsWith("--")) out[k] = argv[++i];
      else out[k] = true;
    } else out._.push(a);
  }
  return out;
}

/** Window: Jan 1 of --year (default: current year) to now, or --since/--until. */
export function window(opts = {}) {
  const now = new Date();
  const year = Number(opts.year ?? now.getFullYear());
  const from = opts.since ? new Date(opts.since) : new Date(Date.UTC(year, 0, 1));
  const to = opts.until ? new Date(opts.until) : year === now.getFullYear() ? now : new Date(Date.UTC(year + 1, 0, 1) - 1);
  return { year, from, to, fromISO: from.toISOString(), toISO: to.toISOString() };
}

export const inWindow = (iso, w) => iso && iso >= w.fromISO && iso <= w.toISO;

export function outDir(opts = {}) {
  const d = path.resolve(opts.out ?? path.join(HOME, ".rewind", String(window(opts).year)));
  fs.mkdirSync(d, { recursive: true });
  return d;
}

export const readJSON = (f, fallback) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : fallback);
export const writeJSON = (f, v) => (fs.mkdirSync(path.dirname(f), { recursive: true }), fs.writeFileSync(f, JSON.stringify(v, null, 2) + "\n"));

export function* jsonLines(text) {
  for (const line of text.split("\n")) {
    if (!line) continue;
    try { yield JSON.parse(line); } catch { /* truncated line in a live session */ }
  }
}

export function walk(dir, pred, depth = 6) {
  const out = [];
  if (!fs.existsSync(dir) || depth < 0) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p, pred, depth - 1));
    else if (pred(p)) out.push(p);
  }
  return out;
}

export function which(bin) {
  try { return execFileSync("/bin/sh", ["-c", `command -v ${bin}`], { encoding: "utf8" }).trim() || null; } catch { return null; }
}

export function version(bin, flag = "--version") {
  try { return execFileSync(bin, [flag], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).split("\n")[0].trim(); } catch { return null; }
}

/** Minutes of active work: sum of gaps between events, ignoring idle gaps longer than `idle` minutes. */
export function activeMinutes(stamps, idle = 30) {
  let ms = 0;
  for (let i = 1; i < stamps.length; i++) { const d = Date.parse(stamps[i]) - Date.parse(stamps[i - 1]); if (d > 0 && d <= idle * 60000) ms += d; }
  return Math.round(ms / 60000);
}

export const dayKey = (iso) => iso.slice(0, 10);
export const sum = (xs, f = (x) => x) => xs.reduce((a, x) => a + (f(x) || 0), 0);

export function countBy(xs, f) {
  const m = {};
  for (const x of xs) { const k = f(x); if (k != null) m[k] = (m[k] || 0) + 1; }
  return m;
}

export function longestStreak(days) {
  const s = [...new Set(days)].sort();
  let best = { length: 0 }, cur = null;
  for (const d of s) {
    if (cur && Date.parse(d) - Date.parse(cur.end) === 86400000) { cur.end = d; cur.length++; }
    else cur = { start: d, end: d, length: 1 };
    if (cur.length > best.length) best = { ...cur };
  }
  return best;
}

/** Local hour/weekday for an ISO timestamp, using the machine timezone. */
export function local(iso) {
  const d = new Date(iso);
  return { hour: d.getHours(), weekday: d.getDay(), day: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` };
}

/** Cheap-model labelling cost, measured on Claude Code Haiku subagents: ~32k tokens of harness overhead per batch + ~450 per PR. */
export const modelTokens = (prs, batches) => batches * 32000 + prs * 450;
