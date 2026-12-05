# Ralph progress: orchestrate

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

The main session's instructions for `/ralph create progress` and `/ralph refine progress`: make a plan's `PROGRESS.md` and block files well-cut, well-specified and well-sized for implementing its `SPEC.md`.

The agents write `SPEC.md`, `PROGRESS.md` and the block files as `references/layout.md` § Write ownership allows, and never touch code.

## 1. Resolve

- The plan directory comes from `SKILL.md` § Plan resolution. `SPEC.md` must sit directly inside it; when it does not, name the path you looked for and stop.
- A pre-block `PROGRESS.md` is converted first, per `references/layout.md` § Other shapes.
- `versioned` is whether `git -C <plan dir> rev-parse --is-inside-work-tree` succeeds. When it does, `git check-ignore -q <plan dir>` must fail (not ignored), or nothing could be committed: say so and stop.
- Which verb:
  - `create progress`: when `PROGRESS.md` already exists, say so, point at `refine progress` and stop. Otherwise run the loop with `cutOnly` true: it cuts the plan into blocks, checks the new index and stops, so the user can edit the structure by hand before refining it.
  - `refine progress`: run the loop with `cutOnly` false. When `PROGRESS.md` does not exist, the first pass creates it.
- `maxPasses` is 100, or the number of passes the request names. It is a guard against a runaway loop, not a target.
- `only` is the blocks the request names, else empty. When blocks are named, the first pass reviews only those. A block with no tasks is drafted whether named or not. Naming blocks needs an existing `PROGRESS.md`: without one, say so and stop.
- For a plan with no `PROGRESS.md`: `settings` is whatever the request says about `PROGRESS.md`'s frontmatter keys ("review every task", "no MRs", "at most two at a time"), as `key: value` pairs. `repoHint` is the repository the request names, else `git rev-parse --show-toplevel` of the working directory, else empty.

Read nothing else yourself — not the spec, not the code, not the block files. Every agent that needs them reads them in its own context, which keeps this session's small.

## 2. Preconditions

Stop and tell the user when any fails:

- No block workflow of `/ralph run` is live on this plan. Blocks marked `running`, `done` or `merged` are left untouched; a named block must be none of these.
- The plan directory is readable and writable from this session. Outside the working directory, add it with `/add-dir`.
- Versioned: `git status --porcelain -- <plan dir>` is empty. Otherwise ask whether the edits are the user's or an interrupted run of this loop, saying that this run's commit absorbs them either way. "Interrupted" means proceed. The rest of that tree may be dirty: commits name the plan directory by path.

## 3. Run the loop

`blocks` is empty when `PROGRESS.md` does not exist. Otherwise run `python3 scripts/plan.py schedule <plan dir>` from this skill's directory: each entry of its `blocks` gives the `name`, `status` and `tasks` that the loop takes.

Workflow rejects a `scriptPath` outside the working directory, so read `scripts/progress.js` from this skill's directory and pass its text as `script`, with `args`:

```json
{"specPath": "<plan dir>/SPEC.md", "progressPath": "<plan dir>/PROGRESS.md", "blocksDir": "<plan dir>/blocks", "blocks": [{"name": "cart", "status": "todo", "tasks": 0}], "only": [], "maxPasses": 100, "cutOnly": false, "repoHint": "", "settings": ""}
```

All paths absolute. The loop runs passes over the whole plan. Each pass has five steps, in this order:

- **progress-cut**, one agent alone. It creates `PROGRESS.md` and the block files when the plan has none. Otherwise it works toward the best block split, and may split, merge, add and remove unfrozen blocks, and narrow or drop the edges between them. It runs in the first pass, and in a later pass when a block's task count moved since it last ran or `progress-review` reported something for it. It never runs when the request names blocks, so the set of blocks then stays as it is.
- **progress-review**, one agent alone, in the first pass and in every later pass in which `progress-cut` changed something, a block is owed a review, or a block agent reported an issue for it. It checks edges, shared files, the interfaces between blocks, coverage and worktree rows, and never changes the set of blocks.
- **block-review**, one agent per block owed a review, all in parallel. A block with no tasks is drafted, and reviewed by another agent in the next pass. Any other block is reviewed in full and fixed.
- **block-compact**, a fresh agent per block the review edited, started as soon as that block's review returns. It never sends a block back for review.
- **spec-apply**, one agent alone, when a spec defect is pending: it fixes the mechanical ones and turns the rest into questions.

A block is owed a review when a step changed it at Medium or above (its own review's fresh fixes, a `progress-review` fix, a spec fix that touches it), or when `progress-cut` created it, edited it or changed its task count. The loop ends when no block is owed a review, no step has an issue pending, and no task count has moved since the last `progress-cut`.

Agent instructions are `references/progress/progress-cut.md`, `progress-review.md`, `block-draft.md`, `block-review.md`, `block-compact.md` and `spec-apply.md`, each read after `references/progress/step.md`; edit those to change agent behavior. The standard they enforce is `ai-md`, `references/layout.md`, `references/spec.md`, `references/blocks.md` and `references/tasks.md`; edit those to change what "well-cut", "well-specified" and "well-sized" mean. After changing `scripts/progress.js`, run `node scripts/progress.test.mjs` from this skill's directory: it runs the loop against canned agent results.

Each pass logs its questions, cut changes, `progress-review` fixes and spec fixes as they happen. Relay a question to the user when they ask how the run is going; never stop the run for one.

## 4. On return

The run returns `{stopReason, commitMessage, passes, blocks, questions, specDefects, specFixes, cuts, progressFixes, flagged}`. `passes` and `blocks` hold counts only. Report:

1. The stop reason.
   - `cut` — `create progress` is done. Show `commitMessage`'s blocks with their estimated tasks and its critical path, then the `## Blocks` table and the dependency diagram from `PROGRESS.md`. Say that `refine progress` drafts and reviews the checklists.
   - `converged` — the plan is ready for `/ralph run` once the questions below are settled; with none, it is ready now.
   - `cap` — the loop reached `maxPasses`, or the Workflow tool's limit on agents per run. The last passes' counts show which blocks were still changing; rerun to continue.
   - `blocked: …` — relay the agent's reason.
2. One line per pass: blocks, cut changes, `progress-review` fixes, blocks drafted, blocks reviewed, fresh Medium+ fixes, compactions, spec fixes, questions.
3. One line per block: tasks, drafts, reviews, fixes, fresh Medium+ fixes, compactions.
4. In full, deduplicated, what the user must act on:
   - **Questions** (`questions`): decisions the loop would not make. After settling them, by hand or with `/ralph change`, rerun `refine progress` naming the blocks the answers touch.
   - **Spec defects** (`specDefects`): defects reported and not yet handled, which happens only under `cut` and `cap`. The next `refine progress` handles them.
   - **Spec fixes** (`specFixes`): every edit the loop made to the spec, with what it said before, what it says now and the evidence. Each is the user's to overrule.
   - **Cut changes** (`cuts`): every block split, merged, added or removed, with the critical path before and after.
   - **Progress-review fixes** (`progressFixes`): what changed in the edges, the rows and between blocks.
   - **Flagged** (`flagged`): passages compaction was unsure about and kept.
5. The output of `python3 scripts/plan.py citations <plan dir>` and of `python3 scripts/plan.py size <plan dir>`, each when it prints anything. Unless the stop reason is `cut`, also the schedule from `python3 scripts/plan.py schedule <plan dir>`: blocks with their task counts, and the critical path.

When the stop reason is `cut`, `converged` or `cap`, commit per § 5.

When the workflow errors, or its stop reason is `blocked` on a step that `failed`, an agent died. The usual cause is a usage limit that Claude Code did not wait out; it waits only in an interactive terminal session (Claude Code workflows doc, "When a run hits your usage limit").

- Leave the plan files alone and relaunch once. When the failure notice carries a `<recovery>` call (`scriptPath` plus `resumeFromRunId`), use it: it replays the finished steps and keeps the ledgers. Otherwise run the loop again from § 3. Either way the relaunched step carries the unfinished edits forward.
- Report a second failure at the same step instead of relaunching again.

A run that ends `blocked` or in an error commits nothing: say that the plan directory holds the run's uncommitted work, which the next run's commit takes.

## 5. Commits

On a versioned plan, either verb is the user's request to commit the plan directory, by path. This session makes one commit, when the loop returns (§ 4); no agent commits.

- Commit only a versioned plan, and only when `git status --porcelain -- <plan dir>` prints something.
- `git -C <plan dir> add -- <plan dir>`, then `git -C <plan dir> commit -F - -- <plan dir>` with the message on stdin, so the body keeps one line per entry.
- The message is `commitMessage`, unchanged. The script builds it from its own counts, in one of two shapes:
  - under `cut`, a subject naming the number of blocks, then the blocks with their estimated tasks, the critical path, and the counts of spec defects and questions;
  - otherwise, a subject naming the stop reason and the passes, seven lines of totals, and one line per unfrozen block.
- Both shapes are fixed, with every line present, zeros included, so the history can be grepped and compared across runs. They override any body-length budget in a `CLAUDE.md`, because the body is the run's only record in the history.
