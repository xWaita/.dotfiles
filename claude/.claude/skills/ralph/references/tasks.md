# Task conventions

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

What a task in a block's checklist pins, and how large it is. Read when drafting, reviewing, compacting or implementing a checklist. `references/layout.md` gives the task format.

## Tasks

Structure the checklist as phases of features, each feature a working unit including any required tests.

- Every spec item the block implements is implemented by some task, and every task traces back to a spec item through its `Spec:` line (`references/layout.md` § blocks/<name>.md). Deferred items get no task; a task touching a surface a deferred item shapes must leave that item buildable without reworking the task's output.
- Every decision has one home, so a task handles a fact by the first of these that fits:
  1. **The spec states it: cite it.** The `Spec:` line names the section and the identifiers the task builds, and the task never restates them. A copy drifts from its source, and the implementing agent reads the cited section anyway.
  2. **The spec should state it and does not: it is a spec defect.** That covers behavior a user or outside consumer sees, a persisted or wire data shape, an external API and an invariant the design relies on. Until the spec states it, the task that produces the fact pins an answer marked `(provisional)`, so the plan is never without one; then the citation replaces the pin.
  3. **Anything else: pin it.** Exact file paths, private symbols and their signatures, where new code attaches to existing code, existing utilities to reuse with their paths, and where the tests go. The implementing agent cannot ask a follow-up question, so anything left unstated is guessed silently. Exception: a decision the existing code already settles unambiguously need not be pinned.
- A task that uses another block's output names it as the producing block's task does (`references/blocks.md` § Interfaces).
- Name the command or test that proves each task done. It must fail while the task is unimplemented, or it proves nothing.
- Mark an ordering dependency only where one really exists.
- Include steps for setting up infra shared by related tasks (e.g. test helpers for tasks that implement similar API methods).
- A fact several tasks need is stated once in the block's `## Rules`, or in `PROGRESS.md`'s `## Rules` when several blocks need it, not per task.

## Task sizing

One task is one implementing agent and one commit in each repo it changes. Three forces set the size, and only the middle of that range satisfies all three.

- **Floor — the restart.** The agent starts cold and re-reads the spec, the block file, and the code the task touches before writing a line. It pays that whatever the task's size, so a task that adds one struct field spends its whole context arriving. Merge it into the task that uses the field.
- **Floor — the proof.** The task's proof is the only judgment the code gets before an unattended commit, and a change with no caller and no test gives it nothing to judge. A task must produce a change whose correctness its proof decides.
- **Ceiling — the arc.** One agent implements, formats, tests, ticks and commits, in one context that also has to hold the code around the change. A task spanning many modules fills that window before the work is done.

Under `task-review` a second agent reviews the task's diff, fixes every finding, re-tests and commits. The diff must then be decidable on its own, and fit that agent's window together with its fixes.

Calibrate to a working commit: one to three source files and a test file. Several behaviors in one commit is fine; a behavior you cannot name is not. Measure a task's footprint from the code it touches, not from its own file list. A task that changes two repos is committed once in each, so it counts double against the ceiling.

- **Split over the ceiling.** An over-ceiling task splits into parts that are each above the floor and each carry their own proof. Renumber, then repoint every task-id reference within the block file; nothing outside it cites one. Since every part stays above the floor, merge-by-budget below never undoes a split.
- **Merge by budget, not by topic.** Tasks each under the floor, too small for their own agent, share one checkbox, as many as fit under the ceiling, even when unrelated: the cost being managed is the cold start, which does not care whether the tasks are topically linked.
  - Keep the merged diff reviewable as separable units: pair work that shares a skill and a test style (pure functions with hand-built tests, serde types with parse tests, a verbatim port). Keep apart tasks that each spend their context reading a large foreign API: the ceiling, not the floor, binds there.
  - A merged checkbox lists each constituent task as its own sub-bullet with its files, behavior and proof, so the seams stay visible and each unit is reviewed on its own terms.
  - One command must still prove the merged task (parametrize similar test cases, pair boilerplate with the code that uses it).

Below the floor for a whole plan, skip ralph: a change smaller than one task pays a cold start and a review loop for nothing, so make it inline.
