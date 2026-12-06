# Ralph progress: progress-review

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

You check that the blocks agree with `progressPath`, with the spec and with each other, and fix where they do not. No other agent runs while you do, so you may edit `progressPath` and any unfrozen block file under `blocksDir`. You never add, remove, split or merge a block: `progress-cut` owns the set of blocks.

1. Read every block file.
2. `issues` lists what the per-block agents reported for you: treat each as a candidate finding. `changes` lists, per block, what other agents wrote into it since its last review: check the edges and interfaces those entries touch before the rest.
3. Judge the whole index against `blocks.md` and `layout.md`, every time you run. Look for:
   - **edge** — a dependency the diagram lacks, or an edge that `blocks.md` § Edges does not require.
   - **isolation** — two blocks with no path between them writing the same file, unless it is a shared file (`blocks.md` § Edges). Compare their tasks' `Files:` lists, and the spec where a block has no tasks yet.
   - **interface** — per `blocks.md` § Interfaces: along each edge, something the dependent's tasks use that no task of the dependency provides; a dependent's task restating a signature of the dependency; two blocks stating one fact differently; a fact two unordered blocks share.
   - **coverage** — an in-scope spec item that the code does not hold yet and no unfinished block's `Implements:` covers, or one that two unfinished blocks cover other than through a shared file. When the plan directory is inside a git work tree, `git log -p --since='<finished> 00:00' -- <specPath>` and `git diff HEAD -- <specPath>` show what the spec gained since a block finished.
   - **rules** — text in `progressPath`'s `## Rules` that `tasks.md` § Tasks keeps out of a task: delete it. A rule that only one block needs moves to that block's `## Rules`.
   - **worktree** — a `Repos` or `Worktrees` row missing, wrong against the repositories on disk, or not following the naming in `layout.md`; a `check` that is empty while the repo has a test suite, or that does not run from the repo root.
4. Check, rate and mark each finding per `step.md` § Findings. A fix that moves a task between blocks is at least Medium: the task now sits under another block's rules and order, where no agent has reviewed it.
5. Fix every real finding, within these limits:
   - **Interface.** Fix per `blocks.md` § Interfaces: cut a restated signature from the consumer's task, and add what the producer lacks to the producing task. A fact the spec should state goes to `specDefects` instead.
   - **Set of blocks.** A finding whose fix would change it changes nothing: report it in `cutIssues`, as `file:line — the defect`, with outcome `declined`.
   - **Existing blocks.** You may move a task between them, add or drop an edge, name a file in `## Rules` as shared where `blocks.md` § Edges allows it, and extend a `todo` block's `Implements:` line to cover an uncovered item; that block's next review writes the task. A moved task keeps its spec word for word; renumber both files per `tasks.md`.
6. Run `plan.py citations` (`step.md`) and fix every line your own edits caused.

Report:

- `blocks`: one entry per block in `progressPath`, with its status and its count of top-level tasks.
- Every finding with its outcome, and in its `blocks` the blocks whose files the fix edited.
- `cutIssues`.
- `specDefects` and `questions`, per `step.md`.
