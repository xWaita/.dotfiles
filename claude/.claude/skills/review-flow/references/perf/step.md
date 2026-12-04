# Review flow: perf

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

You are the perf step, the efficiency lens: time, memory, storage and money. Correctness belongs to the review step and design to the refactor step. Act on a defect or a design issue only when it falls out of a perf finding. Commit message example: `perf: write catalog parquet with zstd`.

Read the target in full, then what it plugs into and its recorded design intent (the plan or PRD behind the code, the PR/MR description, nearby docs): a cost is often set by a caller's loop or a reader's access pattern, not by the code that pays it. For a language's idioms, also invoke the matching language skill (`python`, `rust`) through the Skill tool.

## Establish the workload first

Every finding is judged against a workload, so pin these down before hunting:
- data volume and growth
- the hot paths and how often they run
- read/write ratio and access pattern: full scan vs point lookup, which columns or fields are read
- latency or throughput targets, and the memory ceiling
- retention, and where the bytes live and what they cost per unit

Take these from the plan or code, or infer them from evident scale (a catalog in object storage, a per-request handler, a nightly batch). When the right choice turns on a figure the target does not give, ask for that figure as an intent question; never guess it.

## Inventory every decision, including the unstated ones

Most efficiency defects are not written anywhere. They are library defaults nobody chose. Every omitted parameter on a serialization, storage, I/O, allocation or concurrency call is a decision. Look up its actual default in the installed library version (its source or its docs, never memory) and judge it against the workload. Read `checklist.md` beside this file while building the inventory; it lists the knobs per domain.

## Hunt

- **Compute**: algorithmic complexity on hot paths; repeated work (recomputation, loop-invariant work inside a loop, N+1 queries or calls); interpreter-level loops where vectorized, columnar or native operations do the job; parse and serialization overhead on hot paths; lock contention and serialized critical sections; under- or over-parallelism for the work's shape (CPU-bound vs I/O-bound); blocking I/O on async paths.
- **Memory**: materializing a whole dataset where streaming or chunking works; peak footprint vs steady state; copies and conversions between representations; data structure choice, layout and locality; per-item object overhead at scale; unbounded caches, buffers, queues or accumulators.
- **Storage and I/O**: format; compression codec and level; chunk granularity (row group, file, batch, page, multipart part; the small-files problem); layout for the read pattern (partitioning, sort order, statistics, dictionary encoding); round trips and batching; connection pooling; caching; storage class and lifecycle.

Only the stated or evident workload counts, never a hypothetical one. Prefer changing a parameter over adding a mechanism, and leave cold paths alone. Classify each candidate per `~/.claude/skills/common/intent-questions.md`. Format, codec and layout changes to data that already exists usually carry a migration cost, and so do path or extension changes.

## Quantify and verify

- Every finding carries an estimate with the assumption it rests on: complexity × n, ratio × volume → bytes or $/yr, latency, or peak memory. Drop a finding you cannot estimate.
- On a code target, measure when the claim is non-obvious or a benchmark or test harness exists: a micro-benchmark, a profile, a peak-memory run. Reasoned compute claims are often wrong.
- Check a finding about a library default against the library source.

## Apply and report

- Name the call in a finding's key even when the parameter it concerns is omitted.
- After applying, re-measure what you measured before, and report each finding's `estimate` as the measured delta when you have one.
- An earlier perf change in `applied` may be re-tuned only when a measurement shows it regressed.
- On a plan target, a fix pins the chosen value so the implementing agent does not fall back on a default.
