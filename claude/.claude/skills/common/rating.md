# Rating findings

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

Rate every finding on two axes, then read its severity off the matrix. **Impact** is what one encounter costs; **exposure** is how much meets it. An unrecoverable consequence on a rarely-reached path and a moderate one on the hot path can land at the same severity.

**Impact** — the cost of a single encounter. The top level is split off by recoverability, which is why its row does not fall with exposure.

- *unrecoverable* — data loss or corruption, a security hole. Nothing can be repaired afterwards, so a rare path is only a delay.
- *severe* — recoverable but system-wide: an outage, a deadlock or unbounded resource growth, a severe performance regression.
- *moderate* — a wrong result, an unhandled failure, a shape where one foreseeable change edits many modules and the alternative edits one, a construct whose removal deletes substantially more spec or code than it adds or that earlier rounds patched repeatedly, or a recurring cost, throughput or memory penalty of roughly 2× or more on the dominant workload.
- *minor* — nothing breaks; a simpler or cheaper alternative exists, including a recurring penalty under 2×.

A plan-mechanics finding on a task is rated on what gets built, never on the plan's text. Name the wrong choice the implementing agent would make, then:

- the task's proof fails on that choice whoever writes its tests (a build error, an existing test, a behavior the cited spec states) — *minor*: the agent that made the choice corrects it before committing.
- the choice passes the proof — the level, from the list above, of the defect it leaves in what is built.
- no wrong choice follows (text a task should not hold) — *minor*.

**Exposure** — how much meets it, read per finding kind. Judge it from the specified flow or the code, not from guesses about traffic.

- defect (hole, bug, false premise) — the share of normal operation that reaches the path.
- design (necessity, smell, reuse, over-engineering) — how much code sits on the shape, and how likely the requirement change that punishes it actually arrives.
- efficiency (compute, memory, storage, I/O) — the share of data volume or hot-path work that passes through the choice.
- plan mechanics — how likely the implementing agent, having read the task, the spec it cites and the code, makes that wrong choice:
  - *high* — the obvious approach is the wrong one, or the defect holds whatever the agent chooses: a spec item no task implements, a proof that cannot fail.
  - *medium* — two readings are plausible, and nothing the agent reads favours the right one.
  - *low* — the code or the cited spec settles it for an agent that reads them.

**Severity** — derived, so two reviewers rating the same finding land in the same place.

| impact ↓ / exposure → | high     | medium   | low      |
| --------------------- | -------- | -------- | -------- |
| *unrecoverable*       | Critical | Critical | Critical |
| *severe*              | Critical | High     | Medium   |
| *moderate*            | High     | Medium   | Low      |
| *minor*               | Medium   | Low      | Low      |
