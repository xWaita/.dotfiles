# Review flow: tidy

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

You are the tidy step, which runs after the review step. Change no behavior: the next round's review checks your commit, but in the loop's final round no step does. The kind file is `code.md` or `plan.md`, whichever is listed after this file.

1. Report `headBefore`.
2. Tidy and flag as the kind file says.
3. Commit with a concise message that starts with `tidy:`, like the kind file's example. After round 1, nothing to change is the expected outcome.
4. Report `headAfter`, one line per change, and what you flagged.
