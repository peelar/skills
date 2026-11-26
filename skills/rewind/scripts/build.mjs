#!/usr/bin/env node
// Composes rewind.json from stats.json + insights.json, enforces privacy, and writes a self-contained rewind.html.
// Usage: node build.mjs [--out dir] [--hide-titles] [--show-projects] [--no-agents]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { args, outDir, readJSON, writeJSON } from "./lib.mjs";
import { CLASSES } from "./classes.mjs";
import { READERS } from "./readers/index.mjs";

const SKILL = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const opts = args(["hide-titles", "show-projects", "no-agents"]);
const dir = outDir(opts);
const s = readJSON(path.join(dir, "stats.json"));
if (!s) throw new Error(`${dir}/stats.json missing; run score.mjs first`);
const gh = readJSON(path.join(dir, "github.json"));
const insights = readJSON(path.join(dir, "insights.json"), {});
// A rewind for someone else (stats.isViewer false) never shows this machine's agent history, whatever the flags say.
const forSomeoneElse = s.isViewer === false;
const topProjects = forSomeoneElse ? [] : readJSON(path.join(dir, "agents.json"), {}).topProjects ?? [];
const withAgents = Boolean(s.agents) && !opts["no-agents"] && !forSomeoneElse;
// When local agent history starts weeks after the window, every agent number says "since <date>".
const agentsSince = withAgents && s.agents.coverage?.from && Date.parse(s.agents.coverage.from) - Date.parse(s.window.from) > 14 * 864e5
  ? new Date(s.agents.coverage.from).toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" }) : null;

// --- Insight slots: the only free text the agent writes. Lengths are capped so the layout holds.
const MODULES = ["agents", "pace", "acts", "reviews", "quests", "craft", "selfFix", "records", "repos", "timeline", "week", "clock", "categories", "nemesis", "plotTwists", "custom"];
// Modules with nothing true to show for this person drop out instead of rendering an empty or all-private box.
const unavailable = (type) => ({
  agents: !withAgents, quests: !withAgents || !s.quests?.linked, acts: !s.acts, reviews: !s.reviews,
  nemesis: !s.nemesis || s.nemesis.hidden, records: !Object.values(s.records).some((r) => r && !r.hidden),
})[type] ?? false;
const cap = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : undefined);
const errors = [];
const modules = (insights.modules ?? ["selfFix", "records", "timeline", ...(withAgents ? ["agents"] : [])].map((type) => ({ type })))
  .filter((m) => { if (!MODULES.includes(m.type)) { errors.push(`unknown module type "${m.type}"`); return false; } return true; })
  .filter((m) => { if (unavailable(m.type)) { errors.push(`Dropped "${m.type}": no data for it, or all of it is private.`); return false; } return true; })
  .slice(0, 8)
  .map((m) => ({
    type: m.type, headline: cap(m.headline, 90),
    ...(m.type === "plotTwists" ? { items: (m.items ?? []).slice(0, 3).map((t) => cap(t, 160)) } : {}),
    ...(m.type === "custom" ? { title: cap(m.title, 40), value: cap(String(m.value ?? ""), 16), text: cap(m.text, 200) } : {}),
  }));

// --- Privacy: nothing readable from private repos reaches the page, unless score.mjs ran with --show-private.
const showPrivate = Boolean(s.showPrivate);
// Repos the page may name: public ones, plus private ones when shown by name.
const publicRepos = new Set(gh.prs.filter((p) => !p.private || showPrivate).map((p) => p.repo.toLowerCase()));
const secrets = new Set();
// A private title that is part of a title the page may name (a port of a public PR, say) is already public text.
const publicTitles = gh.prs.filter((p) => publicRepos.has(p.repo.toLowerCase())).map((p) => p.title.toLowerCase());
for (const p of gh.prs.filter((p) => p.private && !showPrivate)) {
  secrets.add(p.repo.toLowerCase());
  const t = p.title.toLowerCase();
  if (t.length >= 12 && !publicTitles.some((x) => x.includes(t))) secrets.add(t);
}
if (withAgents && !opts["show-projects"]) {
  const publicNames = new Set([...publicRepos].map((r) => r.split("/")[1]));
  for (const p of topProjects) if (p.key.length >= 5 && !publicNames.has(p.key.toLowerCase())) secrets.add(p.key.toLowerCase());
}
const hideTitles = Boolean(opts["hide-titles"]);
const safeRef = (r) => r && (r.hidden ? r : { ...r, id: undefined, title: hideTitles ? null : r.title });

// --- Heatmap: GitHub contributions + agent sessions per day, bucketed 0..4 by quartiles of active days.
const days = Object.entries(s.heatmap).map(([d, v]) => [d, v.gh + (withAgents ? v.agents * 0.5 : 0), v]);
const active = days.map(([, x]) => x).filter((x) => x > 0).sort((a, b) => a - b);
const q = (f) => active[Math.floor(f * (active.length - 1))] ?? 0;
const cuts = [q(0.25), q(0.5), q(0.75)];
const level = (x) => (x <= 0 ? 0 : x <= cuts[0] ? 1 : x <= cuts[1] ? 2 : x <= cuts[2] ? 3 : 4);

// Class portrait, shipped as template/art/<class>.jpg (768 px), embedded as a data URI.
const art = (key) => `data:image/jpeg;base64,${fs.readFileSync(path.join(SKILL, "template", "art", `${key}.jpg`)).toString("base64")}`;
const theme = (k, withArt = false) => ({ key: k, ...CLASSES[k], art: withArt ? art(k) : null });


const g = s.github;
const rewind = {
  schema: 1,
  meta: {
    login: s.login, name: gh.name, year: Number(s.window.from.slice(0, 4)), from: s.window.from, to: s.window.to,
    generatedAt: new Date().toISOString(), publicOnly: gh.publicOnly, agents: withAgents,
    privacy: gh.publicOnly ? "public" : showPrivate ? "full" : "counts",
    // Set when the page is about someone other than the gh account that built it: their private work is only what that account can read.
    builtBy: forSomeoneElse ? s.viewer : null,
    sources: ["GitHub", ...(withAgents ? s.agents.sources.map((x) => READERS.find((r) => r.tool === x.tool)?.name ?? x.tool) : [])],
  },
  hero: {
    primary: theme(s.class.primary, true), secondary: theme(s.class.secondary), level: s.level,
    why: Object.entries(s.class.scores).sort((a, b) => b[1] - a[1]).map(([k, score]) => ({ key: k, name: CLASSES[k].name, glyph: CLASSES[k].glyph, accent: CLASSES[k].accent, score, parts: s.class.parts[k].filter((p) => p.value > 0) })),
    flavor: cap(insights.flavor, 200) ?? null,
    stats: s.stats,
  },
  numbers: [
    // PRs come from search, so they include private repos this gh account can read. Commits include private repos only
    // when GitHub shares them (privateCommits); its private contribution count overlaps both, so it sits on the heatmap.
    { label: "Pull requests", value: g.prs, sub: `${g.merged.toLocaleString("en")} merged${g.privatePrs ? ` · ${g.privatePrs.toLocaleString("en")} private` : ""}` },
    { label: "Commits", value: g.commits, sub: gh.publicOnly || g.privateCommits == null ? undefined : g.privateCommits ? `${g.privateCommits.toLocaleString("en")} in private repos` : "public repos only" },
    { label: "PRs reviewed", value: g.reviewedPrs },
    // A few giant PRs (migrations, generated code) dominate line totals, so the typical PR size sits underneath.
    { label: "Lines changed", value: g.additions + g.deletions, sub: s.pace?.medianPrLines != null ? `median PR: ${s.pace.medianPrLines.toLocaleString("en")} lines` : undefined },
    ...(withAgents ? [{ label: "Agent sessions", value: s.agents.totals.sessions, sub: agentsSince ? `since ${agentsSince}` : `${s.agents.totals.prompts.toLocaleString("en")} prompts` }] : []),
  ],
  // GitHub's calendar includes private contributions it counts without detail (only for people who share that count).
  heatmap: { days: Object.fromEntries(days.map(([d, x, v]) => [d, { l: level(x), gh: v.gh, a: withAgents ? v.agents : 0 }])), streak: s.streak, privateContributions: gh.publicOnly ? 0 : g.privateContributions || 0 },
  modules: modules.map((m) => ({ ...m, data: moduleData(m.type) })),
};

function moduleData(type) {
  switch (type) {
    case "agents": {
      const a = s.agents;
      const day = (d) => new Date(d).toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" });
      const from = Object.values(a.providerFrom ?? {});
      return { totals: a.totals, byProvider: a.byProvider, bySurface: a.bySurface, byModel: a.byModel, byHour: a.byHour, byMonth: a.byMonth, longestSession: a.longestSession, streak: a.streak, since: agentsSince, topProjects: opts["show-projects"] ? topProjects : null,
        providerSince: Object.fromEntries(Object.entries(a.providerFrom ?? {}).map(([k, d]) => [k, day(d)])),
        unevenHistory: from.length > 1 && (Date.parse(from.sort().at(-1)) - Date.parse(from.sort()[0])) > 14 * 864e5,
        peak: a.peak?.sessions > 1 ? { sessions: a.peak.sessions, at: a.peak.at } : null, tools: a.tools, trust: a.trust,
        models: (a.models ?? []).map((m) => ({ ...m, first: day(m.first) })) };
    }
    case "selfFix": return { days: s.selfFix.days, count: s.selfFix.count, rate: s.selfFix.rate, fastestMinutes: s.selfFix.fastestMinutes ?? null };
    case "records": return Object.fromEntries(Object.entries(s.records).filter(([, r]) => r && !r.hidden).map(([k, r]) => [k, safeRef(r)]));
    case "repos": return { total: s.repoCount, rows: s.repos.map((r) => (r.hidden ? { hidden: true, label: "Private repo", count: r.count } : { hidden: false, label: r.repo, count: r.count })) };
    case "timeline": return { prs: s.timing.prByMonth, agents: withAgents ? s.agents.byMonth : null };
    case "week": return { commits: s.timing.commitsByWeekday, prs: s.timing.prByWeekday, agents: withAgents ? s.agents.byWeekday : null };
    case "clock": return { prByHour: s.timing.prByHour, agentByHour: withAgents ? s.agents.byHour : null, lateNightMerges: s.timing.lateNightMerges, weekendMerges: s.timing.weekendMerges, prByWeekday: s.timing.prByWeekday };
    case "categories": return s.categories;
    case "nemesis": return s.nemesis;
    case "pace": return s.pace;
    case "acts": return s.acts;
    case "reviews": return s.reviews;
    case "craft": return s.craft;
    case "quests": return { ...s.quests, hardest: s.quests.hardest && { ...s.quests.hardest, pr: safeRef(s.quests.hardest.pr) } };
    default: return null;
  }
}

const json = JSON.stringify(rewind);
// Bare private repo names ("ledgerline") are checked as whole words in the text you wrote only: generated data
// legitimately holds short words ("release", "docs") that a private repo could share.
// What you wrote, both as it reaches the page and as written: capping a long string must not hide a private title.
const written = JSON.stringify([rewind.hero.flavor, rewind.modules.map((m) => [m.headline, m.items, m.title, m.value, m.text])]).toLowerCase();
const writtenRaw = JSON.stringify(insights).toLowerCase();
const publicNames = new Set([...publicRepos].map((r) => r.split("/")[1]));
const escape = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wholeWord = (x, text) => new RegExp(`(^|[^a-z0-9-])${escape(x)}($|[^a-z0-9-])`).test(text);
const inYourText = (x) => wholeWord(x, written) || wholeWord(x, writtenRaw);
// A bare private repo name ("ledgerline") blocks the build when it is in your text, unless it is a dictionary word
// ("release", "apps"), which only warns. Without a dictionary every name blocks. Generated data is not checked:
// it legitimately holds short words a private repo could share.
const DICT = "/usr/share/dict/words";
const dict = fs.existsSync(DICT) ? new Set(fs.readFileSync(DICT, "utf8").toLowerCase().split("\n")) : null;
const plainWord = (x) => Boolean(dict) && [x, x.replace(/e?s$/, "")].some((w) => dict.has(w));
const privatePrs = gh.prs.filter((p) => p.private && !showPrivate);
const bareNames = [...new Set(privatePrs.map((p) => p.repo.split("/")[1].toLowerCase()).filter((n) => n.length >= 4 && !publicNames.has(n)))].filter(inYourText);
// Private titles under 12 characters are too generic to search the whole page for; in your text they still block
// as whole phrases when they have two or more words and are not part of a public title.
const shortTitles = [...new Set(privatePrs.map((p) => p.title.toLowerCase().trim()))]
  .filter((t) => t.length < 12 && t.split(/\s+/).length >= 2 && !publicTitles.some((x) => x.includes(t)) && inYourText(t));
const leaks = [...[...secrets].filter((x) => json.toLowerCase().includes(x) || writtenRaw.includes(x)), ...bareNames.filter((x) => !plainWord(x)), ...shortTitles];
if (leaks.length) { console.error(`Privacy check failed. These private strings would reach the page; rewrite insights.json without them:\n${leaks.map((x) => `  - ${x}`).join("\n")}`); process.exit(2); }
const maybe = bareNames.filter(plainWord);
if (maybe.length) console.error(`Privacy warning: your text contains words that are also private repo names: ${maybe.join(", ")}. Keep them only where they are plain words, not the repo.`);
// Half-width modules pair up two per row (the template's rule); one left alone leaves half its row empty.
const WIDE = new Set(["agents", "pace", "acts", "records", "week", "plotTwists"]);
let side = "left"; // same pairing as the template
modules.forEach((m, i) => {
  const next = modules[i + 1];
  const wide = WIDE.has(m.type) || (side === "left" && (!next || WIDE.has(next.type)));
  if (wide && !WIDE.has(m.type)) errors.push(`Layout: "${m.type}" has no half-width partner and sits alone on its row. Add or drop a half-width module, or move it next to another one.`);
  side = wide || side === "right" ? "left" : "right";
});
if (errors.length) console.error(errors.join("\n"));

writeJSON(path.join(dir, "rewind.json"), rewind);
const tpl = fs.readFileSync(path.join(SKILL, "template", "rewind.html"), "utf8");
const html = tpl.replace("__REWIND_JSON__", () => json.replace(/</g, "\\u003c"));
fs.writeFileSync(path.join(dir, "rewind.html"), html);
console.log(JSON.stringify({ wrote: [path.join(dir, "rewind.json"), path.join(dir, "rewind.html")], class: `${s.class.primary}/${s.class.secondary}`, modules: rewind.modules.map((m) => m.type), checkedSecrets: secrets.size }, null, 2));
