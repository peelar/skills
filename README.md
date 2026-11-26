# Skills

My collection of agent skills.

## [Rewind](skills/rewind/SKILL.md)

<img src="assets/rewind.jpg" alt="A rewind page: name, class and level, a one-line summary of the year, and the class card with six stat bars" width="640">

```bash
npx skills add peelar/skills --skill rewind
```

Your coding year as an RPG character sheet. Rewind reads your GitHub activity and your local agent threads (Claude Code, Codex, T3 Code) since January 1, labels your PRs, and assigns one of eight classes: Barbarian, Wizard, Monk, Paladin, Bard, Ranger, Rogue or Necromancer. It builds a self-contained page with your character card, the year in numbers, an activity heatmap and a few highlights, plus a share card and an optional 30-second video.



```text
/rewind
```

Agent threads are read as metadata only (timestamps, folder, branch, model, token counts, tool names and permission mode), never message text. Private repositories appear as counts only by default; you can also leave them out or show them by name.

## [Borg](skills/borg/SKILL.md)

```bash
npx skills add peelar/skills --skill borg
```

Ever wondered what a particular developer would say about your PR?

Borg studies their GitHub PRs, reviews, comments, and issues to learn what they care about and how they give feedback. It creates a skill that mimics their review style, grounded in examples of their actual work.

```text
/borg octocat owner/repo
```

Then use the generated skill to preview their likely feedback:

```text
/borg-octocat-review Review my changes
```

You can also discuss a design through their perspective. Each profile includes a preference log with links to the original evidence—it's an informed prediction, not their actual review.

## [Audit state machines](skills/audit-state-machines/SKILL.md)

```bash
npx skills add peelar/skills --skill audit-state-machines
```

Finds the lifecycles a codebase never names: state spread across flags, nullable timestamps, locks, record presence and sibling `useState` calls, with every write and check scattered around it.

For each one, it assembles the pieces into a state machine and charts it with the statechart skill, checking the product's rules against the model. It confirms the bugs this causes and sketches the explicit machine in a short snippet. Machines are split into frontend, backend and split (a page that mirrors a backend record), then ranked by severity and by how much making them explicit cleans up.

```text
/audit-state-machines apps/api
```
