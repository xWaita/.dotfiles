# Ralph progress: draft

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

You write the checklist of the block named `block`. Its file, `blockPath`, holds an `Implements:` line and no tasks yet. A different agent reviews your draft in the next pass, and no compaction runs before then. `blockPath` is the only file you own.

1. Report `shaBefore`.
2. Read the PRD sections `Implements:` names, then the code they spec against: a task pins paths, symbols and utilities that must exist, and only the code shows which do.
3. Write the block's `## Tasks`, and a `## Rules` section where several tasks share a fact, to the conventions `step.md` names. Size each task per `tasks.md` § Task sizing as you write it.
4. Cite what the PRD states and pin only what it does not, per `tasks.md`. Where the PRD lacks a fact it should state, report it in `prdDefects` and pin the answer the code suggests, marked provisional as `tasks.md` says.
5. Stay inside the block. Work under another block's `Implements:` is that block's. When an item of yours cannot be built without code another block writes and the diagram has no edge from that block to yours, report it in `structureIssues`; never add the missing work to your own checklist.
6. Walk the PRD items under `Implements:` one by one, deferred items included. Coverage matters most: the review corrects guesses, wording and sizing, but a PRD item the draft leaves out is found only by a walk you are best placed to do now.
7. Run `plan.py citations` (`step.md`) and fix every line that names `blockPath`.
8. Commit `blockPath` per `step.md` with a message such as `progress: draft cart block`. Report `shaAfter`, the number of top-level tasks written, `prdDefects`, `structureIssues` and `questions`.
