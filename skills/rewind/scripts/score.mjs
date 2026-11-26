#!/usr/bin/env node
// Turns github.json + labels.json (+ agents.json when present) into stats.json: class, stat bars, records, self-fix rate.
// Deterministic: same inputs, same class. Roster and themes live in classes.mjs; weights and baselines below.
import path from "node:path";
import { args, outDir, readJSON, writeJSON, countBy, longestStreak, local } from "./lib.mjs";

const opts = args();
const dir = outDir(opts);
const gh = readJSON(path.join(dir, "github.json"));
if (!gh) throw new Error(`${dir}/github.json missing; run github.mjs first`);
const { labels = {} } = readJSON(path.join(dir, "labels.json"), {});
const agents = readJSON(path.join(dir, "agents.json"), null);
// Private PRs are hidden (counts only) unless --show-private: then they appear like public ones.
const showPrivate = Boolean(opts["show-private"]);
const hide = (p) => p.private && !showPrivate;

const prs = gh.prs.map((p) => ({ ...p, category: labels[p.id]?.category ?? "chore" }));
const cat = countBy(prs, (p) => p.category);
const n = (k) => cat[k] || 0;
const merged = prs.filter((p) => p.mergedAt);
const lateNight = merged.filter((p) => { const h = local(p.mergedAt).hour; return h >= 22 || h < 5; });
const weekend = merged.filter((p) => [0, 6].includes(local(p.mergedAt).weekday));
// Only merged PRs changed the code, so size and deletion counts ignore closed and open ones.
const buried = merged.filter((p) => p.deletions > 200 && p.deletions > 2 * p.additions);

// --- Self-fix: a fix/hotfix/revert PR where at least half its files come from your own PR merged in the 3 days before it.
const noise = /(^|\/)(pnpm-lock\.yaml|package-lock\.json|yarn\.lock|package\.json|CHANGELOG\.md|\.changeset\/)/;
const FIXY = new Set(["bugfix", "hotfix", "revert"]);
const SELF_FIX_DAYS = 3;
const selfFixes = [];
for (const b of prs.filter((p) => FIXY.has(p.category))) {
  const files = b.paths.filter((f) => !noise.test(f));
  const t = Date.parse(b.createdAt);
  const a = files.length > 0 && merged.find((p) => {
    if (p.id === b.id || p.repo !== b.repo) return false;
    const gap = t - Date.parse(p.mergedAt);
    if (gap <= 0 || gap > SELF_FIX_DAYS * 864e5) return false;
    const theirs = new Set(p.paths);
    return files.filter((f) => theirs.has(f)).length / files.length >= 0.5;
  });
  if (a) selfFixes.push({ fix: b.id, original: a.id, hours: Math.round((t - Date.parse(a.mergedAt)) / 36e5), hidden: hide(b) || hide(a) });
}
const shipped = merged.filter((p) => !FIXY.has(p.category)).length;

// --- Class scores: share of weighted points over the share a typical developer has.
// Each part is [[singular, plural label], your count, weight]; the page lists the parts as the reason for the class.
const PARTS = {
  barbarian: [[["bug fix", "bug fixes"], n("bugfix"), 1], [["hotfix", "hotfixes"], n("hotfix"), 0.5]],
  wizard: [[["feature PR", "feature PRs"], n("feature"), 1], [["performance PR", "performance PRs"], n("perf"), 0.3]],
  monk: [[["refactor", "refactors"], n("refactor"), 1], [["test PR", "test PRs"], n("test"), 0.6], [["performance PR", "performance PRs"], n("perf"), 0.7], [["chore", "chores"], n("chore"), 0.3]],
  paladin: [[["security PR", "security PRs"], n("security"), 1]],
  bard: [[["docs PR", "docs PRs"], n("docs"), 1], [["PR reviewed", "PRs reviewed"], gh.totals.reviewedPrs || 0, 0.1]], // reviews tip the scale, never decide it alone
  ranger: [[["infra PR", "infra PRs"], n("infra"), 1], [["dependency bump", "dependency bumps"], n("deps"), 0.8], [["release", "releases"], n("release"), 0.5]],
  rogue: [[["hotfix", "hotfixes"], n("hotfix"), 1], [["late-night merge", "late-night merges"], lateNight.length, 0.5], [["weekend merge", "weekend merges"], weekend.length, 0.3]],
  necromancer: [[["revert", "reverts"], n("revert"), 1], [["big deletion", "big deletions"], buried.length, 0.4]],
};
const W = Object.fromEntries(Object.entries(PARTS).map(([k, parts]) => [k, parts.reduce((sum, [, v, w]) => sum + v * w, 0)]));
const BASELINE = { barbarian: 0.25, wizard: 0.35, monk: 0.12, paladin: 0.02, bard: 0.12, ranger: 0.08, rogue: 0.04, necromancer: 0.03 };
const totalW = Object.values(W).reduce((a, b) => a + b, 0) || 1;
const scores = Object.fromEntries(Object.entries(W).map(([k, v]) => [k, +((v / totalW) / BASELINE[k]).toFixed(3)]));
const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);

// --- Stat bars on a fixed log scale (3..20) so pages are comparable between people.
const scale = (x, legendary) => Math.max(3, Math.min(20, Math.round(3 + (17 * Math.log10(1 + Math.max(0, x))) / Math.log10(1 + legendary))));
const hoursToMerge = merged.map((p) => (Date.parse(p.mergedAt) - Date.parse(p.createdAt)) / 36e5).sort((a, b) => a - b);
const median = hoursToMerge.length ? hoursToMerge[Math.floor(hoursToMerge.length / 2)] : null;
const ghDays = Object.entries(gh.calendar).filter(([d, c]) => c > 0 && d >= gh.window.from.slice(0, 10)).map(([d]) => d);
const streak = longestStreak([...ghDays, ...(agents ? Object.keys(agents.byDay) : [])]);
const discussion = prs.length ? prs.reduce((a, p) => a + p.comments + p.reviews, 0) / prs.length : 0;
const stats = {
  STR: { value: scale(n("bugfix") + n("hotfix"), 300), raw: n("bugfix") + n("hotfix"), label: "bugs slain" },
  INT: { value: scale(n("feature"), 400), raw: n("feature"), label: "features shipped" },
  WIS: { value: scale(gh.totals.reviewedPrs, 600), raw: gh.totals.reviewedPrs, label: "PRs reviewed" },
  DEX: { value: median == null ? 3 : Math.max(3, Math.min(20, Math.round(20 - (17 * Math.log10(1 + median)) / Math.log10(1 + 168)))), raw: median == null ? null : +median.toFixed(1), label: "median hours to merge" },
  CON: { value: scale(streak.length, 120), raw: streak.length, label: "day streak" },
  CHA: { value: scale(discussion, 12), raw: +discussion.toFixed(1), label: "comments per PR" },
};
const level = Math.min(99, Math.floor(Math.sqrt(prs.length + gh.totals.reviewedPrs + gh.totals.commits / 5)));

// --- Records. stats.json is what the insight writer reads, so hidden PRs keep only their numbers here.
const size = (p) => ({ additions: p.additions, deletions: p.deletions, comments: p.comments + p.reviews, days: p.mergedAt ? Math.round((Date.parse(p.mergedAt) - Date.parse(p.createdAt)) / 864e5) : null });
const ref = (p) => p && (hide(p) ? { hidden: true, ...size(p) } : { hidden: false, id: p.id, repo: p.repo, number: p.number, title: p.title, url: p.url, ...size(p) });
const by = (f, list = prs) => [...list].sort((a, b) => f(b) - f(a))[0];
const byMonth = countBy(prs, (p) => p.createdAt.slice(0, 7));
const repos = Object.entries(countBy(prs, (p) => p.repo)).sort((a, b) => b[1] - a[1]).map(([repo, count]) => ({ repo, count, hidden: hide(prs.find((p) => p.repo === repo)) }));
const files = countBy(prs.flatMap((p) => p.paths.filter((f) => !noise.test(f)).map((f) => `${p.repo}:${f}`)), (k) => k);
const nemesis = Object.entries(files).sort((a, b) => b[1] - a[1])[0];

const result = {
  login: gh.login, window: gh.window, level,
  class: { primary: ranked[0][0], secondary: ranked[1][0], scores, parts: Object.fromEntries(Object.entries(PARTS).map(([k, parts]) => [k, parts.map(([[one, label], value]) => ({ one, label, value }))])) },
  stats,
  categories: cat,
  github: { ...gh.totals, mergeRate: prs.length ? +(merged.length / prs.length).toFixed(3) : 0 },
  selfFix: { days: SELF_FIX_DAYS, count: selfFixes.length, rate: shipped ? +(selfFixes.length / shipped).toFixed(3) : 0, fastestHours: Math.min(...selfFixes.map((s) => s.hours), Infinity), examples: selfFixes.filter((s) => !s.hidden).slice(0, 5) },
  timing: {
    lateNightMerges: lateNight.length, weekendMerges: weekend.length, medianHoursToMerge: stats.DEX.raw,
    prByHour: Array.from({ length: 24 }, (_, h) => prs.filter((p) => local(p.createdAt).hour === h).length),
    prByWeekday: Array.from({ length: 7 }, (_, d) => prs.filter((p) => local(p.createdAt).weekday === d).length),
    // GitHub reports commit days as dates, so the weekday comes from the date itself (0 = Sunday, like local()).
    commitsByWeekday: Object.entries(gh.commitsByDay ?? {}).reduce((acc, [d, c]) => { acc[new Date(`${d}T12:00:00Z`).getUTCDay()] += c; return acc; }, [0, 0, 0, 0, 0, 0, 0]),
    busiestMonth: Object.entries(byMonth).sort((a, b) => b[1] - a[1])[0] ?? null,
    prByMonth: byMonth,
  },
  streak,
  records: {
    biggest: ref(by((p) => p.additions + p.deletions, merged)),
    mostDiscussed: ref(by((p) => p.comments + p.reviews)),
    longestOpen: ref(by((p) => (p.mergedAt ? Date.parse(p.mergedAt) - Date.parse(p.createdAt) : 0))),
    biggestBurial: ref(by((p) => p.deletions, buried)),
  },
  showPrivate,
  repoCount: repos.length,
  repos: repos.slice(0, 10).map((r) => (r.hidden ? { hidden: true, count: r.count } : r)),
  nemesis: nemesis ? (() => { const repo = nemesis[0].split(":")[0], priv = hide(prs.find((p) => p.repo === repo));
    return priv ? { hidden: true, touches: nemesis[1] } : { hidden: false, repo, file: nemesis[0].split(":").slice(1).join(":"), touches: nemesis[1] }; })() : null,
  heatmap: (() => {
    const days = {};
    for (const [d, c] of Object.entries(gh.calendar)) if (d >= gh.window.from.slice(0, 10)) days[d] = { gh: c, agents: 0 };
    for (const [d, c] of Object.entries(agents?.byDay ?? {})) (days[d] ??= { gh: 0, agents: 0 }).agents = c;
    return days;
  })(),
  agents: agents && { ...agents, byDay: undefined, topProjects: undefined }, // folder names stay in agents.json
};
writeJSON(path.join(dir, "stats.json"), result);
console.log(JSON.stringify({ wrote: path.join(dir, "stats.json"), level, class: result.class, stats: Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, `${v.value} (${v.raw} ${v.label})`])), selfFix: { ...result.selfFix, examples: undefined }, streak }, null, 2));
