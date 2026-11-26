#!/usr/bin/env node
// Step 1: look around. Finds agent tools with history, checks gh/ffmpeg/Chrome, and sizes the run. Read-only.
// Usage: node discover.mjs [--year 2026]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { args, window, which, version, modelTokens } from "./lib.mjs";
import { READERS } from "./readers/index.mjs";

const opts = args();
const w = window(opts);
const SKILL = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

let gh = { installed: Boolean(which("gh")), login: null, prs: null };
if (gh.installed) {
  try {
    gh.login = execFileSync("gh", ["api", "user", "--jq", ".login"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    const q = `author:${gh.login} is:pr created:${w.fromISO.slice(0, 10)}..${w.toISO.slice(0, 10)}`;
    gh.prs = Number(execFileSync("gh", ["api", "-X", "GET", "search/issues", "-f", `q=${q}`, "-f", "per_page=1", "--jq", ".total_count"], { encoding: "utf8" }).trim());
  } catch { /* not logged in */ }
}

const agents = READERS.map((r) => { try { return r.detect(); } catch (e) { return { tool: r.tool, found: false, error: String(e.message) }; } });
const node = process.versions.node;
const chrome = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium", process.env.CHROME_PATH].filter(Boolean).find((p) => fs.existsSync(p)) ?? null;
const ffmpeg = which("ffmpeg") ? version("ffmpeg", "-version") : null;
const remotionReady = fs.existsSync(path.join(SKILL, "video", "node_modules", "remotion"));

// Rough model budget: rules label ~40% of PRs; the rest go to cheap-model batches of 100.
const modelPrs = gh.prs == null ? 0 : Math.min(1500, Math.round(gh.prs * 0.6));
const batches = Math.ceil(modelPrs / 100);

console.log(JSON.stringify({
  window: { from: w.fromISO.slice(0, 10), to: w.toISO.slice(0, 10) },
  github: gh,
  // records: raw files or threads before agents.mjs de-duplicates them, so the page's session count is lower.
  agents: agents.filter((a) => a.found).map(({ tool, files, since, location }) => ({ tool, records: files, since, location })),
  missingAgentTools: agents.filter((a) => !a.found).map((a) => a.tool),
  runtime: { node, nodeOk: Number(node.split(".")[0]) > 22 || (node.startsWith("22.") && Number(node.split(".")[1]) >= 15), chrome: Boolean(chrome), ffmpeg, remotionReady, pnpm: Boolean(which("pnpm")), npm: Boolean(which("npm")) },
  estimate: { prsForModel: modelPrs, batches, cheapModelTokens: modelTokens(modelPrs, batches), githubMinutes: gh.prs == null ? null : Math.max(1, Math.round(gh.prs / 350)) },
}, null, 2));
