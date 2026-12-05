# PRD conventions

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

What a plan's `PRD.md` holds and how to write it. Read when creating or updating a PRD.

## What it is

- `PRD.md` tells stakeholders what is being built and why. Its reader is a person who does not read the code and reads the page once, so `ai-md` does not apply to it: the PRD opens with a summary, and it explains.
- **Derived**: everything the PRD says about the solution comes from `SPEC.md`.
- **Owns** only what the spec has no home for: the problem, who has it and why it matters now. Take those from the request and the project's docs, and ask the user for what they do not give. Never invent a motivation, a metric or a date.
- **Never a source**: no agent takes a fact from the PRD and nothing cites it. A decision reached while writing the PRD goes into `SPEC.md` first, with `/ralph change`, and into the PRD from there.

## Shape

These sections, in this order. Drop a section that would be empty.

1. **Title and summary** — the plan's name as the H1, then two to four sentences that read alone: what is being built, for whom, and the outcome.
2. **Problem** — who has it and what it costs them today, with evidence where there is some.
3. **Goals and non-goals** — goals are outcomes a stakeholder can check. A non-goal names something a reader would otherwise assume is included.
4. **Solution** — how it works at a high level, in a few paragraphs, with the architecture diagram.
5. **Features** — one table:

   | Feature | What it gives you | Scope |
   |---|---|---|
   | Saved carts | A cart survives closing the browser | This plan |
   | Shared carts | Two people edit one cart | Later |

   `Scope` is `This plan`, or `Later` for an item the spec marks `Deferred:`.
6. **Risks and open questions** — what could change the scope. Each open question names who decides it.

## Writing

- The whole document reads in five minutes: about two pages, diagrams included.
- Write in the stakeholder's vocabulary: capabilities and outcomes. Never a symbol, a signature, a file path, a block name or a task id. The exception is a name a stakeholder uses themselves, such as a command they type or a partner-facing endpoint.
- One feature per capability a stakeholder would recognise. An internal mechanism folds into the feature it serves, or is left out.
- Give a number only as the spec states it.
- Write no status or schedule section: `/ralph status` reports progress, and such a section is stale after every task.

## Diagrams

Draw each diagram as Mermaid in a fenced block, so it renders wherever the file is viewed.

- **Architecture** (`graph`): draw one when the solution has two or more components, or crosses a boundary to an external system or another team.
  - A node is a component a stakeholder can name.
  - An edge is labelled with what flows along it.
  - New and changed components are styled apart from existing ones, with one line under the diagram saying which is which.
  - Keep it to about twelve nodes; group components beyond that.

  ```mermaid
  graph LR
    shopper([Shopper]) -->|adds items| web[Web shop]
    web -->|saves the cart| carts[Cart service]:::new
    carts -->|reserves stock| stock[Inventory]
    classDef new stroke-width:3px
  ```

- **Main flow** (`sequenceDiagram`): draw one when the order of interactions between the actors is what the reader must understand.
- Draw no diagram for a change inside one component: prose is clearer.
- Every node and edge exists in the spec.

## Updating

- Read `SPEC.md` and `PRD.md` in full. Rewrite what the spec no longer supports, add what the spec gained, remove what it dropped, and redraw each diagram the change touches.
- Keep the problem sections, and the existing wording wherever it still holds. Never regenerate the document: a reader of the previous version must find it changed only where the plan changed.
- The PRD holds no changelog. Report what changed as a short list the user can forward.
