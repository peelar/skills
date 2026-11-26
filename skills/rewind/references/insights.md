# Insights

`insights.json` is the only thing you write for the page. The template always renders the hero (class, level, stat bars), the numbers row, the activity heatmap and the footer from `stats.json`. You supply the epithet, the flavor line, and the choice and order of highlight modules.

## Format

```json
{
  "epithet": "Reviews first, ships second, deletes everything.",
  "flavor": "496 reviews and 75 docs PRs make the bard; the necromancer shows in PRs that delete twice what they add.",
  "modules": [
    { "type": "agents", "headline": "A party of agents, 840 quests deep" },
    { "type": "selfFix" },
    { "type": "records" },
    { "type": "plotTwists", "items": ["…", "…", "…"] }
  ]
}
```

| Field | Limit | Content |
| --- | --- | --- |
| `epithet` | 48 chars | A title for the character, read straight after the class name. |
| `flavor` | 240 chars | Why this class: the two or three numbers that earned it. |
| `modules` | 3–6 | Types from the table below, in display order. |
| `headline` | 90 chars, optional | Replaces a module's default title. Say what the number counts in plain words ("PRs in 43 repos", not "Loot from 43 repos"). |

The build truncates anything longer, so write to the limit.

## Modules

| type | Shows | Pick when |
| --- | --- | --- |
| `agents` | sessions, prompts, tokens, subagents, provider split, longest session | agent threads are on: always include it |
| `selfFix` | % of shipped PRs followed within 3 days by a fix to mostly the same files | always a good story, high or low |
| `records` | biggest PR, most discussed, longest road to merge, biggest deletion | almost always |
| `categories` | split of PR labels | the split is lopsided or surprising |
| `timeline` | PRs (and agent sessions) per month | the year has a clear shape: a ramp, a gap, a spike |
| `clock` | activity by hour, late-night and weekend merges | late-night or weekend numbers stand out |
| `repos` | top repositories by PR count | work spread across many repos |
| `nemesis` | the file touched by the most PRs | one file dominates |
| `plotTwists` | three short facts, `items` ≤ 160 chars each | you found three genuinely surprising facts |
| `custom` | `title` (40), `value` (16), `text` (200) | one strong number no other module shows |

Modules lay out two per row; a half-width module left without a partner spans the row. `agents`, `records` and `plotTwists` always span the row.

## Deeper look

Pick up to 10 public PRs: the `notable` list in `labels.json` plus the public entries in `stats.json` `records`. For each, read `gh pr view <url> --json body,comments,reviews,mergedAt` (the body's first 2,000 characters are enough). Use what you learn in at most 3 places in your text, such as a plot twist ("the biggest PR of the year was 90k lines of generated code, merged in a day"). Private PRs give you numbers only: `stats.json` already carries them.

## Writing

- Every number you write comes from `stats.json`, `agents.json` or a PR you read. Quote it exactly.
- Ground the voice in the RPG frame: quests, party, loot, bosses, slain bugs. One metaphor per sentence, and the plain fact must still read through it: a reader who skips the metaphor knows what was counted.
- Keep private material off the page: no private repo names, PR titles, file paths, or project folder names unless the user chose to show them by name. `build.mjs` blocks the known strings; paraphrases are on you.
- A plot twist is a fact that contradicts the class, the averages, or the obvious story. "You opened 40 PRs after 22:00" is a twist for a Monk, filler for a Rogue.
