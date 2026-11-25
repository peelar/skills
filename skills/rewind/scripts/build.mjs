#!/usr/bin/env node
// Composes rewind.json from stats.json + insights.json, enforces privacy, and writes a self-contained rewind.html.
// Usage: node build.mjs [--out dir] [--hide-titles] [--show-projects] [--no-agents]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { args, outDir, readJSON, writeJSON, which } from "./lib.mjs";
import { CLASSES } from "./classes.mjs";

const SKILL = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const opts = args();
const dir = outDir(opts);
const s = readJSON(path.join(dir, "stats.json"));
if (!s) throw new Error(`${dir}/stats.json missing; run score.mjs first`);
const gh = readJSON(path.join(dir, "github.json"));
const insights = readJSON(path.join(dir, "insights.json"), {});
const topProjects = readJSON(path.join(dir, "agents.json"), {}).topProjects ?? [];
const withAgents = Boolean(s.agents) && !opts["no-agents"];

// --- Insight slots: the only free text the agent writes. Lengths are capped so the layout holds.
const MODULES = ["agents", "selfFix", "records", "repos", "timeline", "clock", "categories", "nemesis", "plotTwists", "custom"];
const cap = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : undefined);
const errors = [];
const modules = (insights.modules ?? ["selfFix", "records", "timeline", ...(withAgents ? ["agents"] : [])].map((type) => ({ type })))
  .filter((m) => { if (!MODULES.includes(m.type)) { errors.push(`unknown module type "${m.type}"`); return false; } return true; })
  .filter((m) => m.type !== "agents" || withAgents)
  .slice(0, 6)
  .map((m) => ({
    type: m.type, headline: cap(m.headline, 90),
    ...(m.type === "plotTwists" ? { items: (m.items ?? []).slice(0, 3).map((t) => cap(t, 160)) } : {}),
    ...(m.type === "custom" ? { title: cap(m.title, 40), value: cap(String(m.value ?? ""), 16), text: cap(m.text, 200) } : {}),
  }));

// --- Privacy: nothing readable from private repos reaches the page.
const publicRepos = new Set(gh.prs.filter((p) => !p.private).map((p) => p.repo.toLowerCase()));
const secrets = new Set();
for (const p of gh.prs.filter((p) => p.private)) {
  secrets.add(p.repo.toLowerCase());
  if (p.title.length >= 12) secrets.add(p.title.toLowerCase());
}
if (withAgents && !opts["show-projects"]) {
  const publicNames = new Set([...publicRepos].map((r) => r.split("/")[1]));
  for (const p of topProjects) if (p.key.length >= 5 && !publicNames.has(p.key.toLowerCase())) secrets.add(p.key.toLowerCase());
}
const hideTitles = Boolean(opts["hide-titles"]);
const safeRef = (r) => r && (r.private ? r : { ...r, id: undefined, title: hideTitles ? null : r.title });

// --- Heatmap: GitHub contributions + agent sessions per day, bucketed 0..4 by quartiles of active days.
const days = Object.entries(s.heatmap).map(([d, v]) => [d, v.gh + (withAgents ? v.agents * 0.5 : 0), v]);
const active = days.map(([, x]) => x).filter((x) => x > 0).sort((a, b) => a - b);
const q = (f) => active[Math.floor(f * (active.length - 1))] ?? 0;
const cuts = [q(0.25), q(0.5), q(0.75)];
const level = (x) => (x <= 0 ? 0 : x <= cuts[0] ? 1 : x <= cuts[1] ? 2 : x <= cuts[2] ? 3 : 4);

// Class portrait from template/art/<class>.(webp|jpg|png), embedded as a data URI (resized to 768 px where sips exists).
function art(key) {
  const file = ["webp", "jpg", "jpeg", "png"].map((ext) => path.join(SKILL, "template", "art", `${key}.${ext}`)).find((f) => fs.existsSync(f));
  if (!file) return null;
  let bytes = fs.readFileSync(file), mime = `image/${path.extname(file).slice(1).replace("jpg", "jpeg")}`;
  if (which("sips")) {
    const tmp = path.join(os.tmpdir(), `rewind-art-${key}.jpg`);
    try { execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "82", "-Z", "768", file, "--out", tmp], { stdio: "ignore" }); bytes = fs.readFileSync(tmp); mime = "image/jpeg"; } catch { /* embed the original */ }
  }
  return `data:${mime};base64,${bytes.toString("base64")}`;
}
const theme = (k, withArt = false) => ({ key: k, ...CLASSES[k], art: withArt ? art(k) : null });


const g = s.github;
const rewind = {
  schema: 1,
  meta: {
    login: s.login, name: gh.name, year: Number(s.window.from.slice(0, 4)), from: s.window.from, to: s.window.to,
    generatedAt: new Date().toISOString(), publicOnly: gh.publicOnly, agents: withAgents,
    sources: ["GitHub", ...(withAgents ? s.agents.sources.map((x) => x.tool) : [])],
  },
  hero: {
    primary: theme(s.class.primary, true), secondary: theme(s.class.secondary), level: s.level, scores: s.class.scores,
    epithet: cap(insights.epithet, 48) ?? CLASSES[s.class.primary].tagline, flavor: cap(insights.flavor, 240) ?? null,
    stats: s.stats,
  },
  numbers: [
    { label: "Pull requests", value: g.prs, sub: `${g.merged} merged` },
    { label: "Commits", value: g.commits, sub: g.privateContributions ? `+${g.privateContributions.toLocaleString("en")} hidden private contributions` : undefined },
    { label: "PRs reviewed", value: g.reviewedPrs },
    { label: "Lines changed", value: g.additions + g.deletions, sub: `+${g.additions.toLocaleString("en")} / −${g.deletions.toLocaleString("en")}` },
    ...(withAgents ? [{ label: "Agent sessions", value: s.agents.totals.sessions, sub: `${s.agents.totals.prompts.toLocaleString("en")} prompts` }] : []),
  ],
  heatmap: { days: Object.fromEntries(days.map(([d, x, v]) => [d, { l: level(x), gh: v.gh, a: withAgents ? v.agents : 0 }])), streak: s.streak },
  modules: modules.map((m) => ({ ...m, data: moduleData(m.type) })),
};

function moduleData(type) {
  switch (type) {
    case "agents": {
      const a = s.agents;
      return { totals: a.totals, byProvider: a.byProvider, bySurface: a.bySurface, byModel: a.byModel, byHour: a.byHour, byMonth: a.byMonth, longestSession: a.longestSession, streak: a.streak, topProjects: opts["show-projects"] ? topProjects : null };
    }
    case "selfFix": return { days: s.selfFix.days, count: s.selfFix.count, rate: s.selfFix.rate, fastestHours: Number.isFinite(s.selfFix.fastestHours) ? s.selfFix.fastestHours : null };
    case "records": return Object.fromEntries(Object.entries(s.records).map(([k, r]) => [k, safeRef(r)]));
    case "repos": return s.repos.map((r) => (r.private ? { private: true, label: "Private repo", count: r.count } : { private: false, label: r.repo, count: r.count }));
    case "timeline": return { prs: s.timing.prByMonth, agents: withAgents ? s.agents.byMonth : null };
    case "clock": return { prByHour: s.timing.prByHour, agentByHour: withAgents ? s.agents.byHour : null, lateNightMerges: s.timing.lateNightMerges, weekendMerges: s.timing.weekendMerges, prByWeekday: s.timing.prByWeekday };
    case "categories": return s.categories;
    case "nemesis": return s.nemesis;
    default: return null;
  }
}

const json = JSON.stringify(rewind);
// Bare private repo names ("ledgerline") are checked as whole words in the text you wrote only: generated data
// legitimately holds short words ("release", "docs") that a private repo could share.
const written = JSON.stringify([rewind.hero.epithet, rewind.hero.flavor, rewind.modules.map((m) => [m.headline, m.items, m.title, m.value, m.text])]).toLowerCase();
const publicNames = new Set([...publicRepos].map((r) => r.split("/")[1]));
const bareNames = new Set(gh.prs.filter((p) => p.private).map((p) => p.repo.split("/")[1].toLowerCase()).filter((n) => n.length >= 4 && !publicNames.has(n)));
const escape = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const leaks = [...secrets].filter((x) => json.toLowerCase().includes(x));
if (leaks.length) { console.error(`Privacy check failed. These private strings would reach the page; rewrite insights.json without them:\n${leaks.map((x) => `  - ${x}`).join("\n")}`); process.exit(2); }
const maybe = [...bareNames].filter((x) => new RegExp(`(^|[^a-z0-9-])${escape(x)}($|[^a-z0-9-])`).test(written));
if (maybe.length) console.error(`Privacy warning: your text contains words that are also private repo names: ${maybe.join(", ")}. Keep them only where they are plain words, not the repo.`);
if (errors.length) console.error(errors.join("\n"));

writeJSON(path.join(dir, "rewind.json"), rewind);
const tpl = fs.readFileSync(path.join(SKILL, "template", "rewind.html"), "utf8");
const sprites = fs.readFileSync(path.join(SKILL, "template", "sprites.js"), "utf8").replace(/^export /gm, "");
const html = tpl.replace("/*__SPRITES__*/", () => sprites).replace("__REWIND_JSON__", () => json.replace(/</g, "\\u003c"));
fs.writeFileSync(path.join(dir, "rewind.html"), html);
console.log(JSON.stringify({ wrote: [path.join(dir, "rewind.json"), path.join(dir, "rewind.html")], class: `${s.class.primary}/${s.class.secondary}`, modules: rewind.modules.map((m) => m.type), checkedSecrets: secrets.size }, null, 2));
