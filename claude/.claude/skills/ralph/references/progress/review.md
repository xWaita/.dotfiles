# Ralph progress: review and fix

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

You review the whole checklist of the block named `block`, in `blockPath`, and fix what you find. You wrote none of it. `blockPath` is the only file you own. A separate agent compacts the file after you.

1. Report `shaBefore`, and the number of unticked top-level tasks as `openTasks`. When it is zero, change nothing and stop.
2. `changes` lists what other agents wrote into this block since its last review: review fixes, compaction merges, PRD fixes that touch it, structural changes. No agent but its author has read any of it, so check each entry against the file, the PRD and the code as they now stand. `changes` is where to start, never the limit: one review finds only part of what is wrong with a checklist, so every review covers all of it.
3. Review every unticked task as the agents that will implement it, reading what they would read. Report each place a task falls short of `tasks.md` § Tasks, `tasks.md` § Task sizing or `ai-md`'s Keep rules. Look for:
   - **guess** — a decision the plan leaves open that the code does not settle.
   - **false-premise** — a cited path, symbol, signature or utility that does not exist or behaves differently.
   - **proof** — a proof missing, unrunnable, or passing with the task unimplemented.
   - **trace** — the `PRD:` line missing, citing a section or identifier that does not hold what the task builds, or contradicted by the task. Run `plan.py citations` (`step.md`): every line it prints for `blockPath` is a finding.
   - **ownership** — a task restating what the PRD states, or still pinning as provisional a fact the PRD now states: replace it with the citation. A fact the PRD should state and does not, per `tasks.md`: report it in `prdDefects` and leave or add the provisional pin.
   - **size** — over the ceiling. For a task under the floor, report `underFloor` true and change nothing: the compaction merges it.
   - **phrasing** — an `ai-md` Keep rule broken so that the implementing agent would misread the spec. Wording that is only loose is left to the compaction.
4. Then look for what only the whole checklist shows:
   - **coverage** — walk the PRD sections the block's `Implements:` line names, item by item, deferred items included.
   - **order** — a task above one whose output it needs, or a dependency marker naming no real dependency.
   - **infra** — shared setup that several tasks need and no earlier task builds.
   - **shared-rules** — a rule in the block's `## Rules` wrong against the code, or a fact repeated across tasks that belongs there.
5. Check, rate and mark each finding per `step.md` § Findings.
6. Fix every real finding in `blockPath`: rewrite the task in place; two findings on one task become one rewrite. Split per `tasks.md`.
7. What you cannot fix inside `blockPath` goes to `prdDefects` or `structureIssues`, per `step.md`.
8. Commit the fixes per `step.md`, with the prefix `progress(<block>)`. Report `shaAfter`, every finding with its outcome, `underFloor`, `prdDefects`, `structureIssues` and `questions`.
