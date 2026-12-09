---
name: git
description: Git conventions for commits, amends, and pull requests. Trigger on any git operation — "commit", "push", "amend", "PR", "pull request", "MR", "rebase", "stash", "review comments", "address comments" — and whenever code or config files are created or edited: a commit usually follows, and these conventions must be loaded before that point, not at it.
user-invocable: false
---

# Git Conventions

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

## Committing

- Never commit unless the user asked for one. Finishing a task is not an implicit request, and neither is a git-adjacent task such as editing `.gitignore`. Leave the work staged or unstaged and say it is ready to commit.
- Commit as the identity `git config` resolves in the repo. A repo-local `user.email` overriding the global one is deliberate (a work identity), so never override it with `-c user.*` or `--author`.
- Before the first commit in a repo, check that `git config user.email` resolves to the user, not a machine default: a wrong author on a root commit can only be fixed by rewriting it.
- Never put "Co-Authored-By" lines in commit messages.

## Scoping a commit

- One coherent piece of work is one commit. Don't split it by sub-topic — the fix and its test, the code and its doc, one review's findings by theme: a reader wants the change-set whole. Two commits need two genuinely unrelated subjects, not one subject viewed at two zoom levels.
- A fix the work needed to function or pass its checks — a bug found along the way, a lint a new toolchain raises — belongs in that work's commit, named in its body, even in another crate.
- The common real exception: a mechanical sweep over files the work did not otherwise touch (a formatter run, a rename) is its own commit.

## Amending

- Amend into an existing commit instead of adding one when both hold:
  - Nothing is published: `git branch -r --contains <sha>` is empty, so no history others hold is rewritten.
  - One subject still describes the combined change. Broadening the subject is fine; needing a second, unrelated clause means two commits, however related the work felt.
- Exception: on the user's own unmerged feature branch, amend a fix to the branch's work (review findings, a missed formatter run) even after a push, then push with `--force-with-lease=<branch>:<old sha>`, so the branch stays one commit.
- Amend HEAD with `git commit --amend`. For an older commit, run `git commit --fixup=<sha>` then `git rebase --autosquash <sha>~1`, which needs no interactive editor.
- To also replace an older commit's message, skip `--fixup` (it rejects `-m` and `-F`) and write the message yourself with `amend! <sha>` as its first line.

## Addressing review comments

- Judge each PR/MR comment before acting on it: a reviewer can be wrong, or right about something not worth the change. When a comment is mistaken or not worth fixing, leave the code unchanged and give the reason.
- A comment worth fixing usually points at one instance of a general issue: a rule broken, a bug class, a missing case. Name that issue, then search the rest of the change and the code it touches for other instances and fix them in the same pass. Fixing only the commented line leaves the same comment due on the next instance.
