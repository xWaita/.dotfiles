# Plan compaction

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

Tighten plan documents in place against the plan conventions. Followed by `/ralph compact`, by `review-flow`'s tidy step on a plan target, and by the `progress-compact` step of `refine progress`.

The target is the plan files the caller names: a plan directory's `SPEC.md`, `PROGRESS.md` and `blocks/`, or one of those files. A plan's `PRD.md` is never a target (`layout.md`).

- Invoke the **`md-compact`** skill for the three compaction passes (structure → redundancy → sentence clarity).
- Read `spec.md`, `tasks.md`, `blocks.md` and `layout.md` beside this file for the conventions to compact against.

Compact toward:

- a concise spec stating the current target only;
- Log entries kept only for facts a future agent can't recover from the spec and the code at the current commit;
- the table columns, frontmatter keys and section order `layout.md` gives, since the run parses them.

Never change what the plan specifies, never touch a ticked task or the file of a finished block (`layout.md`), and never merge, split or move a task: task sizing and the block cut belong to `/ralph refine progress`.

A spec heading or identifier that a block file cites is renamed or removed only together with its citations, per `spec.md`.
