# Insights

`insights.json` is the only thing you write for the page. The template always renders the hero (name, class, level, stat bars), the "Why <class>?" breakdown, the numbers row, the activity heatmap and the footer from `stats.json`. You supply the flavor line and the choice and order of highlight modules.

## Format

```json
{
  "flavor": "You reviewed 412 PRs and merged most of your own within 90 minutes, often after 22:00.",
  "modules": [
    { "type": "agents", "headline": "840 agent sessions and 5,100 prompts" },
    { "type": "selfFix" },
    { "type": "records" },
    { "type": "plotTwists", "items": ["…", "…", "…"] }
  ]
}
```

| Field | Limit | Content |
| --- | --- | --- |
| `flavor` | 200 chars | One plain sentence under your name: the two or three numbers that sum up the year. No metaphor here; the class breakdown already explains the class. |
| `modules` | 4–8 | Types from the table below, in display order. |
| `headline` | 90 chars, optional | Replaces a module's default title. Say what the number counts in plain words ("PRs in 43 repos", not "Loot from 43 repos"). |

The build truncates anything longer, so write to the limit.

## Modules

| type | Shows | Pick when |
| --- | --- | --- |
| `agents` | sessions, prompts, agent hours, peak sessions at once, tokens written, provider split (with each tool's start date), tool calls, permission checks off, models | agent threads are on: always include it |
| `pace` | PRs merged within 5 min and the hour, busiest day, most open at once, never merged, reviewed merges in your repos vs others' | almost always |
| `acts` | the year split where the monthly PR rate changed most, before vs after | the build drops it when the rate never doubled or halved |
| `reviews` | reviews given: people, share for one teammate, approved on first look, speed | the user reviews a lot (Bard, or high WIS) |
| `quests` | share of PRs that trace back to agent sessions on the same branch, the PR that took most sessions | agent threads are on and many PRs link |
| `craft` | features that touched tests, merges co-signed by an agent, PRs editing agent instructions, bot reviews | almost always |
| `selfFix` | % of shipped PRs followed within 3 days by a fix to mostly the same files | always a good story, high or low |
| `records` | biggest PR, most discussed, longest road to merge, biggest deletion | almost always |
| `categories` | split of PR labels | the split is lopsided or surprising |
| `timeline` | PRs (and agent sessions) per month | the year has a clear shape: a ramp, a gap, a spike |
| `week` | grouped bars: commits, PRs opened and agent sessions per day of the week | almost always: everyone has a rhythm, and weekend work is a story |
| `clock` | activity by hour, late-night and weekend merges | late-night or weekend numbers stand out |
| `repos` | top repositories by PR count | work spread across many repos |
| `nemesis` | the file touched by the most PRs | one file dominates |
| `plotTwists` | three short facts, `items` ≤ 160 chars each | you found three surprising facts that no other module already shows |
| `custom` | `title` (40), `value` (16), `text` (200) | one strong number no other module shows |

Modules lay out two per row. `agents`, `pace`, `acts`, `records`, `week` and `plotTwists` always span the row; the rest are half-width and need a half-width partner next to them, or half their row stays empty. `build.mjs` prints a layout warning when one is left alone: add, drop or move a module.

## Deeper look

Pick up to 10 public PRs: the `notable` list in `labels.json` plus the public entries in `stats.json` `records`. For each, read `gh pr view <url> --json body,comments,reviews,mergedAt` (the body's first 2,000 characters are enough). Use what you learn in at most 3 places in your text, such as a plot twist ("the biggest PR of the year was 90k lines of generated code, merged in a day"). Private PRs give you numbers only: `stats.json` already carries them.

## Writing

- Every number you write comes from `stats.json`, `agents.json` or a PR you read. Quote it exactly.
- Agent numbers cover `stats.agents.coverage.from` onward, not the whole year. When that date is weeks after January 1, the page already prints "since <date>" by the agent numbers; don't call them "this year" in your text.
- A rewind for someone else keeps the second person: the page speaks to them. Their private numbers cover only repos the viewer can read, so don't call a private count their total.
- Ground the voice in the RPG frame: quests, party, loot, bosses, slain bugs. One metaphor per sentence, and the plain fact must still read through it: a reader who skips the metaphor knows what was counted.
- Keep private material off the page: no private repo names, PR titles, file paths, or project folder names unless the user chose to show them by name. `build.mjs` blocks the known strings; paraphrases are on you.
- Prefer the computed modules over anecdotes: their numbers are checked. A plot twist must not repeat a number another module on the page shows.
- A plot twist is a fact that contradicts the class, the averages, or the obvious story. "You opened 40 PRs after 22:00" is a twist for a Monk, filler for a Rogue.
