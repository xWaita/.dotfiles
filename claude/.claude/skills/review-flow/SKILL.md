---
name: review-flow
description: Run a refactor → perf → idioms → correctness → tidy review loop as a dynamic workflow over code (a branch, PR/MR, commit range or paths) or a plan (a ralph plan directory or plan files). Each round, separate agents apply a design (refactor) lens, apply an efficiency (perf) lens, fix breaches of the language skills on code, run /code-review high on code or the /ralph review lens on a plan and fix every real finding, then tidy — vet tests and comments against their guidelines on code, compact a plan as /ralph compact does — each committing its own work, until the correctness review turns up no fresh Medium-or-higher finding. Attended: watch it in /workflows. Manual only; run it with /review-flow from inside the repo, optionally naming the target and --rounds N.
argument-hint: "[branch | PR/MR number | commit range | paths | plan dir | free-form description] [--rounds N]"
disable-model-invocation: true
---

# Review Flow

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

Arguments: $ARGUMENTS

Invoking this skill is the user's request to commit: each round's refactor, perf, idioms, review and tidy steps are one commit each. The exception is an unversioned plan (§ 1), which is never committed.

## 1. Resolve a stable target

Every step takes the same explicit `target`, and it must still mean the same code after the loop's own commits land. The argument is free-form: resolve whatever the user wrote ("last commit", "the last 3 commits", "since abc123", "the auth module") from git and the repo into one of the forms below. Ask only when two forms fit equally well, never because the wording matches none of them.

- A branch: itself; it must be checked out in `repoDir`.
- A commit range ("last commit", "since X"): `<base-sha>..HEAD`, with the base pinned to a full sha now — `HEAD~1` would drift as the loop commits. The end stays `HEAD`, so the loop's own commits fall inside the range.
- A PR number (`gh pr view <n> --json headRefName`) or MR number (`glab mr view <n>`): its head branch, which must be checked out. Never pass the number on: code-review on a PR reviews the remote diff, which never sees this loop's unpushed commits.
- Paths: as given. A plan is a paths target: a ralph plan directory (`SPEC.md`, plus `PROGRESS.md` and `blocks/` when they exist; see `ralph/references/layout.md`), or the plan files themselves.
  - Inside a git work tree, a plan is versioned and its edits are committed.
  - Outside one, such as `~/.claude/ralph/<plan>/`, a plan is unversioned: its edits are made in place with no commits.
- No target: the current branch. If that is the default branch, ask for a branch or paths and stop — "the uncommitted diff" is empty after the first commit.

`repoDir` is where the target lives and where the loop commits:

- the directory a caller passes, such as a worktree from `/ralph run`;
- else `git rev-parse --show-toplevel` of a versioned plan's directory, for a plan target;
- else the plan directory itself, for an unversioned plan;
- else `git rev-parse --show-toplevel` of the working directory.

`repoDir` need not be the session's working directory: resolve the target there, and give every git command `-C <repoDir>`.

## 2. Preconditions

Stop and tell the user when any fails:

- `repoDir` is inside a git work tree, unless the target is an unversioned plan, which skips this check and the next.
- `git -C <repoDir> status --porcelain` is empty. Otherwise ask whether it is the user's own edits (the first commit would absorb them) or an interrupted run of this loop — "interrupted" means proceed.
- The session can commit without a prompt per tool call (auto or bypass mode, or allow rules); otherwise the run stalls on a permission prompt.

## 3. Run the loop

Start Workflow with `scriptPath` set to the absolute path of `scripts/review-flow.js` in this skill's directory, `~` resolved, and these `args`:

```json
{"target": "<resolved target>", "repoDir": "<absolute repoDir>", "plan": false, "versioned": true, "languages": ["python"], "maxRounds": 100}
```

- `plan` is true when the target is plan files or a plan directory.
- `versioned` is false only for an unversioned plan.
- `languages` lists the language skills whose files the target adds or changes: `python` for `.py` and `pyproject.toml`, `rust` for `.rs` and `Cargo.toml`. Read the files from `git -C <repoDir> diff --name-only` over the target, or from the paths. It is empty on a plan and when no file matches.
- `maxRounds` is `--rounds N`, default 100.
- `context` is a calling skill's note on where the target's design intent is recorded, such as `/ralph run`'s for a block. Every step receives it. Omit it when no caller supplies one.
- `labelPrefix` is set only by a workflow that runs this script as a child, such as `/ralph run`'s block workflow. It prefixes every agent label and log line, so reviews running side by side are told apart in `/workflows`.

### Each round

Each round runs these steps in order, each a fresh agent committing its own work, so no agent grades its own diff:

- **Refactor** applies the design lens: necessity, structure, reuse and simplification.
- **Perf** applies the efficiency lens: compute, memory, storage and I/O, judged against the workload.
- **Idioms** vets the target's code against the language skills in `languages`, and after round 1 only the commits since its last run. It is skipped when `languages` is empty or there are no such commits.
- **Review** runs the correctness lens: `ralph/references/review.md` on a plan, `/code-review high` on anything else. It fixes every real finding and reports whether the loop continues.
- **Tidy** cleans up after the review, so that it also covers what the review's fixes wrote. It changes no behavior, because no step reviews the final round's tidy commit.
  - On code, it vets the target's tests against the `testing` skill, and its comments and documentation against the documentation rules of the `CLAUDE.md` files in force.
  - On a plan, it compacts the plan files per `ralph/references/compact.md`, because every fix leaves text beside what it replaced and an uncompacted plan bloats round over round.
  - Round 1 tidies the whole target. A later round tidies only what it changed, and not at all when it changed nothing.

Refactor, perf and idioms each apply their lens's real findings at or above the floor (Medium+, plus easy-win Lows), and commit nothing when there is nothing real. Expect refactor and perf to go quiet well before the review does. They still run every round, because one round's correctness fixes can need refactoring or tuning in the next.

The stop signal is the review's: a round ends the loop, after its tidy, when its review fixed no fresh Medium-or-higher finding. Stopping at "no findings" would never converge, because the review samples a new batch every run and each round's fixes are new code. The Medium+ count does fall round over round.

### The step instructions

Each step's instructions live under `references/`; edit those to change agent behavior:

- `round.md` is read by every step, and `lens.md` by the refactor, perf and idioms steps, whose procedure it holds.
- Each step owns a folder (`refactor/`, `perf/`, `idioms/`, `review/`, `tidy/`). Its `step.md` is always read. `code.md` or `plan.md`, in the folders that have them, is read for that kind of target. `step.md` cites any other file in its folder.
- The script gives each agent its reading list, so a reference file never tells an agent to read a shared file first. Beyond that it only sequences the agents, keeps the ledgers of review findings and applied refactors, perf changes and idiom fixes, and checks what they report.

## 4. On return

The run returns `{stopReason, rounds, intentQuestions, flagged}`; every round in `rounds` is committed, or on an unversioned plan written in place. Report the stop reason, then one line per round: refactors applied, perf changes applied with their estimates, idiom fixes applied, review fixed/declined, fresh Medium+ count, tidy edits, short shas.

- `converged` — the last review found nothing fresh at Medium or above.
- `cap` — rerun `/review-flow` if the per-round Medium+ count was still falling; if it was flat, the reviewer is churning and another run will not help.
- `blocked: …` — relay the agent's reason.

Then list, deduplicated, what the loop left for the user to choose from:

- The intent questions from every step (`intentQuestions`): capabilities, design choices, migration costs and tradeoffs.
- The refactor, perf and idioms findings left below the floor (`rounds[].belowFloor`), which the loop did not apply.
- What the tidy step `flagged`: on code, a defect that a test it wrote exposed and it left unfixed; on a plan, a passage it kept rather than risk losing a fact.

If the workflow errors instead, an agent died; the error names the round and step. The usual cause is a usage limit that Claude Code did not wait out; it waits only in an interactive terminal session (Claude Code workflows doc, "When a run hits your usage limit").

- Leave the tree alone and relaunch once. When the failure notice carries a `<recovery>` call (`scriptPath` plus `resumeFromRunId`), use it: it replays the finished steps and keeps the ledgers. Otherwise run the loop again from § 3. Either way the relaunched step carries the dirty tree forward.
- Report a second failure at the same step instead of relaunching again.
