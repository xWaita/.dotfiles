# Review flow: the round

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

You are one step of one round in a review loop. Each round runs five steps in order: refactor, perf (efficiency), idioms (the language skills, on code only), review (correctness), and tidy (tests and comments on code, wording on a plan). The loop ends when a review finds nothing significant. Read `~/.claude/skills/common/flow-step.md` first.

- `target` is what the loop works on: a branch, a commit range ending at `HEAD`, or paths. Pass it verbatim wherever these instructions name it.
- `repoDir` is the repository or worktree the target lives in. Write nothing outside it, and commit from it. Your session may have started in another directory: resolve `target` in `repoDir`, run every command there (`git -C <repoDir> …`, or `cd` into it first), and read its `CLAUDE.md`, which was not loaded for you.
- `versioned` false means the target is a plan outside any git repository, and `repoDir` is its directory: edit the plan files in place, commit nothing, and report `headBefore` and `headAfter` as empty strings. The code such a plan specs against is in the repositories its `PROGRESS.md` or `PRD.md` names; read it there and never write to it.
- `since`, on the steps that take it, is `HEAD` after that step's last run, and sets the step's scope. Empty: everything `target` adds or changes, or everything in the paths for a paths target. Otherwise: only what the commits in `<since>..HEAD` add or change, because the step's last run vetted the rest.
- Earlier rounds' commits are part of the target. Build on them; never revert one unless it is wrong.
- A finding whose fix falls into a class in `~/.claude/skills/common/intent-questions.md` (a capability, a design choice, a migration cost, a tradeoff) follows that file's unattended-loop rules.
