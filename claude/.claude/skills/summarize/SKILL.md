---
name: summarize
description: Condense this session's work into a self-contained prompt for a fresh session: the issues raised, the research and gotchas found, and, with `keep`, a short form of the proposed solution. The fresh session then re-derives the solution and its details without this session's cluttered context. Prints the prompt to copy by default; `plan` writes it to the plan file instead, to compact and continue in place. Manual only; run with /summarize [plan] [keep] [notes].
argument-hint: "[plan] [keep] [notes]"
disable-model-invocation: true
---

# Summarize

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

Arguments: $ARGUMENTS

Write a prompt that hands this session's problem to a reader who has not seen this session. The reader re-derives the solution, because this session's solution may be worse than it could be: its context is full of dead ends. Without `keep`, the prompt withholds the solution, so the reader's answer is independent of it.

## Arguments

- No arguments: print the prompt inside one fence of four backticks, so any fence inside the prompt survives, and print nothing else.
- `plan`: replace the plan file's contents with the prompt. The plan file is the one plan mode names. Then end the turn with that file's path and do not call ExitPlanMode: the user compacts next. If plan mode is not active, print the prompt as with no arguments and say that plan mode was off.
- `keep`: include the proposed solution (§ Solution).
- Any other text: the user's steering on what to keep, drop or stress. It overrides the rules below.

## Content

Include only what the reader cannot learn quickly. The repo, its CLAUDE.md and skills, and a quick command are all available to the reader, so leave out anything they give.

- **Task**: the goal, and each issue the user raised, as a symptom or a requirement. Do not name the fix: "`sync` re-downloads unchanged files", not "add a checksum cache to `sync`".
- **Constraints**: every decision or rejection the user stated explicitly, written as a requirement. Include it even when it narrows the solution, because it binds the reader as it bound this session. A choice the session made without the user weighing in is part of the solution, not a constraint: it goes in only with `keep`.
- **Findings**: non-obvious facts this session established, such as API or tool behavior, limits, measurements and root causes. An approach a fact ruled out goes in as that fact, not as the story of the attempt. Name the file, command or doc that verifies each finding, so the reader checks it instead of trusting it.
- **Context**: absolute paths of the repos, files and branches the work centers on, and its issue and PR links. Give names only, not contents.
- **State**: the files this session changed, and whether those changes are committed. Without `keep`, tell the reader that these changes are a prior attempt to judge, not existing design.

Cut the session's chronology, the stories of dead ends, explanations of standard concepts, and any section that would be empty. Give each fact one line.

## Solution

Only with `keep`: summarize the proposed approach in at most 5 bullets. Cover its shape and its key decisions. Leave out implementation details, because deriving them is the reader's job.

## Ask

End the prompt with the reader's instruction:

- Without `keep`: derive the solution and its implementation details, and verify the findings against their named sources.
- With `keep`: scrutinize the proposed approach against the task, constraints and findings. Report its flaws and any better alternative, then derive its implementation details.

## Form

- Sections in this order: `## Task`, `## Constraints`, `## Findings`, `## Context`, `## Proposed solution` (with `keep` only), `## Ask`. Phrase them for a model reader per `ai-md`: no preamble, imperative.
- The reader has no access to this conversation. Name every referent, and never write "as discussed", "the bug" or "the earlier approach".
- Before output, reread the prompt as its reader would. Without `keep`, rephrase any line that hints at the fix. Name anything the reader could not resolve.
