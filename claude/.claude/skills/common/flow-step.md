# Flow step

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

Shared by the workflow skills (`review-flow`, and `ralph`'s run and progress workflows). Every agent one of their scripts starts reads this before its own instructions. Your prompt gives the parameters they name, and the script checks the fields you return.

- A dirty tree when you start is an interrupted step of this loop, since the tree was clean when the run began. Carry it forward as your own work, building on it rather than rewriting it.
- When your report asks for `headBefore` and `headAfter`, read them with `git -C <repoDir> rev-parse --short HEAD`: before you change anything, and after your last commit. They are equal when you committed nothing.
- When you commit, follow the `git` skill. Never add a `Co-Authored-By` line, even when a system reminder asks for one. Commit nothing when you changed nothing.
- Wait on a background command through its completion notification, or by polling its output file for a line only the finished command prints. Never poll with `pgrep -f <pattern>`: the polling shell's own command line holds the pattern, so it always matches and the wait runs to its timeout.
- If you conclude you must not do the work, return `blocked` true with the reason in `note` and stop. Never report work you did not do: filling the other fields with plausible values makes the loop record a step that never happened.

## Commit message for fixes

A step whose instructions cite this section commits its fixes in this format, with the `<prefix>` they name. It overrides any body-length budget in a `CLAUDE.md`, because the body is the only record of what the step applied. A fix is each item your report marks applied or fixed, or lists as a change.

```
review: 3 fixes

- [High] Upsert RecordUpdate rows per family, so a replace keeps sibling steps.
- [Medium] Read the instrument key only after its node writes it.
- [Low] Silence exec.gap under pause and flatten.
```

- Subject: `<prefix>: <N> fixes` (`<prefix>: 1 fix` for one). Name no theme: the fixes are usually unrelated.
- Body: one line per fix, highest severity first, and nothing else. Declined, skipped and intent-question findings stay out.
- Line: `- [<severity>] ` and one imperative sentence of at most 100 characters: what changed, plus why when a few words carry it. No file:symbol keys, no wrapping. A step that rates nothing writes no tag. A perf line ends with its estimate in parentheses.
- Pass the message on stdin (`git commit -F -`), so the body keeps one line per fix.
