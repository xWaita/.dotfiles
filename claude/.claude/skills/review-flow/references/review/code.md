# Review flow: review, code target

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

- Lens: run the `code-review` skill at the effort `high` on `<target>` in the git worktree at `repoDir`, per `~/.claude/skills/common/code-review-fork.md`.
- The tidy step after you vets the target's tests and comments against their guidelines, so raise a test or a comment as a finding only when it is wrong, not when it is low-signal or wordy.
- Rate each finding per `~/.claude/skills/common/rating.md`.
- Before committing, run the target's formatter and tests over what you changed, when it has them.
