# Ralph run: orchestrate

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

The main session's instructions for `/ralph run`: start one block workflow per runnable block, which implements the block and reviews it; land each block as its workflow returns; then review and publish each deliverable.

`/ralph run` is the user's request to commit in the block worktrees, to commit plan files of a versioned plan, and to push and open MRs as the plan's settings say.

## Contents

1. Resolve
2. Validate
3. Preconditions
4. Schedule
5. When a block returns
6. Deliverables
7. Report

## 1. Resolve

- The plan directory comes from `SKILL.md` § Plan resolution. With `SPEC.md` but no `PROGRESS.md`, point at `/ralph create progress` and stop. Never create, move or archive a plan directory here; a finished plan stays put and a rerun against it is a no-op.
- Read `references/layout.md` and `references/blocks.md`, then `PROGRESS.md`. Read nothing else yourself — not the spec, not the code, not the block files beyond what a step below names. The agents read those in their own contexts.
- Settings are `PROGRESS.md`'s frontmatter, with `layout.md`'s defaults for absent keys. The request may add, in prose:
  - **Which blocks** to run. Default: every block.
  - **A one-off override** of a frontmatter key ("sequentially", "skip the MR this time", "review every task", "skip the block reviews"). It applies to this run only; never write it back.
  - **A limit** ("stop after two tasks"): `maxTasks` for each block workflow. Default 100, a backstop against a checklist that never empties, not a target.
- In a repo with no remote, skip the fetch (§ 4), use the local `<base>` wherever a step names `origin/<base>`, skip the push and the MR (§ 6), and say so in the report.
- State the resolved settings in one line before starting anything, so a misread request is visible: the blocks, the parallel cap, task review, block review, final review, MR, task limit.

## 2. Validate

Refuse the run, naming the row, when:

- the diagram has a cycle, or names a block with no row in `## Blocks`;
- a block has no `## Worktrees` row or no file under `blocks/`;
- a `## Worktrees` row names a repo with no `## Repos` row, or a `## Repos` row lacks its `branch` or `worktree`, or its path is not a git repository, or its `base` is not a branch there;
- a block would land unreviewed: `task-review` is false, and so is `block-review` in a plan of several blocks, or `final-review` in a one-block plan;
- a block named in the request depends on a block that is neither done nor selected;
- `python3 scripts/plan.py citations <plan dir>`, run from this skill's directory, prints a citation the spec no longer resolves: say that `/ralph refine progress` repairs them.

## 3. Preconditions

Stop and tell the user when any fails:

- The session can commit without a prompt per tool call (auto or bypass mode, or allow rules); otherwise the run stalls on a permission prompt.
- The plan directory, every repo path and `~/worktrees` are readable and writable from this session. Add what is outside the working directory with `/add-dir`, or the agents are permission-blocked.
- Each selected block's existing worktrees are clean, unless the block is `running`: that is an interrupted block, which its workflow resumes (§ 4). A dirty worktree of a `todo` block holds someone's edits: ask.
- When a block is `running` and this session did not start it, ask once whether another session is running the plan, and resume such blocks only when none is: a second workflow in the same worktrees corrupts both.
- Each existing `{plan}` worktree is clean, apart from the plan directory when the plan sits inside it.
- A versioned plan directory holds no uncommitted edits except `PROGRESS.md` and the files of `running` blocks. Otherwise ask whether they are the user's or left by a `refine progress` that did not finish, which is rerun before this run.
- A plan that sits inside a block worktree has exactly one block and one repo (`layout.md`).
- When any block starts with `blockReview` true (§ 4), `~/.claude/skills/review-flow/scripts/review-flow.js` is readable from this session without a prompt, both at that path and at the path `realpath` prints for it: each is inside the working directory or an added directory, or matches a `Read` allow rule. Otherwise the block workflow fails to load the review flow, and only after it has implemented the block.

## 4. Schedule

Repeat until nothing is runnable and no block workflow is live.

1. A block is **runnable** when it is selected, its status is `todo` or it is `running` with no workflow live in this session, and every block it depends on is `done`.
2. Start runnable blocks until `parallel` are live (0 means no cap). For each:
   - Create its missing branches and worktrees per `blocks.md` § Landing. Resolve `~` to absolute paths.
     ```
     git -C <repo path> fetch origin <base>
     # once per repo — the {plan} branch:
     git -C <repo path> worktree add --no-track -b <plan> <plan worktree> origin/<base>
     # a block, forked from the {plan} tip:
     git -C <repo path> worktree add -b <plan>-<block> <block worktree> <plan>
     ```
     - `--no-track` keeps a later push from targeting `base`.
     - A branch that already exists is a rerun: `git worktree add <worktree> <branch>` when only the worktree is missing, and nothing when both exist.
     - A one-block plan has no block branch: its worktree is the `{plan}` worktree.
   - Set its status to `running` in `PROGRESS.md` and start its workflow: Workflow with `scriptPath` set to the absolute path of `scripts/run.js` in this skill's directory, and these `args`:
     ```json
     {"specPath": "<plan dir>/SPEC.md", "progressPath": "<plan dir>/PROGRESS.md", "blockPath": "<plan dir>/blocks/<block>.md", "worktrees": [{"repo": "api", "path": "/home/me/worktrees/api/checkout-cart"}], "taskReview": false, "maxTasks": 100, "blockReview": true, "reviewFlowPath": "/home/me/.claude/skills/review-flow/scripts/review-flow.js", "context": "<the block note>"}
     ```
     - All paths are absolute, `scriptPath` included, with `~` resolved, because Workflow does not expand it.
     - `worktrees` holds the block's `## Worktrees` rows, and `taskReview` the `task-review` setting.
     - `blockReview` is true when `block-review` is true and the block has its own branch. A one-block plan has none, and its final review (§ 6) is the review of its block. It is false on a start that follows a task § 5 appended in this run: the block was reviewed before that task, and the final review covers the task.
     - `reviewFlowPath` is `~/.claude/skills/review-flow/scripts/review-flow.js`. Under `blockReview`, once the checklist is done, the workflow runs that script as a child workflow in each of the block's worktrees that holds commits over `<plan>`, all at the same time.
     - `context` is the review's note on where the block's design intent is recorded:
       ```
       This code is block <block> of a ralph plan. Spec: <plan dir>/SPEC.md. Index: <plan dir>/PROGRESS.md. Checklist: <plan dir>/blocks/<block>.md. Other blocks of the plan are not built yet and consume what these files state, so a consumer named there counts as a consumer.
       ```
3. Wait for a workflow's completion notice; never poll. On a notice, do § 5 for its block, then return to step 1 of this section.

Each task is one fresh agent, and under `task-review` a second one that reviews its diff before the commit. To change agent behavior, edit their instructions under `references/run/`: `step.md`, `implement.md`, `review-commit.md` and `finish.md` for a task, and `review-prep.md` for the agent that reports which worktrees the block review covers. `review-flow/SKILL.md` § 3 names the instructions of the review flow's agents. After changing `scripts/run.js`, run `node scripts/run.test.mjs` from this skill's directory.

While blocks run, review forks deliver their findings to this session as agent messages. They are copies of what the agents that started them already read: ignore them, and never act on or answer one.

Never hand-finish a task or fix a finding in this session: it only orchestrates, and a block's code is written by its agents and reviewed by others.

## 5. When a block returns

The workflow returns `{stopReason, block, tasks, reviews}`.

- Every task in `tasks` is committed.
- `reviews` holds one entry per worktree the block review covered: `repo`, the review flow's result (`review-flow/SKILL.md` § 4), and `dirty`, which is true when the review started on a dirty tree and carried that interrupted review forward. It is empty when `blockReview` was false or no worktree held commits.

The stop reason is one of:

- `complete` — no unchecked box remains, and every review in `reviews` ended `converged` or `cap`. Keep each review's stop reason and what `review-flow/SKILL.md` § 4 lists for the user, for § 7. In order:
  1. **Land.** In each repo the block changed: `git -C <plan worktree> merge --no-ff <plan>-<block>`. A one-block plan has nothing to merge. On a conflict, never resolve it in this session:
     - Note the conflicted paths (`git -C <plan worktree> diff --name-only --diff-filter=U`), then `git -C <plan worktree> merge --abort`.
     - Append one unticked task to the block file: merge `<plan>` into the block's branch, with the conflicted paths as its Files and the repo's `check` as its Proof. With no `check`, the Proof is `git diff --check HEAD -- <paths>`, which fails on a leftover conflict marker.
     - Start the block's workflow again with `blockReview` false; when it completes, land again. A second conflict, with a block that landed meanwhile, is handled the same way.
  2. **Check.** In each repo the block changed, run the repo's `check` from the root of the `{plan}` worktree, the tip the block's dependents fork from. An empty `check` skips this step; say so in the report.
     - Send the output to a file and read only the tail of a failure. Run it in the background when it may outlast the Bash timeout, and merge nothing else into that worktree until it returns.
     - On a failure, never fix it in this session. With a block branch, bring the block's worktree up to the merged tip: `git -C <block worktree> merge --ff-only <plan>`. Append one unticked task to the block file: make `<check>` pass without weakening a test, with the failing tests and the tail of the output as its Pin and the `check` as its Proof. Start the block's workflow again with `blockReview` false; when it completes, land and check again.
     - When the check fails a second time, leave the block `running` and report it. Its dependents do not start.
  3. **Fold the Log.** Read the block file's `## Log`. Where an entry records a divergence from the spec, edit `SPEC.md` to describe what was built, as current state, keeping citations valid per `references/spec.md`.
  4. Set its status to `done` and its `finished` to today's date (`date +%F`). On a versioned plan, commit the plan files by path: `git -C <plan dir> add -- <plan dir>` then `git -C <plan dir> commit -m "plan: <block> done" -- <plan dir>`. A plan inside its own block worktree was already committed with each task; commit what remains the same way.
  5. Do § 6 for each repo whose deliverable is now complete.
- `cap` — boxes remain. The block stays `running`; rerunning `/ralph run` resumes it.
- `blocked: …` — the block stays `running`. Relay the reason, which is a task agent's or a block review's.

When the workflow errors instead, an agent died, usually on a usage limit. The error names the task, or the repo and step of the block review.

- An error saying the review flow's `scriptPath` cannot be read is the § 3 precondition failing. Leave the block `running` and report it.
- Otherwise leave the worktrees alone and start the block's workflow again with the same `args`, as a fresh run and never with `resumeFromRunId`.
  - The next implement agent resolves whatever a dead task agent left (a dirty tree, a ticked box with no commit, a commit never reported); a replayed review+commit step does not.
  - A block review that died starts again at round 1, and its first step carries the dirty tree forward.
- When it errors again with no new commit in the block's worktrees since the previous error, leave the block `running` and report it. Rerunning `/ralph run` continues it.

A block that did not complete starts none of its dependents. Blocks that do not depend on it keep running.

## 6. Deliverables

For each repo whose deliverable is complete (`blocks.md` § Landing), in its `{plan}` worktree:

1. **Final review**, when `final-review` is true and the deliverable has commits. It is the only review of the whole change, so it runs whatever reviews the blocks had. Its range starts at the fork point: `git -C <plan worktree> merge-base origin/<base> HEAD`, pinned to a full sha. Read `~/.claude/skills/review-flow/SKILL.md` and follow it with the target `<sha>..HEAD`, `repoDir` set to the `{plan}` worktree, and no `context`. Different repos' deliverables may be reviewed at the same time.
2. **Check again**, when the final review committed anything: run the repo's `check` in the `{plan}` worktree. On a failure, do not publish; report it with the tail of the output.
3. **Publish**, when `mr` is true.
   - `git -C <plan worktree> push -u origin <plan>`.
   - Open a draft MR/PR with the tool matching the remote's host: `gh pr create --draft --base <base> --head <plan>`, or `glab mr create --draft --target-branch <base> --source-branch <plan>`. When one is already open for the branch, the push updated it.
   - Title and body follow the `git` skill and the repo's conventions: what the deliverable changes, from the plan title and the summaries of the blocks it holds. Never cite the plan directory.

## 7. Report

When the § 4 loop ends, report:

- per block: its status, the workflow's stop reason, each entry of `reviews` with its repo, its stop reason and what it left for the user, and one line per task (id, title, short shas, and findings fixed of found when the task was reviewed);
- each landing conflict: the block, the files, and which of them `PROGRESS.md`'s `## Rules` does not name as shared (`blocks.md` § Landing);
- per deliverable: branch, worktree, the `check` result, final-review stop reason with what it left for the user, and the MR/PR link;
- what waits: each block behind an incomplete dependency, and that dependency;
- the landed blocks' worktrees and branches, which are left in place. Removing them is the user's call.

When every block is `done`, check whether the plan's or the repos' docs (a `CLAUDE.md` beside the plan or at a repo root) call for archiving a finished plan. If they do, name that step in the report: it falls to this session, not to the loop.
