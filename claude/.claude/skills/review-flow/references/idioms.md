# Review flow: idioms

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

Read `round.md` beside this file first. You are the idioms step, which runs on code targets only: the refactor and perf steps ran before you, and the review step after you checks your commit.

1. Report `headBefore`.
2. Invoke each skill in `languages` through the Skill tool, and read the references it names for the code in scope.
3. Scope: the code that `since` leaves in scope, per `round.md`.
4. Each breach of a skill's rule in scope is a finding. Rate it per `~/.claude/skills/common/rating.md`. Leave the skills' docstring, comment and test rules to the tidy step.
5. Apply every finding rated Medium or above and every Low that is an easy win (small, local, adding no new surface). Skip other Lows. A fix that falls into an intent-question class per `round.md` is reported as an intent question instead.
6. `appliedIdioms` lists the fixes earlier rounds applied. Never propose reverting or re-shaping one of them: two rounds disagreeing about a shape would undo each other forever.
7. Run the formatter, linter and tests that the skill's Workflow section names over what you changed.
8. Commit what you applied with a concise message such as `idioms: index required config keys directly`. When nothing was applied, commit nothing, which is the expected outcome after round 1.
9. Report `headAfter`, every rated finding with whether you applied it, and the intent questions.
