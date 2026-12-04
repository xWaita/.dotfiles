# Review flow: tidy, plan target

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

- Read `~/.claude/skills/ralph/references/compact.md` and follow it on the plan files in `target`. Compact the whole plan every round.
- Change wording and placement only, never what the plan specifies. Every round's fixes leave text beside what they replaced; consolidating that is your job, while a change to a signature, behavior, invariant or task scope belongs to the other steps.
- When cutting a passage might lose a fact, keep it and flag it instead.
- Report the changes grouped by compaction pass.
- Commit message example: `tidy: merge the cart block's setup tasks`.
