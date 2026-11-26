#!/usr/bin/env node
// PR classification in two passes so the model only sees PRs the rules cannot place.
//   node classify.mjs prepare [--out dir] [--cap 1500] [--batch 100]
//     Rule-labels what it can, writes the rest to <out>/batches/NNN.json for cheap-model subagents.
//   node classify.mjs merge [--out dir]
//     Reads <out>/labels/NNN.json written by the subagents and writes <out>/labels.json.
import fs from "node:fs";
import path from "node:path";
import { args, outDir, readJSON, writeJSON, countBy, modelTokens } from "./lib.mjs";

export const CATEGORIES = ["feature", "bugfix", "hotfix", "refactor", "perf", "security", "docs", "test", "infra", "deps", "revert", "release", "chore"];

const opts = args();
const dir = outDir(opts);
const cmd = opts._[0];

const lock = /(^|\/)(pnpm-lock\.yaml|package-lock\.json|yarn\.lock|poetry\.lock|uv\.lock|Cargo\.lock|go\.sum|package\.json|\.changeset\/.*)$/;
const docsPath = /(^|\/)(docs?\/|README|CHANGELOG|.*\.mdx?$)/i;
const infraPath = /(^|\/)(\.github\/|Dockerfile|docker-compose|\.circleci\/|terraform\/|infra\/|.*\.tf$|turbo\.json|vercel\.json)/;
const testPath = /(\.test\.|\.spec\.|__tests__\/|(^|\/)tests?\/|e2e\/)/;
const SECURITY = /\b(security|cve-\d|xss|csrf|ssrf|vulnerab|exploit|sanitiz|injection|secret leak|auth bypass|permission check|hmac|signature verif)/i;

/** Rule labels. Returns null when a model should decide. */
export function ruleLabel(p) {
  const t = p.title.trim();
  const labels = p.labels.map((l) => l.toLowerCase());
  const all = (re) => p.paths.length > 0 && p.paths.every((f) => re.test(f));
  if (/^revert\b/i.test(t)) return "revert";
  if (/^(chore\(release\)|release|version packages|\[release\])/i.test(t)) return "release";
  if (labels.includes("dependencies") || /^(chore\(deps|build\(deps|fix\(deps)|^(bump|update) (dependency|[@\w/.-]+ (from|to) )/i.test(t) || all(lock)) return "deps";
  if (SECURITY.test(t) || labels.some((l) => l.includes("security"))) return "security";
  if (/\bhotfix\b/i.test(t) || labels.includes("hotfix")) return "hotfix";
  // Leading tags such as "[migration] fix: …" or "[WIP] feat(x): …" come before the conventional-commit prefix.
  const cc = t.replace(/^(\[[^\]]*\]\s*)+/, "").match(/^(\w+)(\([^)]*\))?!?:/)?.[1]?.toLowerCase();
  const map = { feat: "feature", feature: "feature", fix: "bugfix", bugfix: "bugfix", refactor: "refactor", perf: "perf", docs: "docs", doc: "docs", test: "test", tests: "test", ci: "infra", build: "infra", chore: "chore" };
  if (cc && map[cc]) return map[cc];
  if (labels.includes("bug")) return "bugfix";
  if (all(docsPath)) return "docs";
  if (all(infraPath)) return "infra";
  if (all(testPath)) return "test";
  return null;
}

if (cmd === "prepare") {
  const gh = readJSON(path.join(dir, "github.json"));
  if (!gh) throw new Error(`Run github.mjs first: ${dir}/github.json missing`);
  const cap = Number(opts.cap ?? 1500), size = Number(opts.batch ?? 100);
  const ruled = {}, rest = [];
  for (const p of gh.prs) { const l = ruleLabel(p); if (l) ruled[p.id] = { category: l, by: "rule" }; else rest.push(p); }
  // Deterministic sample when over the cap: keep every k-th PR in date order.
  const step = Math.max(1, Math.ceil(rest.length / cap));
  const picked = rest.filter((_, i) => i % step === 0);
  fs.rmSync(path.join(dir, "batches"), { recursive: true, force: true });
  const batches = [];
  for (let i = 0; i < picked.length; i += size) {
    const name = String(batches.length + 1).padStart(3, "0");
    const items = picked.slice(i, i + size).map((p) => ({
      id: p.id, title: p.title, labels: p.labels, paths: p.paths.slice(0, 12), more: Math.max(0, p.changedFiles - 12),
      add: p.additions, del: p.deletions, public: !p.private,
    }));
    writeJSON(path.join(dir, "batches", `${name}.json`), items);
    batches.push(name);
  }
  writeJSON(path.join(dir, "rule-labels.json"), ruled);
  console.log(JSON.stringify({
    total: gh.prs.length, ruleLabelled: Object.keys(ruled).length, forModel: picked.length, sampledOut: rest.length - picked.length,
    batches: batches.length, batchDir: path.join(dir, "batches"), labelDir: path.join(dir, "labels"),
    estimatedModelTokens: modelTokens(picked.length, batches.length),
  }, null, 2));
} else if (cmd === "merge") {
  const ruled = readJSON(path.join(dir, "rule-labels.json"), {});
  const out = { ...ruled }, notable = [];
  const ldir = path.join(dir, "labels");
  for (const f of fs.existsSync(ldir) ? fs.readdirSync(ldir).filter((f) => f.endsWith(".json")) : []) {
    for (const r of readJSON(path.join(ldir, f), [])) {
      if (!CATEGORIES.includes(r.category)) continue;
      out[r.id] = { category: r.category, by: "model" };
      if (r.notable) notable.push({ id: r.id, why: String(r.why ?? "").slice(0, 120) });
    }
  }
  writeJSON(path.join(dir, "labels.json"), { labels: out, notable });
  console.log(JSON.stringify({ labelled: Object.keys(out).length, byCategory: countBy(Object.values(out), (l) => l.category), notable: notable.length }, null, 2));
} else {
  console.error("usage: classify.mjs prepare|merge [--out dir]");
  process.exit(1);
}
