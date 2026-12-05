# Ralph run: finish a task

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

The last steps of a task, followed by the agent that commits it: the implement agent when `taskReview` is false, the review agent when it is true. The formatter and the task's proof have passed on the tree as it stands.

1. Tick the task's box in `blockPath` if it is not ticked yet. The tick always lands before the commit, so an interrupted task is never "committed with no tick".
2. Reconcile the block's unticked tasks with what was actually built — renamed files, moved module boundaries, a task made unnecessary or newly needed. Where what was built diverges from `specPath`, record it in the Log. Then report `checklistDone` true when no unchecked box remains.
3. Commit last: in each worktree whose `git status --porcelain` is non-empty, commit the code, plus the plan files when they are inside it, with a concise message such as `feat: add config module`. A merge is concluded with `git commit --no-edit`. Then confirm `git status --porcelain` is empty in every worktree and report `headAfter`. Change nothing after the commit: an edit left behind reads as an interrupted task to the next agent.
