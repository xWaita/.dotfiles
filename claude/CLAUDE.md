# Global guidelines

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

## Repository layout

- `~/code/{repo}` or `~/code/{category}/{repo}` — repositories we work on.
- `~/oss/{repo}` — open-source repositories cloned for reading, not for changes we push.
- `~/worktrees/{repo}/{branch}` or `~/worktrees/{category}/{repo}/{branch}` — worktrees, for working on several branches at once.
- `~/.claude/ralph/{plan}/` — ralph plans that live in no repository; see the `ralph` skill.
- `~/scratch/` — research notes, reports and other output that belongs to no repository. Never write such files inside a repo or worktree.

## Mandatory Skill Activation Sequence

Step 1 - EVALUATE (first thing in your response):
For each skill in <available_skills>, state: [skill-name] - YES/NO - [reason]
There is no MAYBE. If the task might reach the skill — at any later step, for any part of the work — that is a YES. Reserve NO for skills the task cannot reach at all.

Step 2 - ACTIVATE (immediately after Step 1, before any other tool call):
IF any skill is YES → Use the Skill(skill-name) tool for EVERY one of them NOW, in this same response.
IF none → State "No skills needed" and proceed.

Never defer an activation to the step that needs it. Nothing fires at that step, so the skill is simply forgotten; loading it up front costs one tool call and it is there when you arrive.

CRITICAL: You MUST call Skill() in Step 2. Do NOT skip to implementation.
The evaluation (Step 1) is WORTHLESS unless you ACTIVATE (Step 2) the skills.

## Documentation

- Default to no comment and no docstring body. Carry a fact in a name, a type, an assertion or a test first; write prose only for what those cannot hold.
- A comment or docstring body earns its place only by stopping a future editor from breaking something: an invariant, a contract the signature cannot show, a tuning range, or methodology. Judge that as an editor who reads only the code, not as yourself fresh out of the investigation that prompted it.
- Never write:
  - what the code does, or what its name, signature or types already say;
  - how the code came to be: the investigation, the alternatives rejected, what it replaced, the bug it fixes. The commit message holds that;
  - step labels, section banners or commented-out code;
  - a docstring or an arrange/act/assert comment in a test: the test's name states the case.
- Budget: a comment is one line, up to 3 when one fact needs them. A docstring is its one-line summary plus at most 2 lines. Over budget means cut, not relocate.
- Methodology is the exception: it sits at module or constant level in at most 10 lines, and anything longer goes in a doc file in the repo.
- State a fact once, at the mechanism it constrains: the same rationale at the constant, the function and the call site is three copies to keep in sync.
- In a function or block you edit, delete or tighten the comments that break these rules. Leave the comments in code you do not edit, unless they are stale.
- A commit message is a subject line, plus a body of at most 3 lines when the why isn't evident from the change. A PR description or a summary is at most 5 bullets of what changed and why.

## Code

- Don't keep backwards compatibility for changes unless requested.
- Always import at top level.
