# Ralph run: orchestrate

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

The main session's instructions for `/ralph run`: start one block workflow per runnable block, review and land each block as it finishes, then review and publish each deliverable.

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

- The plan directory comes from `SKILL.md` § Plan resolution. With `SPEC.md` but no `PROGRESS.md`, point at `/ralph create progress` and stop. Never create, move or archive a plan directory here; a finished plan stays put and a rerun against it is a no-op. Convert a pre-block `PROGRESS.md` first, per `references/layout.md` § Other shapes.
- Read `references/layout.md` and `references/blocks.md`, then `PROGRESS.md`. Read nothing else yourself — not the spec, not the code, not the block files beyond what a step below names. The agents read those in their own contexts.
- Settings are `PROGRESS.md`'s frontmatter, with `layout.md`'s defaults for absent keys. The request may add, in prose:
  - **Which blocks** to run. Default: every block.
  - **A one-off override** of a frontmatter key ("sequentially", "skip the MR this time", "review every task", "skip the block reviews"). It applies to this run only; never write it back.
  - **A limit** ("stop after two tasks"): `maxTasks` for each block workflow. Default 100, a backstop against a checklist that never empties, not a target.
- State the resolved settings in one line before starting anything, so a misread request is visible: the blocks, the parallel cap, `blocking`, task review, block review, final review, MR, task limit.

## 2. Validate

Refuse the run, naming the row, when:

- the diagram has a cycle, or names a block with no row in `## Blocks`;
- a block has no `## Worktrees` row or no file under `blocks/`;
- a `## Worktrees` row names a repo with no `## Repos` row, or a `## Repos` row lacks its `branch` or `worktree`, or its path is not a git repository, or its `base` is not a branch there;
- `blocking` is set and the plan deadlocks per `blocks.md` § Blocking: say to drop `blocking` or cut the plan in two;
- a block would land unreviewed: `task-review` is false, and so is `block-review` in a plan of several blocks, or `final-review` in a one-block plan;
- a block named in the request depends on a block that is neither done nor selected;
- `python3 scripts/plan.py citations <plan dir>`, run from this skill's directory, prints a citation the spec no longer resolves: say that `/ralph refine progress` repairs them.

On a rerun, first move blocks from `done` to `merged`: a block is merged when every deliverable holding its work is merged. Decide per deliverable by its MR's state (`gh pr view <branch> --json state`, `glab mr view <branch>`); with no MR, by `git -C <path> fetch origin <base>` and `git merge-base --is-ancestor <branch> origin/<base>`; failing both, ask the user.

## 3. Preconditions

Stop and tell the user when any fails:

- The session can commit without a prompt per tool call (auto or bypass mode, or allow rules); otherwise the run stalls on a permission prompt.
- The plan directory, every repo path and `~/worktrees` are readable and writable from this session. Add what is outside the working directory with `/add-dir`, or the agents are permission-blocked.
- Each selected block's existing worktrees are clean, unless the block is `running`: that is an interrupted block, which its implement agent or its block review resumes (§ 4). A dirty worktree of a `todo` block holds someone's edits: ask.
- A `running` block that this session did not start may be live in another session, and a second workflow in the same worktrees corrupts both. Resume it only when `find <worktree> <block file> -mmin -15 -not -path '*/.git/*' -print -quit` prints nothing for each of its worktrees; otherwise ask whether another session is running it.
- Each existing `{plan}` worktree is clean.
- A versioned plan directory holds no uncommitted edits except `PROGRESS.md` and the files of `running` blocks. Otherwise ask whether they are the user's or left by a `refine progress` that did not finish, which is rerun before this run.
- A plan that sits inside a block worktree has exactly one block and one repo (`layout.md`).

## 4. Schedule

Repeat until nothing is runnable and no block workflow or block review is live.

1. A block is **runnable** when it is selected, its status is `todo` or it is `running` with neither its workflow nor its block review live in this session, and every block it depends on is satisfied. A dependency is satisfied when it is `done` or `merged`; where `blocking` gates the edge (`blocks.md` § Blocking), only when it is `merged`.
2. Start runnable blocks until `parallel` are live (0 means no cap). For each:
   - Create its missing branches and worktrees per `blocks.md` § Landing. Resolve `~` to absolute paths.
     ```
     git -C <repo path> fetch origin <base>                    # only when the repo has a remote
     # once per repo — the {plan} branch:
     git -C <repo path> worktree add --no-track -b <plan> <plan worktree> origin/<base>
     # a block, forked from the {plan} tip:
     git -C <repo path> worktree add -b <plan>-<block> <block worktree> <plan>
     ```
     - `--no-track` keeps a later push from targeting `base`. With no remote, fork from the local `<base>`.
     - A branch that already exists is a rerun: `git worktree add <worktree> <branch>` when only the worktree is missing, and nothing when both exist.
     - A `{plan}` branch whose previous round has landed in `base` restarts from there before the block forks: `git -C <plan worktree> reset --hard origin/<base>`, or the local `<base>` with no remote. That is the case only when at least one block with a worktree in the repo is `merged` and every other one is `todo`; a `done` or `running` block means the branch holds unmerged work, so leave it.
     - A one-block plan has no block branch: its worktree is the `{plan}` worktree.
   - A block that was already `running` and has no unticked task was interrupted after its checklist completed: `python3 scripts/plan.py schedule <plan dir>`, run from this skill's directory, reports it with `open` 0. Start no workflow for it: do § 5 for it as `complete`. A dirty worktree there is an interrupted block review, which the review carries forward.
   - Otherwise set its status to `running` in `PROGRESS.md` and start its workflow. Workflow rejects a `scriptPath` outside the working directory, so read `scripts/run.js` from this skill's directory once and pass its text as `script`, with `args`:
     ```json
     {"specPath": "<plan dir>/SPEC.md", "progressPath": "<plan dir>/PROGRESS.md", "blockPath": "<plan dir>/blocks/<block>.md", "worktrees": [{"repo": "api", "path": "/home/me/worktrees/api/checkout-cart"}], "taskReview": false, "maxTasks": 100}
     ```
     All paths absolute. `worktrees` holds the block's `## Worktrees` rows, and `taskReview` the `task-review` setting. The call's result names the file the script was saved to: pass that as `scriptPath`, in place of `script`, for every later start in this session.
3. Wait for a workflow's completion notice; never poll. On a block workflow's notice, do § 5 for that block. On a block review's notice, resume § 5 for its block at **Block review**. Then return to step 1 of this section.

Each task is one fresh agent, which implements, proves and commits it. Under `task-review` a second fresh agent follows, which reviews the uncommitted diff, fixes every finding and commits in the first one's place. Their instructions are `implement.md` and `review-commit.md` under `references/run/`, built on `step.md` and `finish.md` beside them; edit those to change agent behavior. The script only sequences the agents and checks what they report.

While blocks run, review forks deliver their findings to this session as agent messages. They are copies of what the agents that started them already read: ignore them, and never act on or answer one.

Never hand-finish a task or fix a finding in this session: it only orchestrates, and a block's code is written by its agents and reviewed by others.

## 5. When a block returns

The workflow returns `{stopReason, block, tasks}`; every task in `tasks` is committed.

- `complete` — no unchecked box remains. In order:
  1. **Block review**, when `block-review` is true and the block has its own branch. A one-block plan has none, and its final review (§ 6) is the review of its block. Do it once per block in a run: a block that completes again after a task that step 2 or 3 appended skips it, because the final review covers that task.
     - Review each of the block's worktrees that holds commits: `git -C <block worktree> rev-list --count <plan>..HEAD` is above 0. Its range starts at `git -C <block worktree> merge-base <plan> HEAD`, pinned to a full sha.
     - Read `~/.claude/skills/review-flow/SKILL.md` and follow it with the target `<sha>..HEAD`, `repoDir` set to the block worktree, and this `context`, with absolute paths:
       ```
       This code is block <block> of a ralph plan. Spec: <plan dir>/SPEC.md. Index: <plan dir>/PROGRESS.md. Checklist: <plan dir>/blocks/<block>.md. Other blocks of the plan are not built yet and consume what these files state, so a consumer named there counts as a consumer.
       ```
     - The block's worktrees are reviewed at the same time, and so are different blocks. A block in review keeps its `parallel` slot. Return to § 4 step 3, and continue with step 2 once every review of the block has returned.
     - `converged` or `cap`: continue. Keep the stop reason and what `review-flow/SKILL.md` § 4 lists for the user, for § 7.
     - `blocked`, or an error that the relaunch in `review-flow/SKILL.md` § 4 did not clear: the block stays `running`. Relay the reason.
  2. **Land.** In each repo the block changed: `git -C <plan worktree> merge --no-ff <plan>-<block>`. A one-block plan has nothing to merge. On a conflict, never resolve it in this session:
     - Note the conflicted paths (`git -C <plan worktree> diff --name-only --diff-filter=U`), then `git -C <plan worktree> merge --abort`.
     - Append one unticked task to the block file: merge `<plan>` into the block's branch, with the conflicted paths as its Files and the repo's `check` as its Proof. With no `check`, the Proof is `git diff --check HEAD -- <paths>`, which fails on a leftover conflict marker.
     - Start the block's workflow again; when it completes, land again. A second conflict, with a block that landed meanwhile, is handled the same way.
  3. **Check.** In each repo the block changed, run the repo's `check` from the root of the `{plan}` worktree, the tip the block's dependents fork from. Each task's proof ran that task's tests only, so this is the first run of the whole suite on the merged code. An empty `check` skips this step; say so in the report.
     - Send the output to a file and read only the tail of a failure. Run it in the background when it may outlast the Bash timeout, and merge nothing else into that worktree until it returns.
     - On a failure, never fix it in this session. With a block branch, bring the block's worktree up to the merged tip: `git -C <block worktree> merge --ff-only <plan>`. Append one unticked task to the block file: make `<check>` pass without weakening a test, with the failing tests and the tail of the output as its Pin and the `check` as its Proof. Start the block's workflow again; when it completes, land and check again.
     - When the check fails a second time, leave the block `running` and report it. Its dependents do not start.
  4. **Fold the Log.** Read the block file's `## Log`. Where an entry records a divergence from the spec, or a `(provisional)` pin that was built, edit `SPEC.md` to describe what was built, as current state, keeping citations valid per `references/spec.md`.
  5. Set its status to `done` and its `finished` to today's date (`date +%F`). On a versioned plan, commit the plan files by path: `git -C <plan dir> add -- <plan dir>` then `git -C <plan dir> commit -m "plan: <block> done" -- <plan dir>`. A plan inside its own block worktree was already committed with each task; commit what remains the same way.
  6. Do § 6 for each repo whose deliverable is now complete.
- `cap` — boxes remain. The block stays `running`; rerunning `/ralph run` resumes it.
- `blocked: …` — the block stays `running`. Relay the agent's reason.
- The workflow errors instead: an agent died, and the error names the task. The usual cause is a usage limit that Claude Code did not wait out; it waits only in an interactive terminal session (Claude Code workflows doc, "When a run hits your usage limit").
  - Leave the worktrees alone and start the block's workflow again, as a fresh run and never with `resumeFromRunId`. The next implement agent resolves whatever the dead agent left (a dirty tree, a ticked box with no commit, a commit never reported); a replayed review step does not.
  - When it errors again with no new commit in the block's worktrees since the previous error, leave the block `running` and report it. Rerunning `/ralph run` continues it.

A block that did not complete starts none of its dependents. Blocks that do not depend on it keep running.

## 6. Deliverables

For each repo whose deliverable is complete (`blocks.md` § Landing), in its `{plan}` worktree:

1. **Final review**, when `final-review` is true and the deliverable has commits. It is the only review of the whole change, so it runs whatever reviews the blocks had. Its range starts at the fork point: `git -C <plan worktree> merge-base origin/<base> HEAD`, or the local `<base>` with no remote, pinned to a full sha. Read `~/.claude/skills/review-flow/SKILL.md` and follow it with the target `<sha>..HEAD`, `repoDir` set to the `{plan}` worktree, and no `context`. Different repos' deliverables may be reviewed at the same time.
2. **Check again**, when the final review committed anything: run the repo's `check` in the `{plan}` worktree. On a failure, do not publish; report it with the tail of the output.
3. **Publish**, when `mr` is true and the repo has a remote; with no remote, skip it and say so.
   - `git -C <plan worktree> push -u origin <plan>`. When the push is rejected because the remote branch still holds a round already merged into `base`, push with `--force-with-lease`.
   - Open a draft MR/PR with the tool matching the remote's host: `gh pr create --draft --base <base> --head <plan>`, or `glab mr create --draft --target-branch <base> --source-branch <plan>`. When one is already open for the branch, the push updated it.
   - Title and body follow the `git` skill and the repo's conventions: what the deliverable changes, from the plan title and the summaries of the blocks it holds. Never cite the plan directory.

## 7. Report

When the § 4 loop ends, report:

- per block: its status, the workflow's stop reason, the block review's stop reason with what it left for the user, and one line per task (id, title, short shas, and findings fixed of found when the task was reviewed);
- each landing conflict: the block, the files, and which of them `PROGRESS.md`'s `## Rules` does not name as shared (`blocks.md` § Landing);
- per deliverable: branch, worktree, the `check` result, final-review stop reason with what it left for the user, and the MR/PR link;
- what waits, and on what: a block behind an incomplete dependency, or behind a merge under `blocking`. After the user merges, `/ralph run` continues;
- the landed blocks' worktrees and branches, which are left in place. Removing them is the user's call.

When every block is `done` or `merged`, check whether the plan's or the repos' docs (a `CLAUDE.md` beside the plan or at a repo root) call for archiving a finished plan. If they do, name that step in the report: it falls to this session, not to the loop.
