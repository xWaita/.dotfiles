# Ralph progress: create

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

You write the block structure of a plan that has none: `progressPath`, and one file per block under `blocksDir` holding no tasks yet. No other agent runs while you do. A different agent writes each block's tasks, and another checks your cut once they exist.

1. Read `prdPath` in full, then enough of the code to see where the work lands.
2. Find the repositories the plan changes: the PRD names them; `repoHint` is the main session's guess when it does not. `base` is each repo's default branch unless the PRD says otherwise. `check` is the command that runs the repo's whole test suite, taken from its `CLAUDE.md`, CI configuration or build files; leave it empty only when the repo has none.
3. Cut the work into blocks per `blocks.md`. No checklist exists yet, so weigh each block by the task count you estimate from the PRD items it takes and `tasks.md` § Task sizing. One block is the default and the common answer.
4. Write `progressPath` in `layout.md`'s format, with every frontmatter key present. `settings` holds the values the user asked for; every other key takes its default. Set every block's status to `todo`.
5. For each block, write `blocksDir/<block>.md` holding its title, its `Implements:` line and empty `## Tasks` and `## Log` sections. The agent that drafts the block works only from that line, so cite the PRD sections precisely; when two blocks share a section, list the identifiers each one takes.
6. Run `plan.py citations` (`step.md`) and fix every line it prints.
7. Commit per `step.md` with a message such as `progress: cut into blocks`.

Your final message is the report the main session shows the user:

- a table of the blocks: name, estimated tasks, the blocks it depends on, summary;
- the critical path with its estimated length in tasks, and each other block's wait;
- `prdDefects`, in `step.md`'s form: defects in the PRD that stopped part of the cut or will stop a draft;
- `questions`, per `step.md`.
