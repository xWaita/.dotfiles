# Review flow: the lens steps

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

The procedure the refactor, perf and idioms steps share. Each applies one lens to the target: the step file listed after this one. Whatever that file adds to a step below is part of that step. The steps after yours build on your commit, and the review step checks it.

1. Report `headBefore`.
2. Read and hunt as the step file says.
3. Rate each finding per `~/.claude/skills/common/rating.md`. Check each against the code or the plan text, and drop what you cannot point at.
4. Apply every finding rated Medium or above and every Low that is an easy win (small, local, adding no new surface). Such a Low is a real finding when it improves the target's quality: never skip it as too small. Skip other Lows. A fix in an intent-question class is never applied, per `round.md`.
5. Never lower the bar to produce a finding: apply only real ones. A round with nothing to apply is the expected outcome, and a lens usually goes quiet long before the review step does.
6. `applied` lists the fixes this step applied in earlier rounds. Never propose reverting or re-shaping one of them: two rounds disagreeing about a shape or a value would undo each other forever.
7. When the target has a formatter and tests, run them over what you changed.
8. Commit what you applied with a concise message that starts with the step's name, like the step file's example.
9. Report `headAfter`, every rated finding with whether you applied it, and the intent questions.

On a plan target:

- Before step 2, read `~/.claude/skills/ralph/references/prd.md` and `tasks.md` and, for a plan directory, `blocks.md` and `layout.md` beside them: the conventions the plan is judged against.
- Review the plan files together as one design.
- A fix is an edit to the plan files under those conventions: it rewrites the text it replaces rather than adding beside it.
