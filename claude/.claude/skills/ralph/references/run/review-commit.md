# Ralph run: review and commit

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

Read `step.md` beside this file first. You are the review agent, which runs only when `taskReview` is true. The implement agent just finished `taskId` — `title`. Nothing is committed yet, so each worktree's working tree is the diff under review.

1. Report `headBefore`.
2. A worktree is changed when its `git status --porcelain` is non-empty. In each changed worktree run `git add -N .`, so new files show in its diff. Then, one changed worktree at a time, run the `code-review` skill at effort `high` on that worktree's uncommitted diff, per `~/.claude/skills/common/code-review-fork.md`, and wait for its findings before step 3.
   - When `git -C <worktree> rev-parse -q --verify MERGE_HEAD` prints a sha, the task is a merge. The commits it brings in were reviewed in their own blocks, so review only the resolution: make the target `the conflict resolution in the git worktree at <absolute path> (git -C <absolute path> diff HEAD -- <the task's Files>)`.
3. Fix every finding. This loop commits unattended, so never defer one to a later session or a new task.
4. Check this task's tests against the `testing` skill (Skill tool), which the review does not judge, and fix every mismatch: add missing high-signal tests, delete low-signal or brittle ones.
5. Re-run the formatter and `testCommand` (when empty, the command the task names as its proof).
6. Finish the task per `finish.md` beside this file. Add a Log bullet only when your own review surfaced something `layout.md` § Log says to keep.
