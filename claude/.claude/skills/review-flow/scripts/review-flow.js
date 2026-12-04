export const meta = {
  name: 'review-flow',
  description: 'Refactor-review, perf-review, check against the language skills (code only), correctness-review (code-review, or the ralph plan review on a plan), then tidy (tests and comments on code, compaction on a plan) a target, committing each, until the review finds nothing significant',
  phases: [
    { title: 'Refactor', detail: 'apply Medium+ refactors around the target, commit' },
    { title: 'Perf', detail: 'apply Medium+ efficiency fixes, commit' },
    { title: 'Idioms', detail: 'code targets only: fix Medium+ breaches of the language skills, commit' },
    { title: 'Review', detail: 'code-review or the plan review, fix real findings, commit, decide whether to continue' },
    { title: 'Tidy', detail: 'vet tests and comments on code, compact a plan, commit' },
  ],
}

// args: {target: string, repoDir: string (absolute), plan: boolean, versioned: boolean, languages: string[], maxRounds: number}
// The agents' instructions live in ../references/; this script only sequences them and checks what they report.
const { maxRounds = 100, target, repoDir, plan = false, versioned = true, languages = [] } = args
const REFS = '~/.claude/skills/review-flow/references'

const obj = properties => ({ type: 'object', properties, required: Object.keys(properties) })
const str = description => ({ type: 'string', description })
const bool = description => ({ type: 'boolean', description })
const list = (items, description) => ({ type: 'array', items, description })
const SEVERITY = { type: 'string', enum: ['Critical', 'High', 'Medium', 'Low'] }

// Every field is required, so an agent that declines the work needs `blocked` to say so instead of inventing values.
const COMMON = {
  headBefore: str('short HEAD sha read before you changed anything'),
  headAfter: str('short HEAD sha read after committing; equal to headBefore when you did not commit'),
  blocked: bool('true when you did not do the work; the other fields are then empty'),
  note: str('why you stopped when blocked; otherwise empty'),
}
const REFACTOR = obj({
  findings: list(obj({
    key: str('file:symbol — the smell, in a few words'),
    severity: SEVERITY,
    applied: bool('true when you applied it'),
  }), 'every rated finding, applied or not'),
  intentQuestions: list(str('file:line — the question, consumers, cost, migration'), 'decisions left for the user, per common/intent-questions.md'),
  ...COMMON,
})
const PERF = obj({
  findings: list(obj({
    key: str('file:symbol — the choice and its alternative, in a few words'),
    severity: SEVERITY,
    estimate: str('the estimated or measured delta, with its assumption'),
    applied: bool('true when you applied it'),
  }), 'every rated finding, applied or not'),
  intentQuestions: list(str('file:line — the question, consumers, cost, migration'), 'decisions left for the user, per common/intent-questions.md'),
  ...COMMON,
})
const IDIOMS = obj({
  findings: list(obj({
    key: str('file:symbol — the language-skill rule broken, in a few words'),
    severity: SEVERITY,
    applied: bool('true when you applied it'),
  }), 'every rated finding, applied or not'),
  intentQuestions: list(str('file:line — the question, consumers, cost, migration'), 'decisions left for the user, per common/intent-questions.md'),
  ...COMMON,
})
const REVIEW = obj({
  findings: list(obj({
    key: str('file:symbol — the defect, in a few words'),
    severity: SEVERITY,
    fresh: bool('false when the ledger already holds this finding, however reworded'),
    outcome: { type: 'string', enum: ['fixed', 'declined'] },
    reason: str('why it was declined; empty when fixed'),
  }), 'every finding the correctness lens returned'),
  intentQuestions: list(str('file:line — the question, consumers, cost, migration'), 'decisions left for the user, per common/intent-questions.md'),
  continue: bool('true when any fresh finding rated Medium or above was fixed'),
  ...COMMON,
})
const TIDY = obj({
  changes: list(str('file:symbol — the test, comment or passage changed, and how'), 'every tidy edit'),
  flagged: list(str('file:line — the defect a test you wrote exposed, or the passage kept because cutting it might lose a fact'), 'what you left for the user'),
  ...COMMON,
})

const instruct = (file, params) =>
  `Read ${REFS}/${file} and follow it as your instructions. Invoke the code-review skill only where they say to and with the arguments they give, never while activating skills.\n\nParameters:\n` +
  Object.entries(params).map(([k, v]) => `- ${k}: ${v}`).join('\n')

// agent() yields null when it dies on an API error after retries; fail the run and leave the tree for the next run.
async function run(file, params, opts) {
  const result = await agent(instruct(file, params), opts)
  if (!result) throw new Error(`${opts.label} failed; the tree may hold its uncommitted work`)
  return result
}

// A step that changed a versioned target must have committed it; an unversioned plan is never committed.
const uncommitted = (r, changed) => versioned && changed && r.headAfter === r.headBefore
// Every agent gets the same three parameters.
const common = { target, repoDir, versioned }

const ledger = []        // every review finding seen: {key, severity, outcome}
const applied = []       // every refactor applied: key
const appliedPerf = []   // every perf change applied: key
const appliedIdioms = [] // every language-skill fix applied: key
const rounds = []
const intentQuestions = []
const flagged = []       // what the tidy step left for the user rather than change behavior or lose a fact
const addNew = (into, items) => items.forEach(i => { if (!into.includes(i)) into.push(i) })
// Steps never re-raise or foreclose an open question, so it reaches the user undecided.
const raise = qs => addNew(intentQuestions, qs)
let idiomsAt = ''        // HEAD after the last idioms step; the next one vets only the commits since
let tidiedAt = ''        // HEAD after the last tidy; the next one vets only the commits since
let stopReason = 'cap'

for (let n = 1; n <= maxRounds; n++) {
  const ref = await run('refactor.md',
    { ...common, appliedRefactors: JSON.stringify(applied), openQuestions: JSON.stringify(intentQuestions) },
    { label: `refactor:r${n}`, phase: 'Refactor', schema: REFACTOR })
  if (ref.blocked) { stopReason = `blocked: refactor in round ${n}: ${ref.note}`; break }
  const refApplied = ref.findings.filter(f => f.applied)
  if (uncommitted(ref, refApplied.length)) {
    stopReason = `blocked: refactor in round ${n} applied changes but left HEAD at ${ref.headBefore}`
    break
  }
  applied.push(...refApplied.map(f => f.key))
  raise(ref.intentQuestions)
  log(`round ${n}: ${refApplied.length} refactors applied${refApplied.length ? ` (${ref.headAfter})` : ''}`)

  const perf = await run('perf.md',
    { ...common, appliedPerf: JSON.stringify(appliedPerf), openQuestions: JSON.stringify(intentQuestions) },
    { label: `perf:r${n}`, phase: 'Perf', schema: PERF })
  if (perf.blocked) { stopReason = `blocked: perf in round ${n}: ${perf.note}`; break }
  const perfApplied = perf.findings.filter(f => f.applied)
  if (uncommitted(perf, perfApplied.length)) {
    stopReason = `blocked: perf in round ${n} applied changes but left HEAD at ${perf.headBefore}`
    break
  }
  appliedPerf.push(...perfApplied.map(f => f.key))
  raise(perf.intentQuestions)
  log(`round ${n}: ${perfApplied.length} perf changes applied${perfApplied.length ? ` (${perf.headAfter})` : ''}`)

  // A code target is always versioned, so HEAD says whether any step committed since the last idioms step.
  let idioms = null
  let idiomsApplied = []
  if (!plan && languages.length && perf.headAfter !== idiomsAt) {
    idioms = await run('idioms.md',
      { ...common, languages: languages.join(', '), since: idiomsAt, appliedIdioms: JSON.stringify(appliedIdioms), openQuestions: JSON.stringify(intentQuestions) },
      { label: `idioms:r${n}`, phase: 'Idioms', schema: IDIOMS })
    if (idioms.blocked) { stopReason = `blocked: idioms in round ${n}: ${idioms.note}`; break }
    idiomsApplied = idioms.findings.filter(f => f.applied)
    if (uncommitted(idioms, idiomsApplied.length)) {
      stopReason = `blocked: idioms in round ${n} applied changes but left HEAD at ${idioms.headBefore}`
      break
    }
    idiomsAt = idioms.headAfter
    appliedIdioms.push(...idiomsApplied.map(f => f.key))
    raise(idioms.intentQuestions)
    log(`round ${n}: ${idiomsApplied.length} idiom fixes applied${idiomsApplied.length ? ` (${idioms.headAfter})` : ''}`)
  }

  const rev = await run('review.md',
    { ...common, ledger: JSON.stringify(ledger), openQuestions: JSON.stringify(intentQuestions) },
    { label: `review:r${n}`, phase: 'Review', schema: REVIEW })
  if (rev.blocked) { stopReason = `blocked: review in round ${n}: ${rev.note}`; break }
  const fixed = rev.findings.filter(f => f.outcome === 'fixed')
  if (uncommitted(rev, fixed.length)) {
    stopReason = `blocked: review in round ${n} fixed findings but left HEAD at ${rev.headBefore}`
    break
  }
  raise(rev.intentQuestions)
  ledger.push(...rev.findings.map(({ key, severity, outcome }) => ({ key, severity, outcome })))

  const significant = rev.findings.filter(f => f.fresh && f.outcome === 'fixed' && f.severity !== 'Low').length
  const round = {
    n,
    refactor: { applied: refApplied.map(f => `${f.severity} ${f.key}`), sha: ref.headAfter },
    perf: { applied: perfApplied.map(f => `${f.severity} ${f.key} (${f.estimate})`), sha: perf.headAfter },
    ...(idioms && { idioms: { applied: idiomsApplied.map(f => `${f.severity} ${f.key}`), sha: idioms.headAfter } }),
    review: { fixed: fixed.length, declined: rev.findings.length - fixed.length, significant, sha: rev.headAfter },
    belowFloor: [
      ...ref.findings.filter(f => !f.applied).map(f => `refactor ${f.severity} ${f.key}`),
      ...perf.findings.filter(f => !f.applied).map(f => `perf ${f.severity} ${f.key} (${f.estimate})`),
      ...(idioms ? idioms.findings.filter(f => !f.applied).map(f => `idioms ${f.severity} ${f.key}`) : []),
    ],
  }
  rounds.push(round)
  log(`round ${n}: review fixed ${fixed.length}/${rev.findings.length}, ${significant} fresh Medium+ (${rev.headAfter})`)

  // Tidy runs after the review, so the final round's tidy commit gets no review: it must change no behavior.
  // Round 1 tidies the whole target; a later round only what it changed, so a round that changed nothing skips it.
  if (n === 1 || refApplied.length || perfApplied.length || idiomsApplied.length || fixed.length) {
    const tidy = await run('tidy.md',
      { ...common, plan, since: tidiedAt },
      { label: `tidy:r${n}`, phase: 'Tidy', schema: TIDY })
    if (tidy.blocked) { stopReason = `blocked: tidy in round ${n}: ${tidy.note}`; break }
    if (uncommitted(tidy, tidy.changes.length)) {
      stopReason = `blocked: tidy in round ${n} made changes but left HEAD at ${tidy.headBefore}`
      break
    }
    tidiedAt = tidy.headAfter
    addNew(flagged, tidy.flagged)
    round.tidy = { changes: tidy.changes, sha: tidy.headAfter }
    log(`round ${n}: ${tidy.changes.length} tidy edits${tidy.changes.length ? ` (${tidy.headAfter})` : ''}`)
  }

  if (!rev.continue) { stopReason = 'converged'; break }
}

return { stopReason, rounds, intentQuestions, flagged }
