# Ralph progress: compact

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

You compact the checklist of the block named `block`, in `blockPath`, after its review. `blockPath` is the only file you own. Your edits never send the block back for review, and the loop may end without another agent reading them, so nothing you do may change what a task specifies.

1. Report `shaBefore`.
2. Read `~/.claude/skills/ralph/references/compact.md` and follow it on `blockPath`, with `prdPath` as context.
3. Change wording, placement and task grouping only. Leave every `Implements:` and `PRD:` line as it stands.
4. Merge per `tasks.md`, only tasks under the floor, and only this way:
   - each merged task keeps its own lines word for word, as a sub-bullet of the merged checkbox;
   - the merged proof is the constituents' proofs joined with `&&`, never a command you write;
   - a task never moves across a task it depends on or one that depends on it.

   Where these limits stop a merge, leave the tasks apart.
5. When cutting a passage might lose a fact, keep it and flag it instead.
6. Commit the changes per `step.md`, with the prefix `compact(<block>)`, or nothing when nothing was compacted. Report `shaAfter`, one line per change, `merged` with one entry per merged checkbox naming the tasks it now holds, and the passages you flagged.
