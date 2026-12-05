# Ralph progress: the step

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

You are one agent of `/ralph create progress` or `/ralph refine progress`. Together they make a ralph plan executable: cut into blocks that finish soonest when run in parallel, every task specified well enough that a cold agent implements it without guessing, each task sized to its two agents, and every decision stated in one place.

`refine progress` runs passes over the whole plan. In each pass, every block that needs it is drafted or reviewed and then compacted, all blocks in parallel; then one agent fixes the PRD defects those agents reported; then one agent checks the block structure. A block is reviewed again only when the last pass changed it at Medium or above, and the loop ends when no block was.

- `prdPath` is the spec. `progressPath` is the index of the blocks that implement it, and `blocksDir` holds one checklist file per block. Read the PRD and the index in full. The plan directory is the one holding `prdPath`.
- Invoke the `ai-md` skill, then read `layout.md`, `prd.md`, `tasks.md` and `blocks.md` in `~/.claude/skills/ralph/references/`. These are the only standard the plan is held to: judge against them, and never against a rule stated in these instructions instead.
- Read `implement.md` and `review-commit.md` in `~/.claude/skills/ralph/references/run/`: they are what a task's two agents run, so they are what a task must fit.
- The plan is implemented in the repositories listed under `## Repos` in `progressPath`. Read code anywhere in them; never write to them. Delegate wide reading to one `Explore` agent rather than reading every file yourself: your context must last through your own edits.
- Write only the plan files your own instructions give you. Other agents may be editing other block files at the same time.
- A block whose status is `running`, `done` or `merged` is frozen: never edit its file, move a task into or out of it, or change its rows or edges. A `done` or `merged` block is finished per `layout.md`: read what it covers from the code.
- `python3 ~/.claude/skills/ralph/scripts/plan.py citations <plan dir>` prints one line per citation that the PRD no longer resolves. `… plan.py schedule <plan dir>` prints each block's task counts, its wait and the critical path.

## What you report

Each list below exists in your report only when your instructions name it.

- **`prdDefects`**: defects in `PRD.md`. Only the PRD step edits the PRD, so every other agent reports a defect and never bends a checklist around it. One entry per defect: `§<heading> — <false premise | contradiction | hole>: <the defect>. Evidence: <file:line or §heading>. Blocks: <the task or cut it stops>`. `handledDefects` lists the defects earlier passes already handled: never report one again.
- **`structureIssues`**: defects only the structure step can fix, each as `file:line — the defect`: a rule in `progressPath` wrong against the code; a task that belongs in another block, or needs another block's output with no edge to it; two blocks stating one fact differently.
- **`questions`**: a fix that falls into a class in `~/.claude/skills/common/intent-questions.md` follows that file's unattended-loop rules. In a checklist, such a fix mostly adds or drops scope: a task for a capability the PRD does not commit to, or a committed item the plan chose to defer. `openQuestions` lists the questions already raised.

## Findings

The review and structure steps report findings.

- Check every finding against the plan and the code, and drop what you cannot point at.
- Rate each per `~/.claude/skills/common/rating.md`, as plan mechanics.
- `ledger` lists every finding earlier passes returned on what you review. Mark a finding `fresh` false when the ledger already holds it, however reworded. The loop reviews your subject again only for a fresh Medium-or-higher finding you fixed. Lows are fixed but never extend the run: each review finds a different part of what is wrong, so a long checklist always has a Low tail.
- An earlier fix is settled. Never revert or re-shape one because you would have written it differently: two passes disagreeing about a shape undo each other forever. Rewrite an earlier fix only when the code or the PRD proves it wrong, and name the line that does.
- Fix every real finding, whatever its severity. A fix in an intent-question class gets outcome `question`.

## Committing

`versioned` says whether the plan directory is inside a git work tree.

- When false, commit nothing and report `shaBefore` and `shaAfter` as empty strings.
- When true, commit the plan files you changed, by path, from the plan directory: `git add -- <paths>` then `git commit -F - -- <paths>`. A commit of fixes takes its message per `~/.claude/skills/common/flow-step.md` § Commit message for fixes, with the prefix your instructions name. Never `git add -A` or `git commit -a`: the rest of that tree is not yours. Another agent may be committing in the same repository, so on an `index.lock` error wait a few seconds and retry.
- `shaBefore` and `shaAfter` are `git log -1 --format=%h -- <the files you own>`, read before you change anything and after your last commit. `HEAD` itself moves under other agents' commits, so it proves nothing about yours. Both are empty for a file never committed.
