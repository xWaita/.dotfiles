# Review flow: tidy, code target

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

- Scope: the tests, comments, docstrings and documentation that `since` leaves in scope, per `round.md`. Leave everything else alone, the code under test included.
- Tests: invoke the `testing` skill through the Skill tool and check the tests in scope against it. Fix every mismatch: add a missing test for a high-signal risk the target introduces, delete a low-signal or brittle test, move a mock from inside the system to its boundary.
- Comments, docstrings and documentation: check those in scope against the documentation rules of the `CLAUDE.md` files in force, `repoDir`'s included, and against the skill for the files' language when one exists (`python`, `rust`). Fix every breach.
- When a test you add fails because the target is wrong, leave the test out and flag the defect: its fix changes behavior, which belongs to the review step.
- When the target has a formatter and tests, run them over what you changed.
- Commit message example: `tidy: drop the getter tests in sync`.
