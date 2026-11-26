---
name: rewind
description: Year-in-review for a developer. Reads your GitHub activity and local agent threads (Claude Code, Codex, T3 Code) since January 1, or another GitHub user's activity, assigns an RPG class, and builds a self-contained rewind.html with an optional matching video.
disable-model-invocation: true
---

# Rewind

Build the user's year-in-review: one page, the same design for everyone, filled with their numbers and a few lines of your writing. Scripts do all collecting and counting; you orchestrate, label what the rules could not, and write the insight slots.

All scripts live in `scripts/`, need Node ≥ 22.15 and nothing else, and write to `~/.rewind/<year>/` (override with `--out`). Pass the same `--year` / `--out` to every script. Run them from this skill's directory.

The rewind is for the logged-in `gh` user unless the user names someone else (`/rewind <login>`, "build one for my colleague X"). Then pass `--login <login>` to every script too: the folder becomes `~/.rewind/<year>-<login>/`, so it never mixes with the user's own. The steps below call this *a rewind for someone else*.

## 1. Look around

Run `node scripts/discover.mjs [--login <login>]`. It is read-only and quick. It reports whose rewind it is (`login`), the logged-in account (`viewer`), the PR count and how many of those are private, which agent tools have history and where, whether Chrome, ffmpeg and the video dependencies are present, and a token estimate.

For each agent tool, `records` counts raw files or threads and `since` is the oldest one. `agents.mjs` later merges T3 threads with the sessions they drive and sets subagents apart, so the page's session count is lower. Tools prune old history, so `since` is often months after January 1. The estimate runs the labelling rules on PR titles; rules on file paths run later in `classify.mjs prepare`, so the real share for the model is the same or lower.

If `gh` is missing or logged out, ask the user to run `gh auth login`; nothing else can start without it. If Node is too old, say which version is needed.

For a rewind for someone else, discovery skips agent tools (`agentsSkipped`): local history belongs to the person at this machine. Their private PRs are only those in repos the viewer can read.

## 2. Plan card

Show one short summary of what discovery found (one line per source with its record count and `since` date, plus the estimate), then ask the questions below in one go. This is the only time you ask anything.

Ask each as a plain question with its options worded as below: what the user gets and what it costs or reveals. Put the recommended option first. Use your question tool when you have one (the four questions fit one call); otherwise a numbered list and wait for the reply. When the tool cannot pre-tick a multi-select option, start that option's description with "(Recommended)" and treat no selection as the defaults.

| Question | Options (recommended first) | Then |
| --- | --- | --- |
| Do you also want a 30-second vertical video of your rewind? | **No**: page only. **Yes**: when `remotionReady` is false, say "this installs Remotion and its bundled ffmpeg (about 200 MB) in the skill's `video/` folder, once"; when true, say "takes about 2 minutes to render". | Yes runs step 8. |
| How should your private repositories appear? | **As counts only**: they add to your totals, class and heatmap, but no repo name, PR title or file path from them appears anywhere. **Not at all**: public work only. **By name**: private repos, PR titles and file paths appear like public ones; only for a page you keep to yourself. | Not at all passes `--public-only` to `github.mjs`; by name passes `--show-private` to `score.mjs`. |
| Include your agent sessions (Claude Code, Codex, T3 Code)? Ask only when discovery found any. | **Yes**: adds session, prompt and token counts; only timestamps, models and token counts are read, never what you wrote. **No**: GitHub only. | Yes runs `agents.mjs`; No passes `--no-agents` to `build.mjs`. |
| What may the page show by name? (multi-select) | **PR titles** (ticked): e.g. your biggest PR by name; only from repos the page may name. **My local project folder names** (unticked): next to agent session counts; folder names can reveal private projects. | Unticked titles pass `--hide-titles`; ticked folders pass `--show-projects`, both to `build.mjs`. |

Put the year (default: current, Jan 1 to today), the timezone (discovery's `timezone`) and the token estimate on the card as plain lines. Hours and weekdays, and so late-night and weekend merges, use that timezone; when the user names another, pass `--tz <IANA zone>` to `score.mjs`. Then run every remaining step without stopping.

For a rewind for someone else, open the card with whose rewind it is and that it is built from what the viewer's account can see. Drop the agent-sessions question, the **By name** option and the project-folder option: none of them is yours to give. `score.mjs` refuses `--show-private` for someone else. Ask in the question wording about "their" repositories and PR titles.

## 3. Collect

Run in parallel:

- `node scripts/github.mjs [--public-only]`: about a minute per 350 PRs.
- `node scripts/agents.mjs` when agent threads are on. Never for a rewind for someone else. Reads metadata only (timestamps, folder, branch, model, token counts, tool names and permission mode), never message text.
- When video is on and `remotionReady` is false: `pnpm install --ignore-workspace` (or `npm install`) in `video/`, in the background.

## 4. Label PRs

1. `node scripts/classify.mjs prepare`. Rules label conventional-commit titles, reverts, dependency bumps and path-only PRs; the rest land in `batches/NNN.json` (≤ 100 PRs each, capped at 1,500 PRs by sampling).
2. For each batch, dispatch one subagent on the cheapest model you have (Haiku in Claude Code, a mini model in Codex), all at once, with this brief: *Follow `references/classify.md` exactly. Batch: `<out>/batches/NNN.json`. Write: `<out>/labels/NNN.json`.* With no subagents available, label the batches yourself in the same format.
3. `node scripts/classify.mjs merge`. Every PR has a label when it reports `labelled` equal to the PR total.

Batch files hold private PR titles. They stay on disk and in the labelling subagents; they never go into anything you write, unless the user chose private repos by name.

## 5. Score

`node scripts/score.mjs [--show-private] [--tz <zone>]`. It computes the class (primary and secondary), level, six stat bars, the self-fix rate, records, repos, the heatmap and timing in `stats.json`. The class comes from the formula, never from you.

## 6. Write the insights

Read `stats.json` and the `notable` list from `labels.json` (`node -e 'console.log(JSON.stringify(require("<out>/labels.json").notable))'`). Both hold public names only, unless the user chose private repos by name: then `stats.json` names them too. Then follow [`references/insights.md`](references/insights.md) to pick modules, take a deeper look at up to 10 public PRs, and write `insights.json`.

## 7. Build and check

1. `node scripts/build.mjs [--hide-titles] [--show-projects] [--no-agents]`. A rewind for someone else always passes `--no-agents`; `score.mjs` and `build.mjs` also ignore any `agents.json` in its folder. It reads the private-repo choice from `stats.json`. Exit code 2 lists private repo names, private PR titles or hidden project names that reached the page or your text (checked before long text is cut to length): rewrite `insights.json` and build again. A privacy warning lists dictionary words in your text that are also private repo names; reword any that refer to the repo.
2. `node scripts/render.mjs` (hero) and `node scripts/render.mjs --full` (whole page) screenshot it with local Chrome. Look at both: every module renders, nothing overlaps, no text overflows. Fix `insights.json` when copy is the cause; report a template bug when it is not.
3. Open `rewind.html` for the user (`open` on macOS, `xdg-open` on Linux).

## 8. Video (when chosen)

Follow [`references/video.md`](references/video.md).

## 9. Report

Reply with: the class line (e.g. *Wizard / Monk, level 24*), the hero screenshot inline, links to `rewind.html`, `rewind-full.png` (and `rewind.mp4`), and one cost line: PRs labelled by rules vs. model, batches dispatched, subagent tokens if your harness reported them. Mention the share-card button on the page: it downloads a 1080×1920 PNG.
