// Rule labels shared by classify.mjs (labels PRs) and discover.mjs (sizes the model's share before anything is fetched).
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
