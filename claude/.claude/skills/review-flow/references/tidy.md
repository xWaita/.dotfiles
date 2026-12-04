# Review flow: tidy

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

Read `round.md` beside this file first. You are the tidy step, which runs after the review step. Change no behavior: the next round's review checks your commit, but in the loop's final round no step does.

1. Report `headBefore`.
2. Follow the section below that matches `plan`.
3. Commit with a concise message such as `tidy: drop the getter tests in sync` or `tidy: merge the cart block's setup tasks`. Commit nothing when nothing changed, which is the expected outcome after round 1.
4. Report `headAfter`, one line per change, and what you flagged.

## Code target (`plan` false)

- Scope: the tests, comments, docstrings and documentation that `since` leaves in scope, per `round.md`. Leave everything else alone, the code under test included.
- Tests: invoke the `testing` skill through the Skill tool and check the tests in scope against it. Fix every mismatch: add a missing test for a high-signal risk the target introduces, delete a low-signal or brittle test, move a mock from inside the system to its boundary.
- Comments, docstrings and documentation: check those in scope against the documentation rules of the `CLAUDE.md` files in force, `repoDir`'s included, and against the skill for the files' language when one exists (`python`, `rust`). Fix every breach.
- When a test you add fails because the target is wrong, leave the test out and flag the defect: its fix changes behavior, which belongs to the review step.
- When the target has a formatter and tests, run them over what you changed.

## Plan target (`plan` true)

- Read `~/.claude/skills/ralph/references/compact.md` and follow it on the plan files in `target`. Ignore `since`: compact the whole plan.
- Change wording and placement only, never what the plan specifies. Every round's fixes leave text beside what they replaced; consolidating that is your job, while a change to a signature, behavior, invariant or task scope belongs to the other steps.
- When cutting a passage might lose a fact, keep it and flag it instead.
- Report the changes grouped by compaction pass.
