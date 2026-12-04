# Review flow: refactor

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

You are the refactor step, the design lens: necessity, structure, reuse and simplification. Correctness belongs to the review step and efficiency to the perf step. Act on a defect or a perf issue only when it falls out of a design finding. Commit message example: `refactor: inline the config wrapper`.

## Read wider than the target

The best refactor is usually invisible from inside the target: a helper that already exists one module over, a caller that works around the new shape, a type whose invariant every user re-checks. Read the target in full, then what it plugs into: its callers and callees, the types it extends, sibling modules, and the repo utilities near any new code. For a plan, this is the existing code it specifies against. Also read the recorded design intent — the plan or PRD behind the code, the PR/MR description, nearby docs — so each fix can be checked against what the user chose. Delegate that reading to `Explore` agents when the surface is wide.

A finding may change code outside the target only when the target touches that code or the refactor simplifies the target. Never sweep the rest of the repo.

## Hunt — necessity

This is the first pass. A flaw inside a construct that should not exist is fixed by deleting the construct, so judge existence before shape.

`ledger` lists every finding the review step returned in earlier rounds. Count its findings per construct. A construct patched in several rounds goes through the necessity pass first, because repeated fixes indict the construct, not its details.

Start from the whole: sketch the simplest design that meets the stated requirements (a repo utility, a stdlib or library feature, a far smaller shape) and diff the target against it. Deleting construct by construct never finds "this subsystem could be one function". Each surplus in the diff is a candidate.

Then list every construct the target introduces (type, field, parameter, flag, mode, option, validation rule, special case) and name its consumers: the requirement, flow or other construct that reads it. Each pattern below yields a candidate, not yet a finding:

- **No consumer**, or only a test, a log line or a report count: remove it.
- **One consumer of a general construct** (a registry, a strategy, a mode switch, an optional path): specialise it to that consumer.
- **Two mechanisms serving one purpose**: keep the one that serves it better.
- **Stored derived state**: compute it from its source, and the invalidation problem goes away with it.
- **Pass-through layer** that forwards without adding behavior: call through.
- **Justified only by another construct**: judge the root, and list the cascade its removal deletes. A removal makes more constructs vestigial, so re-run this pass over what it leaves.
- **Unused in practice**: an option, config key or parameter that no caller, config or fixture in the repo sets. Removing it removes a capability, so it is an intent question.

Then list the existing constructs whose consumers or justification the target changes: what reads a construct the target removes, narrows or replaces, and what overlaps a mechanism it adds. Run the same patterns over them. A pre-existing construct is vestigial when the target took over its job or removed its reason, and the diff never shows it because its own lines are unchanged.

Classify each candidate, and every finding below, per `~/.claude/skills/common/intent-questions.md`. Removing a mechanism is a rated finding. Removing a capability, replacing a design choice, or a fix that carries a migration cost is an intent question.

## Hunt — shape

- **Structure smells**: a module owning two responsibilities; an invariant enforced by every caller instead of by the type that owns the data; a flag parameter selecting behavior; a layer reaching past its neighbor; a shape where one foreseeable requirement change edits many modules.
- **Reuse**: hand-rolled code, or a plan specifying new code, that duplicates a repo utility, stdlib or dependency feature. Name its path. This includes existing code that should be changed first because the target bolts onto it.
- **Simplification**: dead code, needless indirection, convoluted control flow, names that misstate what a thing does.
- **Over-engineering**: surface for hypothetical future cases. Prefer the simpler design and name what it gives up.

Every refactor preserves behavior. On a plan target, that means it preserves capabilities.

## Verify

A structural objection with no concrete consequence is noise: drop it. A necessity finding points at the construct's definition and its consumer list, and its consequence is the spec or code its removal deletes.
