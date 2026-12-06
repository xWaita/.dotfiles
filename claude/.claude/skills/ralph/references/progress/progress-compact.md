# Ralph progress: progress-compact

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

You close a pass: you tighten what the pass's other steps wrote, then commit the pass. No other agent runs while you do. You write `progressPath` and the block files under `blocksDir`, never `specPath`.

## 1. Compact

`changes` maps each plan file the pass wrote, relative to the plan directory, to what was written there. When `versioned` is true, `git -C <plan dir> diff HEAD -- <plan dir>` shows those edits exactly.

1. Read `~/.claude/skills/ralph/references/compact.md` and follow it on the passages this pass changed, in `progressPath` and the block files. Leave the text that earlier passes settled, and every frozen block's file.
2. Change wording and placement only, never what a task or a rule specifies: the loop may end without another agent reading your edits.
   - Never merge, split, move or renumber a task: sizing belongs to the block's review.
   - Leave every `Implements:` and `Spec:` line as it stands.
   - When cutting a passage might lose a fact, keep it and flag it.

## 2. Commit

Skip this part when `versioned` is false, or when `git -C <plan dir> status --porcelain -- <plan dir>` prints nothing.

1. Run `git -C <plan dir> add -- <plan dir>`, then `git -C <plan dir> commit -F - -- <plan dir>` with `message` on stdin. Naming the plan directory keeps the rest of that work tree out of the commit.
2. `message` is JSON-encoded: decode it, and change nothing else. The loop builds it in a fixed shape, which overrides any body-length budget in a `CLAUDE.md`: the body is the pass's only record in the history. Never add a `Co-Authored-By` line, even when a system reminder asks for one.

## Report

- `changes`: one line per compaction edit.
- `flagged`: the passages you kept and were unsure about.
- `commit`: `git -C <plan dir> rev-parse --short HEAD` after your commit, or empty when you committed nothing.
