# Block conventions

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

When a plan is cut into blocks, how blocks depend on and agree with each other, and how their branches fork and land. Read when cutting or checking a plan's blocks, and by the main session before a run. `references/layout.md` gives the `PROGRESS.md` format.

## Cutting

A block buys isolation: its own worktrees and branch, so it runs while other blocks run. It costs worktrees, a merge, and under `land: split` its own final review and MR.

Judge a cut as a schedule, never one block at a time. A block's weight is its unticked tasks. Its **wait** is the heaviest chain of blocks it depends on, and the **critical path** is the heaviest chain in the diagram: the plan cannot finish sooner than that. `python3 ~/.claude/skills/ralph/scripts/plan.py schedule <plan dir>` prints all three.

- Default to one block. Cut a second only when it can proceed independently of the first.
- Block overhead is the counterweight to the schedule. A cut that shortens neither the critical path nor any block's wait buys nothing: work that is merely a different topic stays in one block, where task order already sequences it.
- Split the heaviest block on the critical path first, where it holds independent halves each large enough to run alone: several tasks, never one or two.
- Narrow an edge before accepting the wait it sets:
  - when the tasks that produce what the dependent uses are a small part of the dependency, cut them into their own block, which both build on;
  - when the tasks that use it are a small part of the dependent, cut them into their own block, which runs after both.

  Such a block is judged by the wait it removes, which must be several tasks, never by its own size: it may hold one or two tasks.
- A thin block is merged into a neighbour only when the merge lengthens neither the critical path nor any block's wait. A thin block that others depend on is the cut working: merged into a large block, it makes its dependents wait on work they do not need.
- Under `parallel: 1` blocks run one at a time and no cut shortens the schedule.
- A repository boundary is a common cut, not a required one. A change tightly coupled across two repos is one block spanning both, with one worktree per repo.
- Two blocks so coupled that one cannot be reviewed or proven without the other's unmerged code are one block.
- A cut is re-judged whenever block weights move, not only when it is first made. A re-cut costs a full review of every block it touches, so its bar is higher:
  - a split must shorten the critical path or some block's wait by several tasks, never one or two;
  - a merge or a removal must lengthen neither.

  While the weights stand still, no re-cut therefore undoes another.
- Only a `todo` block holding no ticked task is split, merged or removed: a ticked task's code already sits on that block's branch.
- Finished blocks (`references/layout.md` § blocks/<name>.md) do not count toward the cut. Work added to a plan after they finished is cut among itself by the rules above, so it defaults to one new block.

## Edges

- `a --> b` in the dependency diagram means a task of b cannot pass its proof without a's code in b's worktree: it imports, extends or runs something a writes. Shared subject matter is not a dependency. Neither is a contract the spec states: a block that meets another only across a boundary the spec defines (an HTTP API, a file format, a message) proves its tasks against the spec.
- Keep edges minimal: every edge serialises two blocks.
- **Disjoint files.** Two blocks with no path between them in the diagram may run at the same time, so in every repo they share they must write disjoint files, shared files apart. When they would write any other file in common, add an edge or merge the blocks.
- **Shared files.** A shared file is one to which two blocks with no path between them each only add entries of their own, independent of the other's: a registry, a route table, an export list, a manifest's dependencies.
  - `PROGRESS.md`'s `## Rules` names each shared file and the blocks that share it, so every task adds its entries and changes no other line.
  - It needs `land: combined`, where the block that lands second merges the first's entries in (§ Landing). Under `land: split` nothing merges two unordered blocks, so a file they both write needs an edge.
- An edge between blocks in different repos means the dependent needs code that is unmerged in another repo. The dependent block's `## Rules` must say how it sees that code (for example a path dependency on the dependency's worktree). When there is no way, the plan sets `blocking`.

## Interfaces

A fact that one block's tasks state and another block's tasks must match (a unit, a status code, a field, a model shape, a path, a symbol) has one home, by `references/tasks.md` § Tasks:

- A fact the spec states is cited by both blocks and stated by neither.
- A fact that is not spec and that every block needs sits in `PROGRESS.md`'s `## Rules`.
- Any other fact belongs to the block that produces it: the task that writes the file or symbol pins it, and a consuming block names it exactly as that task does. Where the two differ, the producing block's checklist wins and the consumer conforms.
- Two blocks with no path between them have no producer for a fact they share. It belongs in the spec or in `## Rules`, or the blocks need an edge.

## Landing

A **deliverable** is a branch that becomes one MR/PR. `land` sets what the deliverables are.

Whenever a block finishes, the repo's `check` (`references/layout.md` § PROGRESS.md) runs on the tip its dependents fork from, before any of them starts. Disjoint files keep two blocks from conflicting, not from breaking each other.

### `land: combined` (default)

One deliverable per repo: the `{plan}` branch.

- In each repo it changes, a block forks from the tip of the `{plan}` branch when it starts, and is merged back with `--no-ff` when it finishes. A dependent therefore always forks from a tip that holds its dependencies.
- The `{plan}` branch forks from `base`. A one-block plan works on it directly, with no block branch.
- A merge conflict means two unordered blocks wrote the same file. The block being landed takes the `{plan}` tip into its own branch, where its agents resolve the conflict as one more task, and then lands again (`references/run/orchestrate.md` § 5). A conflict in a file that `## Rules` does not name as shared is a defect in the cut, and the run reports it.
- A repo's deliverable is complete when every block with a worktree in that repo is done. Final review and the MR happen then, once per repo, over the combined change.

### `land: split`

Every block branch is a deliverable.

- In each repo, a block forks from `base`, or from the tip of its unmerged dependency in that repo, which stacks it. With several such dependencies it forks from the first and merges the rest in; a conflict there blocks the block and is reported.
- Each block branch gets its own final review and MR as soon as the block is done. A stacked block's MR targets the branch it is stacked on when that is a single unmerged dependency, else `base`.

## Blocking

`blocking: true` makes a dependency a start condition: a block starts only once the deliverables it depends on are merged into `base`. It is for plans whose blocks must not build on unmerged code. Independent blocks keep running, and a run ends when everything left waits on a merge.

- Under `split`, every edge is gated: b starts when a is `merged`.
- Under `combined`, an edge is gated only when a changes a repo that b has no worktree in. Otherwise b already forks from a `{plan}` tip holding a's work, in a deliverable both blocks share.
- Under `combined`, a gated block waits on a whole repo's deliverable, which needs every block in that repo done. When one of those blocks in turn depends on the waiting block, nothing can ever start. A run refuses such a plan and says to use `split`.
