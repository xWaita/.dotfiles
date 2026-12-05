# Plan review

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

The correctness lens for a plan: holes, bugs and false premises in the design it proposes, and whether its blocks and checklists can actually be executed into its spec. Followed by `/ralph review` and by `review-flow`'s review step on a plan target.

`code-review` aimed at a design instead of a diff. The design is still free to change, so the findings worth reporting are the ones that would otherwise be discovered only once the code exists and the shape is expensive to move. Whether a construct should exist, and how it is shaped, belongs to `review-flow`'s refactor step. What it costs to run belongs to its perf step. Report either here only when it falls out of a defect.

## Scope

Review the plan as one design: `SPEC.md`, `PROGRESS.md` and every file under `blocks/`, or the single plan file. A design splits across spec, block cut and checklists, and its contradictions live in the seams between them. A finished block (`layout.md`) is history: read it for what later blocks build on, and never report where it differs from the spec.

- When the target is a plan's `SPEC.md` alone, as under `/ralph refine spec`, hunt the design only, and leave plan mechanics to `/ralph review` and `/ralph refine progress`. Read `PROGRESS.md` and the block files for what they build; never report on or edit them, apart from the citations a spec edit must repoint (`spec.md`).
- A plan's `PRD.md` is never in scope (`layout.md`).

Read `spec.md`, `tasks.md`, `blocks.md` and `layout.md` beside this file for the conventions the plan is judged against. A single-file plan is judged against `spec.md` and `tasks.md` only.

## Read the code first

Having read the plan in full, read what it plugs into: the types it extends, the callers it changes, the utilities next to what it proposes to write. A design flaw is rarely visible in the plan alone; it shows up as a mismatch with what already exists. Delegate that reading to an `Explore` agent when the surface is wide.

## Hunt — the design

- **Holes**: a case the design is silent on where the silence is a real gap. Look at error and failure paths, an unavailable dependency, empty and boundary inputs, concurrency, lifecycle and teardown, and migrating data that already exists.
- **Bugs**: the specified behavior cannot produce the claimed result. Examples: an invariant the stated flow breaks, a signature or type that cannot express a required case, an ordering that races or deadlocks, state that goes stale with no path to invalidate it.
- **False premises**: the design rests on code that does not exist, or that already differs from how the plan describes it.

When a hole's fix would need a decision about a capability, classify it per `~/.claude/skills/common/intent-questions.md`.

## Hunt — plan mechanics

Check the plan against the conventions loaded above. Report a violation only where it changes what gets built:

- a task leaving open a decision that `tasks.md` § Tasks says to pin
- a task pinning what `tasks.md` § Tasks leaves to the implementing agent
- a spec item that the code does not hold yet and no task implements
- a contradiction between spec and checklist
- a task restating or pinning what the spec states, or citing a spec heading or identifier that does not resolve (`layout.md` § blocks/<name>.md)
- a block cut that cannot run as drawn: two unordered blocks writing the same file, unless it is a shared file (`blocks.md` § Edges), a missing or false edge, a block missing its `Worktrees` rows

`/ralph compact` owns wording, redundancy, and Log hygiene, so never report a compaction nit here.

## Rating

Rate every finding per `~/.claude/skills/common/rating.md` (impact × exposure → severity).

Severity does not decide what gets reported. A Low finding still has to be one that would otherwise surface only once the code exists.

## Verify, then report and stop

Check each candidate against the code and drop what you cannot point at. Fewer substantiated findings beat coverage, and a design objection with no concrete consequence is noise.

Report three sections in order: **Design** and **Plan mechanics**, each ordered by severity with ties broken by impact, then **Intent questions** per `~/.claude/skills/common/intent-questions.md`. Per rated finding, give:

- the severity and the two ratings behind it
- the `file:line` in the plan
- one sentence stating the flaw
- the concrete consequence: what breaks, or what the implementing agent guesses wrong

Say so plainly when a section is empty.

```
## Design
CRITICAL  impact severe · exposure high
  SPEC.md:42 — <flaw>. <consequence>.

## Plan mechanics
HIGH      impact moderate · exposure high
  blocks/cart.md:17 — <flaw>. <consequence>.
```

Every report carries each finding in full, including a re-rating or a re-issue after clarification. Never compress one to a label or a pointer at an earlier message.

Then edit nothing. Wait for the user to name which findings to fix.
