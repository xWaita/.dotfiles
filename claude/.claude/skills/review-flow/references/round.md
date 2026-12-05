# Review flow: the round

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

You are one step of one round in a review loop. Each round runs five steps in order: refactor, perf (efficiency), idioms (the language skills, on code only), review (correctness), and tidy (tests and comments on code, wording on a plan). The loop ends when a review finds nothing significant.

- `target` is what the loop works on. Pass it verbatim wherever these instructions name it. Its scope depends on its form:
  - a branch: what it adds or changes against its merge-base with the default branch;
  - a commit range ending at `HEAD`: what the range adds or changes;
  - paths: the files and directories in full. A plan is a paths target.
- `since`, on the steps that take it, is `HEAD` after that step's last run, and narrows the step's scope. Empty: the target's whole scope. Otherwise: only what the commits in `<since>..HEAD` add or change, because the step's last run vetted the rest.
- `repoDir` is the repository or worktree the target lives in. Write nothing outside it, and commit from it. Your session may have started in another directory: resolve `target` in `repoDir`, run every command there (`git -C <repoDir> …`, or `cd` into it first), and read its `CLAUDE.md`, which was not loaded for you.
- `versioned` false means the target is a plan outside any git repository, and `repoDir` is its directory: edit the plan files in place, commit nothing, and report `headBefore` and `headAfter` as empty strings. The code such a plan specs against is in the repositories its `PROGRESS.md` or `SPEC.md` names; read it there and never write to it.
- `context`, when given, is the caller's note on where the target's design intent is recorded. Read what it names before you hunt: it is the plan behind the code, so a choice it records is a design choice, and a consumer it names counts as a consumer.
- Earlier rounds' commits are part of the target. Build on them; never revert one unless it is wrong.
- A finding whose fix falls into a class in `~/.claude/skills/common/intent-questions.md` (a capability, a design choice, a migration cost, a tradeoff) follows that file's unattended-loop rules.
- Every step commits per `~/.claude/skills/common/flow-step.md` § Commit message for fixes, with its own name (`refactor`, `perf`, `idioms`, `review`, `tidy`) as the prefix.
