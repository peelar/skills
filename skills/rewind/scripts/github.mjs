#!/usr/bin/env node
// Collects the viewer's GitHub activity for the window via `gh api graphql`. Writes <out>/github.json.
// Private-repo PRs keep titles and paths locally for classification only; build.mjs keeps them off the page.
// Usage: node github.mjs [--year 2026] [--out dir] [--public-only]
import path from "node:path";
import { execFileSync } from "node:child_process";
import { args, window, outDir, writeJSON } from "./lib.mjs";

const opts = args();
const w = window(opts);

function gql(query, vars = {}) {
  const flags = Object.entries(vars).flatMap(([k, v]) => ["-F", `${k}=${v}`]);
  for (let attempt = 0; ; attempt++) {
    try {
      const out = execFileSync("gh", ["api", "graphql", "-f", `query=${query}`, ...flags], { encoding: "utf8", maxBuffer: 1 << 28 });
      return JSON.parse(out).data;
    } catch (e) {
      if (attempt >= 3) throw e;
      execFileSync("sleep", [String(5 * (attempt + 1))]);
    }
  }
}

const viewer = gql(`query($from: DateTime!, $to: DateTime!) { viewer { login name createdAt
  contributionsCollection(from: $from, to: $to) {
    totalCommitContributions totalPullRequestContributions totalPullRequestReviewContributions totalIssueContributions
    restrictedContributionsCount totalRepositoriesWithContributedCommits
    contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
  } } }`, { from: w.fromISO, to: w.toISO }).viewer;
const login = viewer.login;

const PR_FIELDS = `... on PullRequest { number title url state isDraft createdAt mergedAt closedAt additions deletions changedFiles
  repository { nameWithOwner isPrivate isFork stargazerCount }
  labels(first: 10) { nodes { name } }
  comments { totalCount } reviews { totalCount } commits { totalCount }
  files(first: 40) { nodes { path } } }`;

// Search caps at 1000 hits per query, so walk month by month (and halve a month if it is still too big).
function searchAll(q) {
  const out = [];
  const ranges = [];
  for (let d = new Date(w.from); d < w.to; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) {
    const end = new Date(Math.min(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - 1000, w.to));
    ranges.push([d, end]);
  }
  while (ranges.length) {
    const [a, b] = ranges.shift();
    const query = `${q} created:${a.toISOString().slice(0, 19)}Z..${b.toISOString().slice(0, 19)}Z`;
    let after = null, first = true;
    do {
      const r = gql(`query($q: String!, $after: String) { search(type: ISSUE, query: $q, first: 50, after: $after) {
        issueCount pageInfo { hasNextPage endCursor } nodes { ${PR_FIELDS} } } }`, after ? { q: query, after } : { q: query }).search;
      if (first && r.issueCount > 1000) { const mid = new Date((a.getTime() + b.getTime()) / 2); ranges.unshift([a, mid], [mid, b]); break; }
      first = false;
      out.push(...r.nodes.filter((n) => n.number));
      after = r.pageInfo.hasNextPage ? r.pageInfo.endCursor : null;
    } while (after);
  }
  return out;
}

const count = (q) => gql(`query($q: String!) { search(type: ISSUE, query: $q, first: 1) { issueCount } }`, { q }).search.issueCount;
const range = `${w.fromISO.slice(0, 10)}..${w.toISO.slice(0, 10)}`;

const vis = opts["public-only"] ? " is:public" : "";
const prs = searchAll(`author:${login} is:pr${vis}`).map((p) => ({
  id: `${p.repository.nameWithOwner}#${p.number}`, repo: p.repository.nameWithOwner, number: p.number,
  private: p.repository.isPrivate, fork: p.repository.isFork, stars: p.repository.stargazerCount,
  title: p.title, url: p.url, state: p.state, draft: p.isDraft,
  createdAt: p.createdAt, mergedAt: p.mergedAt, closedAt: p.closedAt,
  additions: p.additions, deletions: p.deletions, changedFiles: p.changedFiles,
  labels: p.labels.nodes.map((l) => l.name), comments: p.comments.totalCount, reviews: p.reviews.totalCount, commits: p.commits.totalCount,
  paths: p.files?.nodes.map((f) => f.path) ?? [],
}));

const c = viewer.contributionsCollection;

// contributionsCollection totals and the calendar include private repos. With --public-only, rebuild them per repo.
let pub = null;
if (opts["public-only"]) {
  const r = gql(`query($from: DateTime!, $to: DateTime!) { viewer { contributionsCollection(from: $from, to: $to) {
    commitContributionsByRepository(maxRepositories: 100) { repository { isPrivate } contributions(first: 100) { totalCount nodes { occurredAt commitCount } } }
    pullRequestReviewContributionsByRepository(maxRepositories: 100) { repository { isPrivate } contributions(first: 1) { totalCount } } } } }`, { from: w.fromISO, to: w.toISO }).viewer.contributionsCollection;
  const commits = r.commitContributionsByRepository.filter((x) => !x.repository.isPrivate);
  const calendar = {};
  for (const x of commits) for (const n of x.contributions.nodes) { const d = n.occurredAt.slice(0, 10); calendar[d] = (calendar[d] || 0) + n.commitCount; }
  for (const p of prs) { const d = p.createdAt.slice(0, 10); calendar[d] = (calendar[d] || 0) + 1; }
  pub = {
    commits: commits.reduce((a, x) => a + x.contributions.nodes.reduce((b, n) => b + n.commitCount, 0), 0),
    reviews: r.pullRequestReviewContributionsByRepository.filter((x) => !x.repository.isPrivate).reduce((a, x) => a + x.contributions.totalCount, 0),
    calendar,
  };
}
const result = {
  login, name: viewer.name, accountCreated: viewer.createdAt, window: { from: w.fromISO, to: w.toISO }, publicOnly: Boolean(opts["public-only"]),
  totals: {
    prs: prs.length,
    merged: prs.filter((p) => p.mergedAt).length,
    commits: pub ? pub.commits : c.totalCommitContributions,
    reviews: pub ? pub.reviews : c.totalPullRequestReviewContributions,
    reviewedPrs: count(`reviewed-by:${login} -author:${login} is:pr created:${range}${vis}`),
    issues: count(`author:${login} is:issue created:${range}${vis}`),
    privateContributions: opts["public-only"] ? 0 : c.restrictedContributionsCount,
    repos: new Set(prs.map((p) => p.repo)).size,
    additions: prs.reduce((a, p) => a + p.additions, 0),
    deletions: prs.reduce((a, p) => a + p.deletions, 0),
  },
  calendar: pub ? Object.fromEntries(c.contributionCalendar.weeks.flatMap((wk) => wk.contributionDays.map((d) => [d.date, pub.calendar[d.date] ?? 0]))) : Object.fromEntries(c.contributionCalendar.weeks.flatMap((wk) => wk.contributionDays.map((d) => [d.date, d.contributionCount]))),
  prs,
};

const dir = outDir(opts);
writeJSON(path.join(dir, "github.json"), result);
console.log(JSON.stringify({ wrote: path.join(dir, "github.json"), login, totals: result.totals }, null, 2));
