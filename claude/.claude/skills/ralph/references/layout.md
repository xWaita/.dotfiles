# Plan layout

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

The files of a ralph plan, their formats and who may write each. Read by every agent that touches a plan.

## Contents

- Plan directory
- Unversioned and versioned plans
- PROGRESS.md
- blocks/<name>.md
- Write ownership
- Log
- Other shapes

## Plan directory

```
<plan dir>/
  SPEC.md            spec: target state only
  PROGRESS.md       index: settings, repos, blocks, worktrees, dependency diagram, plan-wide rules
  blocks/<name>.md  one block: scope, rules, task checklist, Log
  PRD.md            optional: the plan summarised for stakeholders, derived from SPEC.md
```

- Always this shape. A plan that needs no split is one block.
- `PRD.md` exists only when the user asked for one, and is written for people (`prd.md`). Review, compaction and the loops never read or edit it.
- `{plan}` is the plan directory's name. `{block}` is the block file's stem. Both are kebab-case, since they form branch names.
- A **block** is one ralph loop: a task checklist implemented one task at a time in its own worktrees. Blocks form a DAG and unordered blocks run in parallel.

## Unversioned and versioned plans

A plan is **versioned** when `git -C <plan dir> rev-parse --is-inside-work-tree` succeeds.

- **Unversioned**: `~/.claude/ralph/{plan}/`, the default, for smaller straightforward work. Nothing there is committed, so `refine spec` keeps no checkpoints.
- **Versioned**: any directory inside a git work tree, when the user names one, such as `<repo>/ralph/{plan}/`. `refine spec` commits its plan edits by path at each step. The main session commits the plan directory by path when `create progress` or `refine progress` ends, and when a block finishes.
- A one-block, one-repo plan may sit inside that block's worktree; its plan files then ride each task's commit. Any other plan must sit outside every block worktree: another block's ticks would dirty that tree and read as an interrupted task.

## PROGRESS.md

````markdown
---
land: combined      # combined: each repo's blocks merge into one {plan} branch | split: every block branch is a deliverable
blocking: false     # true: a block starts only when the deliverables it depends on are merged into base
parallel: 0         # max concurrent blocks; 0 = no cap, 1 = sequential
review: high        # effort of the per-task code-review
final-review: true  # review-flow over each deliverable
mr: true            # push each deliverable and open a draft MR/PR
---
# Checkout

## Repos
| repo | path | base | branch | worktree | check |
|---|---|---|---|---|---|
| api | ~/code/api | main | checkout | ~/worktrees/api/checkout | `uv run pytest` |
| web | ~/code/web | master | checkout | ~/worktrees/web/checkout | `npm test` |

## Blocks
| block | status | finished | summary |
|---|---|---|---|
| schema | done | 2026-01-20 | Order tables and migration |
| payments | running | | Payment provider client and webhook |
| cart | todo | | Cart endpoints and the cart page |
| docs | todo | | API reference |

## Worktrees
| block | repo | branch | worktree |
|---|---|---|---|
| schema | api | checkout-schema | ~/worktrees/api/checkout-schema |
| payments | api | checkout-payments | ~/worktrees/api/checkout-payments |
| cart | api | checkout-cart | ~/worktrees/api/checkout-cart |
| cart | web | checkout-cart | ~/worktrees/web/checkout-cart |
| docs | api | checkout-docs | ~/worktrees/api/checkout-docs |

## Dependencies
```mermaid
graph TD
  schema --> payments
  schema --> cart
  docs
```

## Rules
- <a fact every block needs, stated once>
- `api:src/routes.py` is shared by payments and cart: each adds its own routes and changes no other line.
````

- **Frontmatter**: the only home of a plan's settings. Every key is optional and defaults to the value shown. `references/blocks.md` defines `land` and `blocking`.
- **Repos**: one row per repository the plan changes.
  - `repo`: the short name that blocks and task paths use.
  - `base`: the branch deliverables merge into. It differs per repo.
  - `branch`, `worktree`: the combined `{plan}` branch and its worktree. Leave both empty under `land: split`.
  - `check`: the command that runs the repo's whole test suite from a worktree's root. A run executes it on every tip that blocks fork from or that is published. An empty cell or absent column means the repo has no check.
- **Blocks**: one row per block, in no required order. `finished` is the date the block became `done`, as `YYYY-MM-DD`: empty before then, and kept when the block becomes `merged`. `status` is one of:
  - `todo`: not started.
  - `running`: a block workflow owns it. With no live workflow it is an interrupted block, and rerunning resumes it.
  - `done`: no unticked box remains and its work is committed.
  - `merged`: every deliverable holding its work is merged into `base`.
- **Worktrees**: one row per block per repo it changes, written before the run; the worktrees themselves are created on demand.
  - Branch is `{plan}-{block}`.
  - Worktree is `~/worktrees/<repo path below ~/code>/<branch>`, or `~/worktrees/<repo directory name>/<branch>` for a repo outside `~/code`.
  - A one-block plan under `land: combined` works directly on the `{plan}` branch, so its row repeats the Repos row.
- **Dependencies**: the only statement of block order. Every block is a node, isolated ones included. `a --> b` means b cannot be built without a's code (`references/blocks.md` § Edges). No cycles.
- **Rules**: optional. They bind every task of every block. A file that two unordered blocks both write is named here, as the example shows (`references/blocks.md` § Edges).

## blocks/<name>.md

```markdown
# cart
Implements: §Cart API; §Cart page

## Rules
- <a fact several tasks of this block need, stated once>

## Tasks
- [ ] **T1 — cart endpoints**
  - Spec: §Cart API: `POST /cart/items`, `CartItem`; §Errors: `CartFull`
  - Files: `api:src/cart/routes.py`, `api:tests/test_cart_routes.py`
  - Pin: <what the spec does not state: private symbols, where the code attaches>
  - Reuse: `api:src/db/session.py::get_session`
  - Proof: `api: uv run pytest tests/test_cart_routes.py`

## Log
### 2026-01-15 — T1
- <carry-forward fact>
```

- `Implements:` cites the spec sections the block builds. Every in-scope spec item is either already built or belongs to exactly one unfinished block. The exception is an item that a shared file implements (`references/blocks.md` § Edges): each block that adds entries to the file cites it.
- A task's `Spec:` line cites what the task builds from the spec; `references/tasks.md` says what a task cites and what it pins. Both lines use one grammar:
  - `§` and a spec heading's text verbatim, without its `#` marks. When two headings share that text, qualify it with its parent heading: `§Cart API > Errors`.
  - Optionally `: ` and the identifiers taken from that section, each in backticks and separated by commas. An identifier is a name the section itself uses, and it resolves when it occurs as a whole token under that heading, subsections included.
  - `; ` between sections.
- `python3 ~/.claude/skills/ralph/scripts/plan.py citations <plan dir>` prints every citation in an unfinished block's `Implements:` line or unticked tasks that no longer resolves, and exits non-zero when it prints any.
- `## Rules` is optional and binds every task in the block.
- `## Tasks` is in priority order, highest at the top; tasks run one at a time. `references/tasks.md` defines what a task pins and how large it is.
- Task ids (`T1`, `T2`, …) are local to the block file. Nothing outside the file cites one, the spec included, so renumbering a block touches no other file.
- A path or proof carries a `repo:` prefix when the block changes more than one repo, and none otherwise. A path is relative to the repo root, and a proof runs from the root of that repo's worktree.
- A ticked task is done and committed: never edit, merge or split it. Later tasks build on its code.
- A block is complete when no unticked box remains. The main session then marks it `done`, with its `finished` date, in `PROGRESS.md`.
- A **finished** block is one whose status is `done` or `merged`.
  - Its file records what was built as of its `finished` date: never edit it, and never bring it back in step with the spec, which keeps changing after that date.
  - What a finished block covers is read from the code, not from its checklist or its `Implements:` line.
  - Work that a later spec change needs goes into a new block or a `todo` block, never into a finished one.
  - Once every block is finished, work that is well-scoped, contained and small (about what one or two tasks would hold) needs no block: make it inline, outside the loop.

## Write ownership

Each file has one writer at a time, so nothing in a plan directory is ever merged.

| File | Writer |
|---|---|
| `SPEC.md` | the user and the main session; `refine spec` while it runs; the `spec-apply` step of `refine progress` while it runs |
| `PROGRESS.md` | the main session; the `progress-cut` and `progress-review` steps of `create progress` and `refine progress`, each while it runs |
| `blocks/<name>.md` | the block's own workflow agents while one runs on it; the `progress-cut`, `progress-review` and `spec-apply` (citations only) steps of `create progress` and `refine progress`, each while it runs; `refine spec` (citations only) while it runs; otherwise the main session |
| `PRD.md` | the user; the main session under `create prd` and `update prd` |
| a block's worktrees | the block's run agents |

- In `refine progress`, a block's draft, review and compact agents run one after another, and `progress-cut`, `progress-review` and `spec-apply` each run with no other agent live, so every file still has one writer at a time.
- A run agent writes only its block file and its block's worktrees. When what it built diverges from the spec, it records that in the block's Log; the main session folds it into `SPEC.md` when the block finishes.
- `status` and `finished` are written only by the main session.

## Log

Append a Log entry only when the task surfaced something a future agent needs and can't recover from `git log --stat <commit>` or the code itself. Entries go in chronological order, newest at the bottom, under the block file's `## Log`:

```
### YYYY-MM-DD — T<n>
- One bullet per non-obvious carry-forward fact. No prose, no preamble.
```

Skip:

- "Implemented T3" or what was built: the checkbox and commit message cover it.
- File-by-file changelogs: `git log -1 --stat` is authoritative.
- Standard tooling behaviour (uv resolves workspaces, ruff reformats, pytest collects, etc.).
- Restating the spec or the task description.

Keep:

- Library/API gotchas a future agent would re-derive the hard way (e.g. `model_validator(mode="before")` mutates the dict before `frozen=True` takes effect).
- Cross-task constraints surfaced mid-implementation (e.g. "T7 must repoint the notebooks importing `stats.utils.plot` to `plotting.*`").
- Decisions that diverge from the spec or override its mapping table. State what was built instead, so the main session can fold it into the spec.
- A `(provisional)` pin that was built: the spec does not state that fact yet, so the main session folds it in.

## Other shapes

- **Pre-block plan**: a `PROGRESS.md` holding a task checklist, with no `blocks/` beside it. Convert it before any other work: move the checklist, its shared rules and its Log into `blocks/{plan}.md` in the format above, then write `PROGRESS.md` as a one-block index. Ticked tasks stay ticked.
- **Single-file plan**: one file under `~/.claude/plans/` holding spec and checklist together. It is a valid target for `/ralph review`, `/ralph compact` and the review skills, judged against `references/spec.md` and `references/tasks.md`. The block conventions do not apply to it, and `/ralph run` does not run it.
