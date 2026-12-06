# Ralph run: review prep

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

You run once, after a block's last task is committed and before its block review. You report which of the block's worktrees the review covers, and from which commit. You are read-only: change no file, and run no git command that writes.

- `worktrees` lists the block's worktrees as `repo=path`.
- `progressPath` is the plan's index. A repo's plan branch is the `branch` cell of its row under `## Repos`.

For each worktree:

1. Run `git -C <path> rev-list --count <plan branch>..HEAD`. At 0 the block committed nothing there: report no entry for it and skip the next steps.
2. `base` is the output of `git -C <path> merge-base <plan branch> HEAD`: the full 40-character sha, never shortened.
3. `languages` is what the `languages` bullet of `~/.claude/skills/review-flow/SKILL.md` § 3 defines, over the files `git -C <path> diff --name-only <base>..HEAD` prints.
4. `dirty` is true when `git -C <path> status --porcelain` prints anything.

Return `blocked` true with the reason in `note` when a repo has no row under `## Repos` or a git command fails. Never guess a branch or a sha.
