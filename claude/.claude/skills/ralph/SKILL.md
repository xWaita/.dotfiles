---
name: ralph
description: Plan and run development as ralph loops — a SPEC.md spec, a PROGRESS.md index of blocks forming a dependency DAG, and one task checklist per block under blocks/, each block implemented in its own worktrees by fresh-context agents and reviewed before it lands; plus an optional PRD.md that summarises the plan for stakeholders. Holds the plan conventions (the spec/implementation split, cutting blocks, task decomposition and sizing) and the workflows that refine and run a plan. Trigger when working with SPEC.md, PRD.md, PROGRESS.md, a blocks/ checklist, a plan under ~/.claude/ralph/ or ~/.claude/plans/, "ralph", or when planning or scoping an AI-agent project. Run /ralph followed by create spec, change, refine spec, create progress, refine progress, create prd, update prd, run, status, review or compact, in free text.
argument-hint: "[create spec | change | refine spec | create progress | refine progress | create prd | update prd | run | status | review | compact] [plan] [details]"
---

# Ralph

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

Arguments: $ARGUMENTS

A ralph plan is a spec plus blocks of tasks. Each task is implemented and committed by one fresh agent; blocks run in parallel in their own worktrees, and each is reviewed before it lands; a main session schedules them. Invoke the **`ai-md`** skill: plan documents have no reader but an agent. The exception is `PRD.md`, which is written for people (`references/prd.md`).

A verb below acts only when the user typed `/ralph …` or asked for that verb in their own words. Loaded any other way — because a plan file was touched, or from another skill — this skill is conventions only: read the references the work needs, start no workflow, and commit nothing.

## Principles

- **State lives in files, never in a session.** Every agent starts cold and reads the plan, so any run resumes by rerunning it, and a usage limit costs nothing but time.
- **The main session orchestrates and stays small.** It schedules, merges, gates and reports; agents read the spec and the code.
- **One writer per file.** It removes every merge problem inside the plan directory.
- **One home per setting.** A setting is a frontmatter key of `PROGRESS.md`; a request overrides it for one run and never writes it back. There are no command-line flags.
- **The plan must be self-sufficient, never exhaustive.** The implementing agent cannot ask a question, so the plan states what that agent cannot decide well alone: what to build, where it attaches, and what other tasks rely on. How to build it is that agent's decision, and a plan that makes it holds the code a second time, unverified.
- **Spec and implementation are separate documents.** The spec states the target state and its invariants; block files state order and steps. The spec holds no history.
- **One home per decision.** A task cites what the spec states and pins only what it does not; a fact two blocks share is stated by the block that produces it. A copy is a second thing to keep right.
- **The spec stays current; finished blocks are history.** A block is dated when it is done. From then on its file is never edited and may differ from the spec. Once every block is finished, keeping the spec current comes first.
- **Plans are ephemeral.** Durable knowledge moves into code, CLAUDE.md and skills; nothing durable cites a plan directory.
- **One task is one context and one commit.** Its size is bounded below by the cold start and by what its proof can judge, and above by fitting the work in one window.
- **Proof before tick.** Each task names a command that fails before it and passes after. Each repo names a `check`, its whole test suite, which must pass on every tip that blocks fork from or that is published.
- **Blocks exist for isolation, not organisation.** A block earns its worktrees by shortening the schedule, and a cut is judged as a schedule, never one block at a time.
- **One loop shape for every size.** A small adhoc change is one block of a few tasks; a programme is many blocks. Scale by composing blocks, never by adding workflow variants. Below one task, skip ralph and make the change inline.
- **No agent grades its own work.** Code and plans are both reviewed by an agent that did not write them, and every block is reviewed before it lands.
- **Review points are fixed by the workflow, not chosen in the moment.** That is what makes unattended commits acceptable at any task size.
- **Unattended loops never decide intent.** A fix that drops a capability, replaces a chosen design, costs a migration or trades one cost for another is reported as a question.
- **Loops converge, they do not perfect.** A loop stops when a round fixes nothing fresh at Medium or above; caps are backstops, not targets.
- **A re-review is a whole review.** One review finds only part of what is wrong, so a later one is never narrowed to what changed. Leaving a defect in costs more than another pass.

## Conventions

Read the reference a piece of work needs before doing it; never work from memory of one.

| Reference | Holds | Read when |
|---|---|---|
| `references/layout.md` | the plan directory, the `PROGRESS.md` and block file formats, write ownership, Log rules | touching any plan file |
| `references/spec.md` | what a spec holds and owns, design philosophy | writing, changing or reviewing a spec |
| `references/prd.md` | what a stakeholder PRD holds, its shape and its diagrams | creating or updating a PRD |
| `references/blocks.md` | cutting blocks as a schedule, edges, disjoint and shared files, interfaces between blocks, how branches fork and land, `blocking` | cutting or checking blocks; before a run |
| `references/tasks.md` | what a task cites and what it pins, task sizing, split and merge | writing, reviewing or implementing a checklist |

Review points, each by an agent that did not write the work:

| Point | Reviewer |
|---|---|
| Spec | `review-flow` on `SPEC.md` (`refine spec`) |
| Block structure | the `progress-review` step of `refine progress`, never the agent that cut it; a later pass's `progress-cut` re-judges the split |
| Block checklists | the `block-review` step of `refine progress`, in the pass after the draft |
| Spec fixes made by `refine progress` | the next review of each block they affect; all are listed for the user |
| Every task, under `task-review` | a fresh agent: `/code-review` and the `testing` check, before the commit |
| Every block, under `block-review` | `review-flow` over the block's own diff, before it lands |
| Every deliverable, under `final-review` | `review-flow` over its whole diff |

## Plan resolution

The plan directory is the first of:

1. a path the request names;
2. `~/.claude/ralph/<name>/`, when the request names a plan by name;
3. the plan this conversation is already working on.

Otherwise ask, listing the directories under `~/.claude/ralph/` and any plan directory in the working directory. Never search deeper or guess between two candidates.

## Verbs

The request is free text. Its first words usually name the verb; otherwise route on what it asks for, and ask only when two verbs fit equally.

| Verb | What it does |
|---|---|
| `create spec <description>` | Write a `SPEC.md` for the change |
| `change <what>` | Edit the spec's design, or blocks and tasks, by hand |
| `refine spec` | Review loop over `SPEC.md`: refactor → perf → correctness → tidy (compaction), until converged |
| `create progress` | Cut the spec into blocks and show the structure: blocks, dependencies, critical path |
| `refine progress` | In passes over the whole plan: re-judge the block split, check the blocks against each other, draft, review, fix and compact every block's checklist, and fix mechanical spec defects, until converged |
| `create prd` | Write `PRD.md`, the stakeholder summary of the plan, from the spec |
| `update prd` | Bring `PRD.md` back in step with the spec |
| `run` | Implement: one workflow per runnable block, reviewing and landing each as it finishes |
| `status` | Show where the plan stands |
| `review` / `compact` | One pass of the plan correctness review, or of plan compaction |

The usual order is `create spec`, `refine spec`, `refine progress`, `run`. To extend a plan whose blocks are finished: `change` the spec, then `refine progress` and `run`; or, for small contained work, change the code inline and the spec with it.

When a verb changed `SPEC.md` and the plan holds a `PRD.md`, end its report by saying that `/ralph update prd` brings the PRD back in step.

### create spec

- The plan directory is `~/.claude/ralph/<slug>/`, with a short kebab-case slug of the change, unless the user names a directory. It becomes the plan name and the branch name.
- Read the code being specced against before writing.
- Establish the committed target state from the request, existing plans and project docs. When the change is the first slice of something larger whose later slices are unstated, ask for them before writing the spec.
- Write `SPEC.md` per `references/spec.md`. Write no `PROGRESS.md`: `create progress` does.

### change

- Read the plan first, then edit it per the references above. A spec edit replaces the text it supersedes.
- Never edit a ticked task, the file of a block that a workflow is running, or the file of a finished block (`references/layout.md` § blocks/<name>.md). Work a finished block lacks goes inline when it is small, per that section. Otherwise it goes into a new block: add it by hand, or leave it to `refine progress`, which adds a block for spec items nothing covers.
- After a spec change to a plan that has blocks, keep the blocks' citations valid per `references/spec.md`, and say that `refine progress` re-checks the cut and the checklists against the change.

### refine spec

- Read `~/.claude/skills/review-flow/SKILL.md` and follow it with `<plan dir>/SPEC.md` as its target.
- When the plan has blocks, say that `refine progress` re-checks the cut and the checklists against what the loop changed.

### create progress, refine progress

Read `references/progress/orchestrate.md` and follow it.

### create prd, update prd

Read `references/prd.md` and follow it.

- `create prd`: with no `SPEC.md`, point at `/ralph create spec` and stop. When `PRD.md` already exists, say so, point at `update prd` and stop.
- `update prd`: when `PRD.md` does not exist, create it.
- Both edit in place and commit nothing. End by listing what the user must supply or confirm: a problem statement that was inferred, and each open question.

### run

Read `references/run/orchestrate.md` and follow it.

### status

Read `PROGRESS.md` and run `python3 scripts/plan.py schedule <plan dir>` from this skill's directory. Show the blocks table with each block's ticked and unticked task counts, the dependency diagram, the critical path, which blocks are runnable now, and what each other block waits on (a dependency, or a merge under `blocking`). Change nothing.

### review, compact

- `review`: read `references/review.md` and follow it on the plan. It reports and edits nothing.
- `compact`: read `references/compact.md` and follow it on the plan. It edits in place and commits nothing.
- Both also take a single plan file under `~/.claude/plans/`.
