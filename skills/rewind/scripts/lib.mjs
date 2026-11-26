// Shared helpers for rewind scripts. Node >= 22.15 (node:sqlite, zlib zstd). No dependencies.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";

export const HOME = os.homedir();

// Flags every script takes. Each script adds its own and gets a clear error for anything else,
// so a mangled argument (a shell that did not split "--login x --out y") cannot fall back to your own folder.
const COMMON = ["year", "out", "since", "until", "login"];

export function args(flags = [], { positional = false, argv = process.argv.slice(2) } = {}) {
  const known = new Set([...COMMON, ...flags]);
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const [k, v] = a.slice(2).split("=");
      if (!known.has(k)) fail(`Unknown option "${a}". This script takes: ${[...known].map((x) => `--${x}`).join(", ")}.`);
      if (v !== undefined) out[k] = v;
      else if (argv[i + 1] && !argv[i + 1].startsWith("--")) out[k] = argv[++i];
      else out[k] = true;
    } else if (positional) out._.push(a);
    else fail(`Unexpected argument "${a}".`);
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

let viewer;
/** The logged-in gh account, or null when gh cannot say (offline, logged out). */
export function viewerLogin() {
  if (viewer === undefined) {
    try { viewer = execFileSync("gh", ["api", "user", "--jq", ".login"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || null; } catch { viewer = null; }
  }
  return viewer;
}

/** --login as a GitHub login, or null for the logged-in user (also when --login names them). Strips a leading "@". */
export function subjectLogin(opts = {}) {
  if (opts.login == null) return null;
  if (opts.login === true) fail("--login needs a GitHub login");
  const login = String(opts.login).replace(/^@/, "");
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(login)) fail(`"${opts.login}" is not a GitHub login`);
  return login.toLowerCase() === viewerLogin()?.toLowerCase() ? null : login;
}
const fail = (msg) => { console.error(msg); process.exit(1); };

export const inWindow = (iso, w) => iso && iso >= w.fromISO && iso <= w.toISO;

export function outDir(opts = {}) {
  // A rewind for --login someone gets its own folder, so it never mixes with (or overwrites) your own.
  const login = subjectLogin(opts);
  const d = path.resolve(opts.out ?? path.join(HOME, ".rewind", login ? `${window(opts).year}-${login}` : String(window(opts).year)));
  // Refuse a folder that already holds someone else's rewind: --login must name whoever github.json is about.
  const gh = readJSON(path.join(d, "github.json"), null);
  if (gh && login && gh.login.toLowerCase() !== login.toLowerCase()) fail(`${d} holds ${gh.login}'s rewind, not ${login}'s. Pass a different --out.`);
  if (gh && !login && gh.isViewer === false) fail(`${d} holds ${gh.login}'s rewind. Pass --login ${gh.login}, or a different --out for your own.`);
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

/** Active stretches as [startSec, endSec] pairs, split wherever the gap between events exceeds `idle` minutes. */
export function spans(stamps, idle = 30) {
  const out = [];
  for (const iso of stamps) {
    const t = Math.round(Date.parse(iso) / 1000), last = out.at(-1);
    if (Number.isNaN(t)) continue;
    if (last && t - last[1] <= idle * 60) last[1] = Math.max(last[1], t); else out.push([t, t]);
  }
  return out.filter(([a, b]) => b > a);
}

// Branches that say nothing about which PR a session worked on.
export const GENERIC_BRANCH = /^(HEAD|main|master|develop|dev|trunk|staging|production)$/;

/** Agent tool names grouped into a few plain categories; MCP tool names stay out (they can name private services). */
export function toolCategory(name) {
  if (!name) return null;
  if (name.startsWith("mcp__") || name.includes("__")) return "mcp";
  if (/^(Bash|BashOutput|KillShell|exec|exec_command|shell|local_shell|write_stdin|unified_exec|js|python)$/i.test(name)) return "shell";
  if (/^(Edit|MultiEdit|Write|NotebookEdit|apply_patch|edit|write_file)$/i.test(name)) return "edit";
  if (/^(Read|Grep|Glob|LS|view_image|read_file|list_dir|grep|find)$/i.test(name)) return "read";
  if (/^(WebFetch|WebSearch|web_search|web_fetch|fetch)$/i.test(name)) return "web";
  if (/^(Agent|Task|spawn_agent|send_input|wait_agent|delegate)$/i.test(name)) return "subagent";
  return "other";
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
