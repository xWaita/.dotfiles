# Task conventions

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

What a task in a block's checklist pins, and how large it is. Read when drafting, reviewing, compacting or implementing a checklist. `references/layout.md` gives the task format.

## Tasks

Each task is a working unit, its tests included.

- Every spec item the block implements is implemented by some task, and every task traces back to a spec item through its `Spec:` line (`references/layout.md` § blocks/<name>.md). Deferred items get no task; a task touching a surface a deferred item shapes must leave that item buildable without reworking the task's output.
- Every decision has one home, so a task handles a fact by the first of these that fits:
  1. **The spec states it: cite it.** The `Spec:` line names the section and the identifiers the task builds, and the task never restates them. A copy drifts from its source, and the implementing agent reads the cited section anyway.
  2. **The spec should state it and does not: it is a spec defect.** That covers behavior a user or outside consumer sees, a persisted or wire data shape, an external API and an invariant the design relies on. Report it. Until the spec states it, the task that produces the fact pins an answer, so the plan is never without one; then the citation replaces the pin.
  3. **The implementing agent cannot decide it well alone: pin it.** That agent cannot ask a question, so the task states a fact when one of these holds:
     - **It crosses the task.** Another task or block names it: a file path, a symbol a later task calls, a fixture. Two agents must agree on it.
     - **It attaches to existing code.** Where the new code hooks in and which existing utility to reuse, with their paths.
     - **It is a trap.** A fact about existing code or a library that contradicts the obvious approach, and that the task's proof would not catch.
  4. **Anything else belongs to the implementing agent: leave it out.** A private helper and its signature, a control-flow or concurrency mechanism, a data structure internal to one file, how a test arranges its case. That agent has the code in front of it and a proof to run. The plan's author has neither, so a pinned implementation is an unverified one. A decision the existing code already settles is never pinned either.
- A task that uses another block's output names it as `references/blocks.md` § Interfaces says.
- A pin states the decision. It carries a reason, in one clause, only where the agent would otherwise undo it, and never the defect a review found.
- A task names its test file. It names a test case only where the case is a trap under rule 3: one the agent would not write from the cited spec.
- A top-level task is at most 250 words; `python3 ~/.claude/skills/ralph/scripts/plan.py size <plan dir>` prints each unticked task over that. Cut from such a task what rule 4 leaves out. The budget measures a task's text, never its work: only § Task sizing decides a split.
- Name the command or test that proves each task done. One that would pass with none of the task's files written proves nothing.
- A fact several tasks need is stated once in the block's `## Rules`, or in `PROGRESS.md`'s `## Rules` when several blocks need it, not per task.

## Task sizing

One task is one implementing agent and one commit in each repo it changes. Three forces set the size.

- **Floor — the restart.** The agent starts cold and re-reads the spec, the block file, and the code the task touches before writing a line. It pays that whatever the task's size, so a task that adds one struct field spends its whole context arriving. Merge it into the task that uses the field.
- **Floor — the proof.** The task's proof is the only judgment the code gets before an unattended commit, and a change with no caller and no test gives it nothing to judge. A task must produce a change whose correctness its proof decides.
- **Ceiling — the arc.** One agent implements, formats, tests, ticks and commits, in one context that also has to hold the code around the change. A task spanning many modules fills that window before the work is done.

Under `task-review` a second agent reviews the task's diff, fixes every finding, re-tests and commits. The diff must then be decidable on its own, and fit that agent's window together with its fixes.

Calibrate to a working commit: one to three source files and a test file. Several behaviors in one commit is fine; a behavior you cannot name is not. Measure a task's footprint from the code it touches, not from its own file list.

- **Split over the ceiling.** An over-ceiling task splits into parts that are each above the floor and each carry their own proof. Renumber, then repoint every task-id reference within the block file; nothing outside it cites one.
- **Merge under the floor.** A task under the floor joins the task that uses its output. Where no task does, it joins its neighbours, as many as fit under the ceiling: the cost being managed is the cold start. The merged task keeps one sub-bullet per part with its files and behavior, and one command proves it.
