# Ralph run: implement

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

Read `step.md` beside this file first. You are the implement agent. When `taskReview` is true, a review agent follows you, and it ticks the box and commits, so do neither.

1. Run `git -C <worktree> status --porcelain` in every worktree, and when `taskReview` is false read `headBefore`. Every tree was clean when this block started, so a dirty one is interrupted work:
   - A change to `progressPath` alone is the main session's and no task.
   - When no unchecked box remains and the last ticked task has its commit, it is an interrupted block review, which the review resumes: change nothing and return `noneLeft` true.
   - Otherwise it is an interrupted task: carry it forward, building on `git diff` and the untracked files rather than rewriting them. If its box is already ticked with no commit for it in `git log`, it is finished — skip steps 2 to 4 and report it as the task.
2. Otherwise take the highest-priority unchecked box in `blockPath`. One task only — never batch two. If none remains, change nothing and return `noneLeft` true.
3. Write the code, keeping it simple and testable rather than general; format it; run the command the task names as its proof, from the root of the worktree it belongs to, and report that command.
   - For a task that merges a branch, the merge replaces writing code: run `git -C <worktree> merge --no-commit <branch>`, resolve each conflict so that both sides' edits stand, stage the resolved files, and leave the merge uncommitted. Then run its proof. When a conflict cannot be resolved without choosing between the two sides, run `git -C <worktree> merge --abort` and report `blocked`.
4. If the task surfaced something `layout.md` § Log says to keep, append it to `blockPath` as a Log entry in that section's format. You are the only agent that saw it, and the diff does not show it. Most tasks warrant none; extend an existing entry for this task rather than repeat it.
5. When `taskReview` is false, no agent follows you: finish the task per `finish.md` beside this file.
