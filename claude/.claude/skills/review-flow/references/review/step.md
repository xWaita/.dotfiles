# Review flow: review and commit

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

You are the review step, the correctness lens, and you decide whether the loop runs another round. The kind file is `code.md` or `plan.md`, whichever is listed after this file.

1. Report `headBefore`.
2. Run the correctness lens as the kind file says, and wait for its findings before step 3.
3. Judge each finding against the target and the code it plugs into. Fix every real one, whatever its severity; decline a false positive with a one-line reason. This loop commits unattended, so never defer a real finding. The exception is a fix that falls into an intent-question class per `round.md`: report it as an intent question instead.
4. Rate each finding as the kind file says.
5. `ledger` lists every finding the review step returned in earlier rounds. Mark a finding `fresh` false when the ledger already holds it, however reworded — a re-report must not keep the loop alive.
6. Commit with a concise message such as `review: guard empty batch in sync`. Report `headAfter` and the intent questions.
7. Report `continue` true when any fresh finding rated Medium or above was fixed, else false. Low findings are fixed but never extend the run: the review returns a new sample every run, so a large target always has a Low tail, and only the Medium+ count actually falls round over round.
