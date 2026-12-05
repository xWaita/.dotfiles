# Ralph progress: orchestrate

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

The main session's instructions for `/ralph create progress` and `/ralph refine progress`: make a plan's `PROGRESS.md` and block files well-cut, well-specified and well-sized for implementing its `PRD.md`.

The agents write `PRD.md`, `PROGRESS.md` and the block files as `references/layout.md` § Write ownership allows, and never touch code.

## 1. Resolve

- The plan directory comes from `SKILL.md` § Plan resolution. `PRD.md` must sit directly inside it; when it does not, name the path you looked for and stop.
- A pre-block `PROGRESS.md` is converted first, per `references/layout.md` § Other shapes.
- `versioned` is whether `git -C <plan dir> rev-parse --is-inside-work-tree` succeeds. When it does, `git check-ignore -q <plan dir>` must fail (not ignored), or nothing could be committed: say so and stop.
- Which verb:
  - `create progress`: when `PROGRESS.md` already exists, say so, point at `refine progress` and stop. Otherwise do § 3 and stop there, so the user can edit the structure by hand before refining it.
  - `refine progress`: when `PROGRESS.md` does not exist, do § 3 and carry straight on to § 4 without waiting for the user. Otherwise start at § 4.
- `maxPasses` is 100, or the number of passes the request names. It is a guard against a runaway loop, not a target.
- `only` is the blocks the request names, else empty. When blocks are named, the first pass reviews only those and the set of blocks is not changed. A block with no tasks is drafted whether named or not.
- For § 3: `settings` is whatever the request says about `PROGRESS.md`'s frontmatter keys ("split", "no MRs", "at most two at a time"), as `key: value` pairs. `repoHint` is the repository the request names, else `git rev-parse --show-toplevel` of the working directory, else empty.

Read nothing else yourself — not the PRD, not the code, not the block files. Every agent that needs them reads them in its own context, which keeps this session's small.

## 2. Preconditions

Stop and tell the user when any fails:

- No block workflow of `/ralph run` is live on this plan. Blocks marked `running`, `done` or `merged` are left untouched; a named block must be none of these.
- The plan directory is readable and writable from this session. Outside the working directory, add it with `/add-dir`.
- Versioned: `git status --porcelain -- <plan dir>` is empty. Otherwise ask whether the edits are the user's or an interrupted run of this loop, saying that this run's commit absorbs them either way. "Interrupted" means proceed. The rest of that tree may be dirty: commits name the plan directory by path.

## 3. Create

Start one agent with the Agent tool, outside any workflow, with this prompt and every path absolute:

```
Read these files in order and follow them together as your instructions:
- ~/.claude/skills/ralph/references/progress/step.md
- ~/.claude/skills/ralph/references/progress/create.md

Parameters:
- prdPath: <plan dir>/PRD.md
- progressPath: <plan dir>/PROGRESS.md
- blocksDir: <plan dir>/blocks
- repoHint: <repoHint>
- settings: <settings>
```

Show the user its report: the blocks with their estimated tasks and summaries, the dependency diagram from `PROGRESS.md`, and the critical path. Under `create progress`, also relay its PRD defects and questions. Under `refine progress`, pass its PRD defects to § 4 as `prdDefects` and hold its questions for § 5.

Commit the cut per § 6, filling this message from the report:

```
progress: cut cart-checkout into 3 blocks

- Blocks: api (~14 tasks), web (~12 tasks), sync (~11 tasks)
- Critical path: api → sync, ~25 tasks
- PRD defects: 2; questions: 1
```

## 4. Run the loop

Run `python3 scripts/plan.py schedule <plan dir>` from this skill's directory. Each entry of its `blocks` gives the `name`, `status` and `tasks` that the loop takes.

Workflow rejects a `scriptPath` outside the working directory, so read `scripts/progress.js` from this skill's directory and pass its text as `script`, with `args`:

```json
{"prdPath": "<plan dir>/PRD.md", "progressPath": "<plan dir>/PROGRESS.md", "blocksDir": "<plan dir>/blocks", "blocks": [{"name": "cart", "status": "todo", "tasks": 0}], "only": [], "maxPasses": 100, "prdDefects": []}
```

All paths absolute. The loop runs passes over the whole plan. Each pass has four steps:

- **Review**, one agent per block, all blocks in parallel. A block with no tasks is drafted, and reviewed by another agent in the next pass. Any other block is reviewed in full and fixed.
- **Compact**, a fresh agent per block the review edited, started as soon as that block's review returns. It never sends a block back for review.
- **PRD**, one agent alone, when a PRD defect is pending: it fixes the mechanical ones and turns the rest into questions.
- **Structure**, one agent alone, in the first pass and in every later pass that changed a block at Medium or above or reported a structural issue: it checks the cut as a schedule, edges, coverage and the interfaces between blocks, and returns the block list the next pass works from. It may change the set of blocks only in the first pass of a run that names no blocks.

A block is reviewed again only when the last pass changed it at Medium or above: its own review's fresh fixes, a PRD fix that touches it, or a structural change. The loop ends when no block qualifies and no PRD defect is pending.

Agent instructions are `references/progress/draft.md`, `review.md`, `compact.md`, `prd.md` and `structure.md`, each read after `references/progress/step.md`; edit those to change agent behavior. The standard they enforce is `ai-md`, `references/layout.md`, `references/prd.md`, `references/blocks.md` and `references/tasks.md`; edit those to change what "well-cut", "well-specified" and "well-sized" mean. After changing `scripts/progress.js`, run `node scripts/progress.test.mjs` from this skill's directory: it runs the loop against canned agent results.

Each pass logs its questions, PRD fixes and structural changes when it ends. Relay a question to the user when they ask how the run is going; never stop the run for one.

## 5. On return

The run returns `{stopReason, commitMessage, passes, blocks, questions, prdFixes, structural, flagged}`. `passes` and `blocks` hold counts only. Report:

1. The stop reason.
   - `converged` — the plan is ready for `/ralph run` once the questions below are settled; with none, it is ready now.
   - `cap` — the loop reached `maxPasses`, or the Workflow tool's limit on agents per run. The last passes' counts show which blocks were still changing; rerun to continue.
   - `blocked: …` — relay the agent's reason.
2. One line per pass: blocks drafted, blocks reviewed, fresh Medium+ fixes, compactions, PRD fixes, structural changes, questions.
3. One line per block: tasks, drafts, reviews, fixes, fresh Medium+ fixes, compactions.
4. In full, deduplicated, what the user must act on:
   - **Questions** (`questions`, plus those held from § 3): decisions the loop would not make. After settling them, by hand or with `/ralph change`, rerun `refine progress` naming the blocks the answers touch.
   - **PRD fixes** (`prdFixes`): every edit the loop made to the spec, with what it said before, what it says now and the evidence. Each is the user's to overrule.
   - **Structural changes** (`structural`): what changed in the cut, the edges and between blocks.
   - **Flagged** (`flagged`): passages compaction was unsure about and kept.
5. The output of `python3 scripts/plan.py citations <plan dir>` when it prints anything, then the schedule from `python3 scripts/plan.py schedule <plan dir>`: blocks with their task counts, and the critical path.

When the stop reason is `converged` or `cap`, commit per § 6 with `commitMessage` unchanged: the script builds it from its own counts, as a subject naming the stop reason and the passes, six lines of totals and one line per unfrozen block.

When the workflow errors, or its stop reason is `blocked` on a step that `failed`, an agent died. The usual cause is a usage limit that Claude Code did not wait out; it waits only in an interactive terminal session (Claude Code workflows doc, "When a run hits your usage limit").

- Leave the plan files alone and relaunch once. When the failure notice carries a `<recovery>` call (`scriptPath` plus `resumeFromRunId`), use it: it replays the finished steps and keeps the ledgers. Otherwise run the loop again from § 4. Either way the relaunched step carries the unfinished edits forward.
- Report a second failure at the same step instead of relaunching again.

A run that ends `blocked` or in an error commits nothing: say that the plan directory holds the run's uncommitted work, which the next run's commit takes.

## 6. Commits

On a versioned plan, either verb is the user's request to commit the plan directory, by path. This session makes one commit when the plan is cut (§ 3) and one when the loop returns (§ 5); no agent commits.

- Commit only a versioned plan, and only when `git status --porcelain -- <plan dir>` prints something.
- `git -C <plan dir> add -- <plan dir>`, then `git -C <plan dir> commit -F - -- <plan dir>` with the message on stdin, so the body keeps one line per entry.
- The cut message (§ 3) and the refine message (§ 5) each have a fixed shape with every line present, zeros included, so the history can be grepped and compared across runs. They override any body-length budget in a `CLAUDE.md`, because the body is the run's only record in the history.
