# Ralph progress: block-draft

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

You write the checklist of the block named `block`. Its file, `blockPath`, holds an `Implements:` line and no tasks yet. A different agent reviews your draft in the next pass, and no compaction runs before then. `blockPath` is the only file you write.

1. Read the spec sections `Implements:` names, then the code they spec against: a task pins paths, symbols and utilities that must exist, and only the code shows which do.
2. Write the block's `## Tasks`, and a `## Rules` section where several tasks share a fact, to the conventions `step.md` names. Size each task per `tasks.md` § Task sizing as you write it.
3. Cite what the spec states and pin only what `tasks.md` § Tasks says to pin: every later review inherits the size of your draft. Where the spec lacks a fact it should state, report it in `specDefects` and pin the answer the code suggests, marked provisional as `tasks.md` says.
4. Stay inside the block. Work under another block's `Implements:` is that block's. When an item of yours cannot be built without code another block writes and the diagram has no edge from that block to yours, report it in `progressIssues`; never add the missing work to your own checklist.
5. Walk the spec items under `Implements:` one by one, deferred items included. Coverage matters most: the review corrects guesses, wording and sizing, but a spec item the draft leaves out is found only by a walk you are best placed to do now.
6. Run `plan.py citations` and `plan.py size` (`step.md`) and fix every line that names `blockPath`.
7. Report the number of top-level tasks written, `specDefects`, `progressIssues` and `questions`.
