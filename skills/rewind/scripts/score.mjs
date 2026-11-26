#!/usr/bin/env node
// Turns github.json + labels.json (+ agents.json when present) into stats.json: class, stat bars, records, self-fix rate.
// Deterministic: same inputs, same class. Roster and themes live in classes.mjs; weights and baselines below.
import path from "node:path";
import { args, outDir, readJSON, writeJSON, countBy, longestStreak, local } from "./lib.mjs";

const opts = args(["show-private", "tz"]);
// Hours and weekdays (late-night and weekend merges feed the Rogue score) use this machine's timezone unless --tz names
// the person's own, such as Europe/Warsaw. Node reads TZ when the first date is formatted, so set it before any.
if (opts.tz) {
  try { new Intl.DateTimeFormat("en", { timeZone: String(opts.tz) }); } catch { console.error(`"${opts.tz}" is not a timezone; use an IANA name such as Europe/Warsaw.`); process.exit(1); }
  process.env.TZ = String(opts.tz);
}
const dir = outDir(opts);
const gh = readJSON(path.join(dir, "github.json"));
if (!gh) throw new Error(`${dir}/github.json missing; run github.mjs first`);
const { labels = {} } = readJSON(path.join(dir, "labels.json"), {});
// Local agent history belongs to whoever sits at this machine, so a rewind for someone else never reads it.
const forSomeoneElse = gh.isViewer === false;
const agents = forSomeoneElse ? null : readJSON(path.join(dir, "agents.json"), null);
// Private PRs are hidden (counts only) unless --show-private: then they appear like public ones.
if (forSomeoneElse && opts["show-private"]) { console.error(`--show-private is only for your own rewind; ${gh.login}'s private work stays counts only.`); process.exit(1); }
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
  if (a) selfFixes.push({ fix: b.id, original: a.id, minutes: Math.round((t - Date.parse(a.mergedAt)) / 6e4), hidden: hide(b) || hide(a) });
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
// Human discussion only: bot reviewers (Codex, Cursor, Copilot) would inflate CHA.
const discussion = prs.length ? prs.reduce((a, p) => a + p.comments + p.reviews - (p.botReviews || 0), 0) / prs.length : 0;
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

// --- Pace: how fast work moved, and what never landed.
const minutes = (a, b) => (Date.parse(b) - Date.parse(a)) / 6e4;
const med = (xs) => { const v = [...xs].sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };
const toMerge = merged.map((p) => minutes(p.createdAt, p.mergedAt));
const closed = prs.filter((p) => !p.mergedAt && p.state === "CLOSED");
const own = (p) => p.repo.split("/")[0].toLowerCase() === gh.login.toLowerCase();
const humanReviewed = (p) => p.reviews - (p.botReviews || 0) > 0;
const opened = countBy(prs, (p) => local(p.createdAt).day);
const pileup = Object.entries(opened).sort((a, b) => b[1] - a[1])[0];
// Drafts are not waiting on anyone, and abandoned ones would pile up until the end of the window.
const openEvents = prs.filter((p) => !p.draft).flatMap((p) => [[Date.parse(p.createdAt), 1], [Date.parse(p.mergedAt ?? p.closedAt ?? gh.window.to), -1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
let openNow = 0, maxOpen = { count: 0, day: null };
for (const [t, d] of openEvents) { openNow += d; if (openNow > maxOpen.count) maxOpen = { count: openNow, day: local(new Date(t).toISOString()).day }; }
const churn = merged.map((p) => p.additions + p.deletions).sort((a, b) => b - a);
const pace = {
  mergedWithin5Min: toMerge.filter((m) => m <= 5).length, mergedWithinHour: toMerge.filter((m) => m <= 60).length, merged: merged.length,
  medianMinutesToMerge: med(toMerge) == null ? null : Math.round(med(toMerge)),
  neverMerged: { count: closed.length, additions: closed.reduce((a, p) => a + p.additions, 0) },
  reviewedMerges: {
    own: { merged: merged.filter(own).length, reviewed: merged.filter((p) => own(p) && humanReviewed(p)).length },
    others: { merged: merged.filter((p) => !own(p)).length, reviewed: merged.filter((p) => !own(p) && humanReviewed(p)).length },
  },
  busiestDay: pileup ? { day: pileup[0], opened: pileup[1], merged: merged.filter((p) => local(p.createdAt).day === pileup[0]).length } : null,
  mostOpenAtOnce: maxOpen,
  medianPrLines: med(churn),
  top10ShareOfLines: churn.length ? +(churn.slice(0, 10).reduce((a, b) => a + b, 0) / churn.reduce((a, b) => a + b, 0)).toFixed(3) : 0,
};

// --- Two acts: split the year at the month where the PR rate changed most, then compare the halves.
const monthKeys = [];
for (let d = new Date(gh.window.from); d < new Date(gh.window.to); d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) monthKeys.push(d.toISOString().slice(0, 7));
const perMonth = monthKeys.map((k) => byMonth[k] || 0);
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
let cut = null;
for (let k = 2; k <= monthKeys.length - 2; k++) { const score = Math.abs(Math.log((mean(perMonth.slice(k)) + 1) / (mean(perMonth.slice(0, k)) + 1))); if (!cut || score > cut.score) cut = { k, score }; }
const act = (keys) => { const set = new Set(keys), ps = prs.filter((p) => set.has(p.createdAt.slice(0, 7))), ms = ps.filter((p) => p.mergedAt);
  return { from: keys[0], to: keys.at(-1), prs: ps.length, perMonth: Math.round(ps.length / keys.length), medianMinutesToMerge: med(ms.map((p) => minutes(p.createdAt, p.mergedAt))) == null ? null : Math.round(med(ms.map((p) => minutes(p.createdAt, p.mergedAt)))), bugfixes: ps.filter((p) => p.category === "bugfix").length, features: ps.filter((p) => p.category === "feature").length }; };
const acts = cut && cut.score > Math.log(2) ? [act(monthKeys.slice(0, cut.k)), act(monthKeys.slice(cut.k))] : null; // only when the rate at least doubled or halved

// --- Reviews you gave: counts only, never whose PRs.
const rv = gh.reviewed ?? [];
const humanAuthors = countBy(rv.filter((r) => !r.authorBot && r.author), (r) => r.author);
const firstReviews = rv.filter((r) => r.firstReview);
const toFirst = firstReviews.map((r) => minutes(r.createdAt, r.firstReview.at));
const reviews = rv.length ? {
  total: rv.length, people: Object.keys(humanAuthors).length, fromBots: rv.filter((r) => r.authorBot).length,
  topPersonCount: Math.max(0, ...Object.values(humanAuthors)),
  approvedFirst: firstReviews.filter((r) => r.firstReview.state === "APPROVED").length,
  within5Min: toFirst.filter((m) => m <= 5).length, withinHour: toFirst.filter((m) => m <= 60).length,
  medianMinutesToFirstReview: med(toFirst) == null ? null : Math.round(med(toFirst)),
} : null;

// --- Craft: tests next to features, agent instructions, agent co-authors and bot reviewers.
const TEST = /(^|\/)(tests?|__tests__|spec|e2e)\/|\.(test|spec)\.[cm]?[jt]sx?$|_test\.(go|py|rb)$|(^|\/)test_[^/]*\.py$/;
const AGENT_DOCS = /(^|\/)(SKILL\.md|AGENTS\.md|CLAUDE\.md|GEMINI\.md|\.cursorrules|copilot-instructions\.md)$|(^|\/)\.cursor\/rules\//;
const features = prs.filter((p) => p.category === "feature");
const craft = {
  featuresWithTests: features.filter((p) => p.paths.some((f) => TEST.test(f))).length, features: features.length,
  agentInstructionPrs: prs.filter((p) => p.paths.some((f) => AGENT_DOCS.test(f))).length,
  agentCoAuthored: merged.filter((p) => p.agentCoAuthored).length, merged: merged.length,
  botReviews: prs.reduce((a, p) => a + (p.botReviews || 0), 0), prsWithBotReview: prs.filter((p) => p.botReviews).length,
};

// --- Quest log: agent sessions joined to the PR they produced, by repo folder + branch (agents.json branchWork).
const since = agents?.coverage?.from;
const work = Map.groupBy(agents?.branchWork ?? [], (b) => b.branch);
const quests = since ? (() => {
  const inRange = prs.filter((p) => local(p.createdAt).day >= since && p.branch);
  const linked = inRange.map((p) => { const hits = (work.get(p.branch) ?? []).filter((b) => !b.project || b.project === p.repo.split("/")[1]);
    return hits.length ? { p, sessions: hits.reduce((a, b) => a + b.sessions, 0), minutes: hits.reduce((a, b) => a + b.activeMin, 0), first: hits.map((b) => b.first).sort()[0], last: hits.map((b) => b.last).sort().at(-1) } : null; }).filter(Boolean);
  const hardest = [...linked].sort((a, b) => b.sessions - a.sessions || b.minutes - a.minutes)[0];
  return { since, prs: inRange.length, linked: linked.length, medianSessions: med(linked.map((l) => l.sessions)), hours: Math.round(linked.reduce((a, l) => a + l.minutes, 0) / 60),
    hardest: hardest ? { pr: ref(hardest.p), sessions: hardest.sessions, hours: Math.round(hardest.minutes / 60), days: Math.max(1, Math.round((Date.parse(hardest.last) - Date.parse(hardest.first)) / 864e5)) } : null };
})() : null;

const result = {
  login: gh.login, viewer: gh.viewer ?? gh.login, isViewer: !forSomeoneElse, window: gh.window, level,
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  class: { primary: ranked[0][0], secondary: ranked[1][0], scores, parts: Object.fromEntries(Object.entries(PARTS).map(([k, parts]) => [k, parts.map(([[one, label], value]) => ({ one, label, value }))])) },
  stats,
  categories: cat,
  github: { ...gh.totals, mergeRate: prs.length ? +(merged.length / prs.length).toFixed(3) : 0 },
  selfFix: { days: SELF_FIX_DAYS, count: selfFixes.length, rate: shipped ? +(selfFixes.length / shipped).toFixed(3) : 0, fastestMinutes: selfFixes.length ? Math.min(...selfFixes.map((s) => s.minutes)) : null, examples: selfFixes.filter((s) => !s.hidden).slice(0, 5) },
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
  pace, acts, reviews, craft, quests,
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
  agents: agents && { ...agents, byDay: undefined, topProjects: undefined, branchWork: undefined }, // folder and branch names stay in agents.json
};
writeJSON(path.join(dir, "stats.json"), result);
console.log(JSON.stringify({ wrote: path.join(dir, "stats.json"), level, class: result.class, stats: Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, `${v.value} (${v.raw} ${v.label})`])), selfFix: { ...result.selfFix, examples: undefined }, streak }, null, 2));
