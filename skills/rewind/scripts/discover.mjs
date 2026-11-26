#!/usr/bin/env node
// Step 1: look around. Finds agent tools with history, checks gh/ffmpeg/Chrome, and sizes the run. Read-only.
// Usage: node discover.mjs [--year 2026] [--login user]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { args, window, which, version, modelTokens, subjectLogin } from "./lib.mjs";
import { READERS } from "./readers/index.mjs";
import { ruleLabel } from "./rules.mjs";

const opts = args([]);
const w = window(opts);
const SKILL = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

// login: whose rewind this is. viewer: the gh account at this machine. They differ with --login someone.
let gh = { installed: Boolean(which("gh")), login: null, viewer: null, isViewer: true, name: null, prs: null, privatePrs: null };
let titles = []; // up to 1,000 { title, labels } from search, to run the title rules on
if (gh.installed) {
  try {
    gh.viewer = execFileSync("gh", ["api", "user", "--jq", ".login"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    const asked = subjectLogin(opts) ?? gh.viewer;
    let user;
    try { user = JSON.parse(execFileSync("gh", ["api", `users/${asked}`, "--jq", "{login, name}"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })); }
    catch { console.error(`No GitHub user "${asked}".`); process.exit(1); }
    gh.login = user.login; gh.name = user.name; gh.isViewer = user.login.toLowerCase() === gh.viewer.toLowerCase();
    const q = `author:${gh.login} is:pr created:${w.fromISO.slice(0, 10)}..${w.toISO.slice(0, 10)}`;
    const page = (n) => JSON.parse(execFileSync("gh", ["api", "-X", "GET", "search/issues", "-f", `q=${q}`, "-f", "per_page=100", "-f", `page=${n}`, "--jq", "{total: .total_count, items: [.items[] | {title, labels: [.labels[].name]}]}"], { encoding: "utf8" }));
    const first = page(1);
    gh.prs = first.total;
    titles = first.items;
    // Private PRs the viewer can read; for someone else these are only the repos you share with them.
    gh.privatePrs = JSON.parse(execFileSync("gh", ["api", "-X", "GET", "search/issues", "-f", `q=${q} is:private`, "-f", "per_page=1", "--jq", ".total_count"], { encoding: "utf8" }));
    for (let n = 2; titles.length < Math.min(gh.prs, 1000); n++) { const p = page(n); if (!p.items.length) break; titles.push(...p.items); }
  } catch { /* not logged in */ }
}

// Agent history on this machine is the viewer's, so a rewind for someone else skips it.
const agents = gh.isViewer ? READERS.map((r) => { try { return r.detect(); } catch (e) { return { tool: r.tool, found: false, error: String(e.message) }; } }) : [];
const node = process.versions.node;
const chrome = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium", process.env.CHROME_PATH].filter(Boolean).find((p) => fs.existsSync(p)) ?? null;
const ffmpeg = which("ffmpeg") ? version("ffmpeg", "-version") : null;
const remotionReady = fs.existsSync(path.join(SKILL, "video", "node_modules", "remotion"));

// Model budget: the same rules classify.mjs uses, run on titles and labels (file paths come later, so this runs slightly high).
const unruled = titles.filter((t) => !ruleLabel({ ...t, paths: [] })).length;
const modelPrs = gh.prs == null || !titles.length ? 0 : Math.min(1500, Math.round((unruled / titles.length) * gh.prs));
const batches = Math.ceil(modelPrs / 100);

console.log(JSON.stringify({
  window: { from: w.fromISO.slice(0, 10), to: w.toISO.slice(0, 10) },
  github: gh,
  // records: raw files or threads before agents.mjs de-duplicates them, so the page's session count is lower.
  agents: agents.filter((a) => a.found).map(({ tool, files, since, location }) => ({ tool, records: files, since, location })),
  missingAgentTools: agents.filter((a) => !a.found).map((a) => a.tool),
  ...(gh.isViewer ? {} : { agentsSkipped: `local agent history belongs to ${gh.viewer}, not ${gh.login}` }),
  // Hours and weekdays on the page use this timezone; score.mjs --tz overrides it.
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  runtime: { node, nodeOk: Number(node.split(".")[0]) > 22 || (node.startsWith("22.") && Number(node.split(".")[1]) >= 15), chrome: Boolean(chrome), ffmpeg, remotionReady, pnpm: Boolean(which("pnpm")), npm: Boolean(which("npm")) },
  estimate: { prsForModel: modelPrs, batches, cheapModelTokens: modelTokens(modelPrs, batches), githubMinutes: gh.prs == null ? null : Math.max(1, Math.round(gh.prs / 350)) },
}, null, 2));
