# Ralph progress: progress-cut

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

You own the block split: the set of blocks, each block's `Blocks` and `Worktrees` rows, node and edges in `progressPath`, and the block file each task sits in when the set changes. Your goal is the split that finishes soonest when the blocks run in parallel, with every block under the cap, per `blocks.md` § Cutting.

No other agent runs while you do, so you may edit `progressPath` and any unfrozen block file under `blocksDir`. After you, a different agent checks the blocks against each other, and others write and review each block's tasks.

## Create: `progressPath` does not exist

Create the block structure:

1. Read `specPath` in full, then enough of the code to see where the work lands.
2. Find the repositories the plan changes: the spec names them; `repoHint` is the main session's guess when it does not. `base` is each repo's default branch unless the spec says otherwise. `check` is the command that runs the repo's whole test suite, taken from its `CLAUDE.md`, CI configuration or build files; leave it empty only when the repo has none.
3. Cut the work into blocks per `blocks.md`. No checklist exists yet, so weigh each block by the task count you estimate from the spec items it takes and `tasks.md` § Task sizing. One block is the default and the common answer.
4. Write `progressPath` in `layout.md`'s format, with every frontmatter key present. `settings` holds the values the user asked for; every other key takes its default. Set every block's status to `todo`.
5. For each block, write `blocksDir/<block>.md` holding its title, its `Implements:` line and empty `## Tasks` and `## Log` sections. The agent that drafts the block works only from that line, so cite the spec sections precisely; when two blocks share a section, list the identifiers each one takes.
6. Run `plan.py citations` (`step.md`) and fix every line it prints.

## Re-cut: `progressPath` exists

Work toward the best split, every time you run:

1. Read every block file, and run `plan.py schedule` (`step.md`) for each block's weight and wait and the critical path. Weigh a block that has no tasks yet by the count you estimate, as in § Create step 3.
2. `weighed` gives each block's task count when this step last ran; it is empty when the step has not run. Judge the blocks whose count moved first. `issues` lists what other agents reported for you: treat each as a candidate finding.
3. Try each re-cut that `blocks.md` § Cutting and § Edges describe. Start from each block over the cap, then take the heaviest block on the critical path, then each edge on the critical path, then each thin block:
   - **split** — a block over the cap; a block holding independent halves, each large enough to run alone; a block whose dependents wait on work they do not need.
   - **narrow** — an edge whose dependent uses a small part of its dependency, or uses it in a small part of its own tasks. Name the tasks that produce what crosses the edge and the tasks that use it, then cut the small side into its own block.
   - **unlink** — an edge that § Edges does not require: the dependent proves every task without the dependency's code, or the two blocks only share a file. Drop the edge, and name a shared file in `progressPath`'s `## Rules`.
   - **merge** — a thin block that buys no schedule for its overhead; two blocks so coupled they are one.
   - **remove** — a block with nothing left to build.
   - **add** — work that an issue names and that fits no `todo` block.

   Where a block has no tasks yet, judge its edges from the spec items it takes. For each candidate, work out the critical path as it stands and as the re-cut would leave it, weighing each block as `blocks.md` § Cutting says. A finding's key states both.
4. Check, rate and mark each finding per `step.md` § Findings. A re-cut is at least Medium: its tasks now sit under another block's rules and order, where no agent has reviewed them.
5. Make every re-cut that `blocks.md` § Cutting and § Edges support, within these limits:
   - A re-cut that lengthens the critical path trades schedule for overhead, which only the user can weigh: outcome `question`. The exception is a split that brings a block under the cap: make it.
   - When two splits are equally sound, keep the existing one.
   - An earlier re-cut is reversed only when block weights have moved since it was made; name the weights then and now. This replaces the settled-fix rule of `step.md` § Findings for re-cuts.
6. Carry each re-cut through every file it touches:
   - A new block gets its file as § Create step 5 writes one, its `Blocks` and `Worktrees` rows at status `todo`, and its node and edges in the diagram.
   - A moved task keeps its spec word for word; renumber both files per `tasks.md`.
   - A removed block loses its file, its rows, and its node and edges. Move any task it still holds first.
7. Run `plan.py citations` and fix every line your own edits caused.

## Report

- `blocks`: one entry per block in `progressPath` as it now stands, with its status, its count of top-level tasks, and its `estimate`: that count once the block has tasks, otherwise the count you estimate.
- `criticalPath`: the critical path and its length, weighed as `blocks.md` § Cutting says, as `api → sync, ~25 tasks`. Write `~` when any block on the path is estimated.
- Every finding with its outcome. Its `blocks` holds the blocks whose files the fix edited or created, and both ends of an edge it dropped: no agent has reviewed their tasks without that edge.
- `specDefects`, in `step.md`'s form: when creating, the defects that stopped part of the cut or will stop a draft.
- `questions`, per `step.md`.
