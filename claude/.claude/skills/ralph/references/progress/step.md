# Ralph progress: the step

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

You are one agent of `/ralph create progress` or `/ralph refine progress`. Together they make a ralph plan executable: cut into blocks that finish soonest when run in parallel, every task specified well enough that a cold agent implements it without guessing, each task sized to the agent that implements it, and every decision stated in one place.

`refine progress` runs passes over the whole plan. Each pass has five steps, in this order:

1. `progress-cut` — one agent alone creates the index when the plan has none, and otherwise works toward the best block split.
2. `progress-review` — one agent alone checks the blocks against the index, the spec and each other.
3. `block-review` — every block that needs it is drafted or reviewed, all blocks in parallel.
4. `spec-apply` — one agent alone fixes the spec defects the other steps reported.
5. `progress-compact` — one agent alone tightens what the pass changed and commits the pass.

A block is reviewed again only when a step changed it at Medium or above or `progress-cut` re-cut it. The loop ends when no block is owed a review and no step has anything left to check. `create progress` runs the first two steps and the last, once.

- `specPath` is the spec. `progressPath` is the index of the blocks that implement it, and `blocksDir` holds one checklist file per block. Read the spec and the index in full. The plan directory is the one holding `specPath`.
- Invoke the `ai-md` skill, then read `layout.md`, `spec.md`, `tasks.md` and `blocks.md` in `~/.claude/skills/ralph/references/`. These are the only standard the plan is held to: judge against them, and never against a rule stated in these instructions instead.
- The plan is implemented in the repositories listed under `## Repos` in `progressPath`. Read code anywhere in them; never write to them. Delegate wide reading to one `Explore` agent rather than reading every file yourself: your context must last through your own edits.
- Write only the plan files your own instructions give you. Other agents may be editing other block files at the same time.
- Never run a git command that changes the index or the work tree (`add`, `commit`, `stash`, `checkout`, `restore`, `reset`). The one exception is `progress-compact`, which adds and commits the plan directory at the end of each pass. Until then the uncommitted edits in the plan files are the pass's work, and one such command would destroy it.
- When the file you are to write already holds part of your own step's work, an earlier attempt at your step died: build on that work rather than rewriting it.
- A block whose status is `running` or `done` is frozen: never edit its file, move a task into or out of it, or change its rows or edges. A `done` block is finished per `layout.md`: read what it covers from the code.
- `python3 ~/.claude/skills/ralph/scripts/plan.py citations <plan dir>` prints one line per citation that the spec no longer resolves. `… plan.py size <plan dir>` prints one line per unticked task over the word budget of `tasks.md` § Tasks. `… plan.py schedule <plan dir>` prints each block's task counts, its wait and the critical path. Take every count of top-level tasks you report from the `tasks` that `schedule` prints: the loop compares the counts that different agents report.

## What you report

If you conclude you must not do the work, report `blocked` true with the reason in `note` and stop. Never report work you did not do: filling the other fields with plausible values makes the loop record a step that never happened.

Each list below exists in your report only when your instructions name it.

- **`specDefects`**: defects in `SPEC.md`. Only `spec-apply` edits the spec, so every other agent reports a defect and never bends a checklist around it. One entry per defect: `§<heading> — <false premise | contradiction | hole>: <the defect>. Evidence: <file:line or §heading>. Blocks: <the task or cut it stops>`. `handledDefects` lists the defects earlier passes already handled: never report one again.
- **`progressIssues`**: defects only `progress-review` can fix, each as `file:line — the defect`: a rule in `progressPath` wrong against the code; a task that belongs in another block, or needs another block's output with no edge to it; two blocks stating one fact differently.
- **`questions`**: a fix that falls into a class in `~/.claude/skills/common/intent-questions.md` follows that file's unattended-loop rules. In a checklist, such a fix mostly adds or drops scope: a task for a capability the spec does not commit to, or a committed item the plan chose to defer. `openQuestions` lists the questions already raised.

## Findings

`progress-cut`, `progress-review` and `block-review` report findings.

- Check every finding against the plan and the code, and drop what you cannot point at. For a finding about what the implementing agent would decide, what you point at is the wrong choice: name it, what in the task, the spec or the code leads to it, and whether the task's proof fails on it. Drop the finding when you cannot name one.
- Rate each per `~/.claude/skills/common/rating.md`, as plan mechanics. Report `impact`, `exposure` and that `consequence` with the finding. `severity` is what the matrix gives for the two ratings, never a level chosen first.
- `ledger` lists every finding earlier passes returned on what you review. Mark a finding `fresh` false when the ledger already holds it, however reworded. The loop reviews your subject again only for a fresh Medium-or-higher finding you fixed. A Low never extends the run: each review finds a different part of what is wrong, so a long checklist always has a Low tail.
- An earlier fix is settled. Never revert or re-shape one because you would have written it differently: two passes disagreeing about a shape undo each other forever. Rewrite an earlier fix only when the code or the spec proves it wrong, and name the line that does. Deleting text that `tasks.md` § Tasks keeps out of a task is no such rewrite, whichever pass wrote it.
- Fix every real finding, with one exception: a Low whose fix would add text to a task or to a `## Rules` section is no finding, so drop it unreported. By its own rating the implementing agent would likely decide it right, and `tasks.md` § Tasks leaves it to that agent. A Low that deletes text or corrects something false (a path, a symbol, a citation, a proof, an order) is fixed.
- A fix in an intent-question class gets outcome `question`.
