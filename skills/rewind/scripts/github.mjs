#!/usr/bin/env node
// Collects one user's GitHub activity for the window via `gh api graphql`. Writes <out>/github.json.
// Defaults to the logged-in user; --login builds it for anyone, from what the logged-in account can see.
// Private-repo PRs keep titles and paths locally for classification only; build.mjs keeps them off the page.
// Usage: node github.mjs [--year 2026] [--out dir] [--public-only] [--login user]
import path from "node:path";
import { execFileSync } from "node:child_process";
import { args, window, outDir, writeJSON, subjectLogin } from "./lib.mjs";

const opts = args(["public-only"]);
const w = window(opts);

function gql(query, vars = {}) {
  // -f keeps every value a string: -F would turn a login like "1234" into a number and read "@x" as a file.
  const flags = Object.entries(vars).flatMap(([k, v]) => ["-f", `${k}=${v}`]);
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

const viewer = gql(`query { viewer { login } }`).viewer.login;
const asked = subjectLogin(opts) ?? viewer;
const user = gql(`query($login: String!, $from: DateTime!, $to: DateTime!) { user(login: $login) { login name createdAt
  contributionsCollection(from: $from, to: $to) {
    totalCommitContributions totalPullRequestContributions totalIssueContributions
    restrictedContributionsCount totalRepositoriesWithContributedCommits
    contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
  } } }`, { login: asked, from: w.fromISO, to: w.toISO }).user;
if (!user) { console.error(`No GitHub user "${asked}".`); process.exit(1); }
const login = user.login; // GitHub's spelling, not the one typed
const isViewer = login.toLowerCase() === viewer.toLowerCase();

const PR_FIELDS = `... on PullRequest { number title url state isDraft createdAt mergedAt closedAt additions deletions changedFiles headRefName
  repository { nameWithOwner isPrivate isFork stargazerCount }
  labels(first: 10) { nodes { name } }
  comments { totalCount } reviews(first: 30) { totalCount nodes { author { __typename } } }
  commits(first: 30) { totalCount nodes { commit { messageBody } } }
  files(first: 100) { nodes { path } } }`;

// A commit trailer or footer naming a coding agent. Only this yes/no is kept, never the message.
const AGENT_TRAILER = /co-authored-by:[^\n]*(claude|codex|copilot|cursor|devin|gemini|jules|openai|anthropic)|generated with \[?(claude|codex)/i;

// Search caps at 1000 hits per query, so walk month by month (and halve a month if it is still too big).
function searchAll(q, fields = PR_FIELDS) {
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
        issueCount pageInfo { hasNextPage endCursor } nodes { ${fields} } } }`, after ? { q: query, after } : { q: query }).search;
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
  labels: p.labels.nodes.map((l) => l.name), comments: p.comments.totalCount, commits: p.commits.totalCount,
  reviews: p.reviews.totalCount, botReviews: p.reviews.nodes.filter((n) => n.author?.__typename === "Bot").length,
  agentCoAuthored: p.commits.nodes.some((n) => AGENT_TRAILER.test(n.commit.messageBody)),
  branch: p.headRefName, paths: p.files?.nodes.map((f) => f.path) ?? [],
}));

// PRs by others that you reviewed: who wrote them (kept locally; the page shows counts only) and your first review.
const reviewed = searchAll(`reviewed-by:${login} -author:${login} is:pr${vis}`, `... on PullRequest { number createdAt repository { nameWithOwner isPrivate }
  author { __typename login } reviews(author: "${login}", first: 1) { nodes { state submittedAt } } }`).map((p) => ({
  repo: p.repository.nameWithOwner, private: p.repository.isPrivate, createdAt: p.createdAt,
  author: p.author?.login ?? null, authorBot: p.author?.__typename === "Bot",
  firstReview: p.reviews.nodes[0] ? { state: p.reviews.nodes[0].state, at: p.reviews.nodes[0].submittedAt } : null,
}));

const c = user.contributionsCollection;

// Commits per day, per repo. A repo returns at most 100 days per query, so ask in chunks of 90 days.
// GitHub lists a private repo here only when it shares that repo's commits with this token; often it does not,
// even for your own, and counts them only in restrictedContributionsCount. privateCommits says which case this is.
const commitsByDay = {};
let privateCommits = 0;
for (let from = Date.parse(w.fromISO), to = Date.parse(w.toISO); from < to; from += 90 * 864e5) {
  const r = gql(`query($login: String!, $from: DateTime!, $to: DateTime!) { user(login: $login) { contributionsCollection(from: $from, to: $to) {
    commitContributionsByRepository(maxRepositories: 100) { repository { isPrivate } contributions(first: 100) { nodes { occurredAt commitCount } } } } } }`,
    { login, from: new Date(from).toISOString(), to: new Date(Math.min(to, from + 90 * 864e5 - 1000)).toISOString() }).user.contributionsCollection;
  for (const x of r.commitContributionsByRepository) if (!(opts["public-only"] && x.repository.isPrivate))
    for (const n of x.contributions.nodes) { const d = n.occurredAt.slice(0, 10); commitsByDay[d] = (commitsByDay[d] || 0) + n.commitCount; if (x.repository.isPrivate) privateCommits += n.commitCount; }
}

// contributionsCollection totals and the calendar include private repos. With --public-only, rebuild them from public commits and PRs.
let pub = null;
if (opts["public-only"]) {
  const calendar = { ...commitsByDay };
  for (const p of prs) { const d = p.createdAt.slice(0, 10); calendar[d] = (calendar[d] || 0) + 1; }
  pub = { commits: Object.values(commitsByDay).reduce((a, b) => a + b, 0), calendar };
}
const result = {
  // viewer: the gh account that collected this. When it is someone else, searches only reach private repos the viewer can read.
  login, viewer, isViewer, name: user.name, accountCreated: user.createdAt, window: { from: w.fromISO, to: w.toISO }, publicOnly: Boolean(opts["public-only"]),
  totals: {
    prs: prs.length,
    merged: prs.filter((p) => p.mergedAt).length,
    commits: pub ? pub.commits : c.totalCommitContributions,
    privateCommits,
    privatePrs: prs.filter((p) => p.private).length,
    // Distinct PRs by others you reviewed. GitHub's review-contribution total is lower and not used: it counts by its own graph rules.
    reviewedPrs: reviewed.length,
    issues: count(`author:${login} is:issue created:${range}${vis}`),
    privateContributions: opts["public-only"] ? 0 : c.restrictedContributionsCount,
    repos: new Set(prs.map((p) => p.repo)).size,
    additions: prs.reduce((a, p) => a + p.additions, 0),
    deletions: prs.reduce((a, p) => a + p.deletions, 0),
  },
  commitsByDay,
  calendar: pub ? Object.fromEntries(c.contributionCalendar.weeks.flatMap((wk) => wk.contributionDays.map((d) => [d.date, pub.calendar[d.date] ?? 0]))) : Object.fromEntries(c.contributionCalendar.weeks.flatMap((wk) => wk.contributionDays.map((d) => [d.date, d.contributionCount]))),
  prs,
  reviewed,
};

const dir = outDir(opts);
writeJSON(path.join(dir, "github.json"), result);
console.log(JSON.stringify({ wrote: path.join(dir, "github.json"), login, totals: result.totals }, null, 2));
