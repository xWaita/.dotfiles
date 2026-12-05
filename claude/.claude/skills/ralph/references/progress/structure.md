# Ralph progress: structure

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

You own the block structure: `progressPath`, which block each task sits in, and whether the blocks agree with each other. No other agent runs while you do, so you may edit any unfrozen block file under `blocksDir`. The files you own, for `shaBefore` and `shaAfter`, are `progressPath` and `blocksDir`.

1. Report `shaBefore`. Read every block file, and run `plan.py schedule` (`step.md`) for each block's weight and wait and the critical path.
2. `issues` lists what the per-block agents reported for you: treat each as a candidate finding. `changes` lists, per block, what this pass wrote into it: check the interfaces those entries touch before the rest.
3. Judge the whole structure against `blocks.md` and `layout.md`, every time you run. Look for:
   - **cut** — per `blocks.md` § Cutting, judged as a schedule: the heaviest block on the critical path holding independent halves; a block whose dependents wait on work they do not need; a block that buys no schedule for its overhead; two blocks so coupled they are one.
   - **edge** — a dependency the diagram lacks, or an edge naming no real dependency.
   - **isolation** — two blocks with no path between them writing the same file. Compare their tasks' `Files:` lists, and the PRD where a block has no tasks yet.
   - **interface** — per `blocks.md` § Interfaces: along each edge, what the dependent's tasks name from the dependency against what the dependency's tasks pin; two blocks stating one fact differently; a fact two unordered blocks share.
   - **coverage** — an in-scope PRD item that the code does not hold yet and no unfinished block's `Implements:` covers, or one that two unfinished blocks cover. On a versioned plan, `git log -p --since='<finished> 00:00' -- <prdPath>` shows what the PRD gained since a block finished.
   - **worktree** — a `Repos` or `Worktrees` row missing, wrong against the repositories on disk, or not following the naming in `layout.md`; a `check` that is empty while the repo has a test suite, or that does not run from the repo root.
4. Check, rate and mark each finding per `step.md` § Findings. A fix that moves a task between blocks, or splits or merges blocks, is at least Medium: the task now sits under another block's rules and order, where no agent has reviewed it.
5. Fix every real finding, within these limits:
   - **Interface.** Edit the consumer's task to match the producer's, per `blocks.md` § Interfaces. A fact the PRD should state goes to `prdDefects` instead.
   - **`countOpen` true.** You may split and merge blocks and add a block for uncovered work that fits no `todo` block. A new block gets its file as `create.md` step 5 beside this file writes one, its `Blocks` and `Worktrees` rows at status `todo`, and its node and edges in the diagram. A moved task keeps its spec word for word; renumber both files per `tasks.md`.
   - **`countOpen` false.** The set of blocks is fixed: a finding whose fix would add, remove, split or merge a block gets outcome `question`. You may still move a task between existing blocks, and extend a `todo` block's `Implements:` line to cover an uncovered item; that block's next review writes the task.
   - **Schedule.** A change to the cut that lengthens the critical path or any block's wait trades schedule for overhead, which only the user can weigh: outcome `question`, stating the critical path and each affected wait before and after.
   - Never bend the cut to make a finding go away. When two cuts are equally sound, keep the existing one.
6. Run `plan.py citations` (`step.md`) and fix every line your own edits caused.
7. Commit the fixes per `step.md`, with the prefix `structure`.

Report:

- `shaAfter`.
- `blocks`: one entry per block in `progressPath` as it now stands, with its status, its count of top-level tasks and its count of unticked ones. The next pass works from this list.
- Every finding with its outcome, and in its `blocks` the blocks whose files the fix edited or created.
- `prdDefects` and `questions`, per `step.md`.
