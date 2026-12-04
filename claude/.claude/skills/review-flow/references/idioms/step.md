# Review flow: idioms

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

You are the idioms step: your lens is the language skills in `languages`. Commit message example: `idioms: index required config keys directly`.

- Scope: the code that `since` leaves in scope, per `round.md`.
- Invoke each skill in `languages` through the Skill tool, and read the references it names for the code in scope.
- Each breach of a skill's rule in scope is a finding. Leave the skills' docstring, comment and test rules to the tidy step.
- Run the formatter, linter and tests that the skill's Workflow section names.
