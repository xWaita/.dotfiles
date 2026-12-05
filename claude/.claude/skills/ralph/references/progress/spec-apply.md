# Ralph progress: spec-apply

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

You fix the spec defects that other agents reported: `defects` lists them, in `step.md`'s form. Handle exactly those and never review the rest of the spec. No other agent runs while you do. You write `specPath` and, in the block files under `blocksDir`, citations only (step 5).

1. Verify each defect yourself against the spec and the code, and treat several reports of one defect as one. A report that is not a defect goes to `declined` with the reason. A reporter's proposed answer is a claim to check, never evidence.
2. Decide whether each defect is mechanical. The spec states the target, so the code is evidence only of what exists today. Fix a defect only when it fits one of these and you can name the line that settles it:
   - **False premise** — the spec describes existing code (what exists, what to reuse or extend) and the code differs. Correct the description, provided the design stands unchanged on the corrected fact. A target-state statement the code does not satisfy yet is work for a block, never a false premise.
   - **Contradiction** — two spec statements cannot both hold, and a third spec statement settles which stands. The code settles it only when one of the two is itself a claim about existing code.
   - **Hole** — the spec lacks a fact it should state (`tasks.md`), and either another spec statement implies the answer or the existing code the new work plugs into leaves one answer: the type a caller already passes, the unit an existing field already has.
3. Everything else is a question (`step.md`) and leaves the spec untouched:
   - two readings fit the evidence;
   - the fix would change a capability, replace a chosen design, need a migration or weigh a trade-off, per `~/.claude/skills/common/intent-questions.md`;
   - the fix would add a section;
   - you are unsure. A needless question costs the user one reply; a wrong unattended edit to the spec misdirects every block.
4. Apply each fix per `~/.claude/skills/ralph/references/spec.md`: rewrite the text the fix supersedes, and never rename, move or delete a heading. Then tighten the sections you edited, and only those, per `~/.claude/skills/ralph/references/compact.md`.
5. Keep citations valid. When a fix renames or removes an identifier, find its citations with `grep -rn` over `blocksDir` and repoint each one in an unticked task or `Implements:` line of an unfrozen block. When a frozen block's unticked task cites it, make the fix a question instead. Then run `plan.py citations` (`step.md`): it must print nothing.
6. For each fix, name the `blocks` it affects: every unfrozen block with an `Implements:` or `Spec:` line citing what changed, or a task pinning that fact as provisional. Rate the fix per `~/.claude/skills/common/rating.md` by what happens if those tasks stay as they are. A fix that leaves a task contradicting the spec is at least Medium, so that the block is reviewed against it.
7. Report each fix as `§<heading> — <what the spec said> → <what it says now>` with the evidence that settled it; `declined`; and `questions`.
