export const meta = {
  name: 'review-flow',
  description: 'Apply a design lens (refactor), an efficiency lens (perf) and the language skills (idioms, code only), correctness-review (code-review, or the ralph plan review on a plan), then tidy (tests and comments on code, compaction on a plan) a target, committing each, until the review finds nothing significant',
  phases: [
    { title: 'Refactor', detail: 'apply Medium+ refactors around the target, commit' },
    { title: 'Perf', detail: 'apply Medium+ efficiency fixes, commit' },
    { title: 'Idioms', detail: 'code targets only: fix Medium+ breaches of the language skills, commit' },
    { title: 'Review', detail: 'code-review or the plan review, fix real findings, commit, decide whether to continue' },
    { title: 'Tidy', detail: 'vet tests and comments on code, compact a plan, commit' },
  ],
}

// args: {target: string, repoDir: string (absolute), plan: boolean, versioned: boolean, languages: string[], maxRounds: number, context?: string, labelPrefix?: string}
// ralph/scripts/run.js runs this script as a child workflow: these args and the returned shape are a contract with it.
// The agents' instructions live in ../references/; this script only sequences them and checks what they report.
const { maxRounds = 100, target, repoDir, plan = false, versioned = true, languages = [], context = '', labelPrefix = '' } = args
const REFS = '~/.claude/skills/review-flow/references'
const SHARED = ['~/.claude/skills/common/flow-step.md', `${REFS}/round.md`]
const KIND = plan ? 'plan' : 'code'
// What a step's agent reads, in order; a step.md cites any other file in its folder itself.
const lensFiles = step => [...SHARED, `${REFS}/lens.md`, `${REFS}/${step}/step.md`]
const kindFiles = step => [...SHARED, `${REFS}/${step}/step.md`, `${REFS}/${step}/${KIND}.md`]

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
const INTENT = list(str('file:line — the question, consumers, cost, migration'), 'decisions left for the user, per common/intent-questions.md')
const lensSchema = (key, extra = {}) => obj({
  findings: list(obj({
    key: str(key),
    severity: SEVERITY,
    ...extra,
    applied: bool('true when you applied it'),
  }), 'every rated finding, applied or not'),
  intentQuestions: INTENT,
  ...COMMON,
})
// `applied` holds the keys of every fix the lens applied, across rounds.
const LENSES = {
  refactor: {
    phase: 'Refactor', noun: 'refactors', applied: [],
    schema: lensSchema('file:symbol — the smell, in a few words'),
  },
  perf: {
    phase: 'Perf', noun: 'perf changes', applied: [],
    schema: lensSchema('file:symbol — the choice and its alternative, in a few words',
      { estimate: str('the estimated or measured delta, with its assumption') }),
  },
  idioms: {
    phase: 'Idioms', noun: 'idiom fixes', applied: [],
    schema: lensSchema('file:symbol — the language-skill rule broken, in a few words'),
  },
}
const REVIEW = obj({
  findings: list(obj({
    key: str('file:symbol — the defect, in a few words'),
    severity: SEVERITY,
    fresh: bool('false when the ledger already holds this finding, however reworded'),
    outcome: { type: 'string', enum: ['fixed', 'declined'] },
    reason: str('why it was declined; empty when fixed'),
  }), 'every finding the correctness lens returned'),
  intentQuestions: INTENT,
  continue: bool('true when any fresh finding rated Medium or above was fixed'),
  ...COMMON,
})
const TIDY = obj({
  changes: list(str('file:symbol — the test, comment or passage changed, and how'), 'every tidy edit'),
  flagged: list(str('file:line — the defect a test you wrote exposed, or the passage kept because cutting it might lose a fact'), 'what you left for the user'),
  ...COMMON,
})

const instruct = (files, params) =>
  `Read these files in order and follow them together as your instructions:\n${files.map(f => `- ${f}`).join('\n')}\n\n` +
  'Invoke the code-review skill only where they say to and with the arguments they give, never while activating skills.\n\nParameters:\n' +
  Object.entries(params).map(([k, v]) => `- ${k}: ${v}`).join('\n')

// agent() yields null when it dies on an API error after retries; fail the run and leave the tree for the next run.
async function run(files, params, opts) {
  const result = await agent(instruct(files, params), opts)
  if (!result) throw new Error(`${opts.label} failed; the tree may hold its uncommitted work`)
  return result
}

// A step that changed a versioned target must have committed it; an unversioned plan is never committed.
const uncommitted = (r, changed) => versioned && changed && r.headAfter === r.headBefore
// Every agent gets the same parameters.
const common = { target, repoDir, versioned, ...(context && { context }) }

const ledger = []        // every review finding seen: {key, severity, outcome}
const rounds = []
const intentQuestions = []
const flagged = []       // what the tidy step left for the user rather than change behavior or lose a fact
const addNew = (into, items) => items.forEach(i => { if (!into.includes(i)) into.push(i) })
// Steps never re-raise or foreclose an open question, so it reaches the user undecided.
const raise = qs => addNew(intentQuestions, qs)
let idiomsAt = ''        // HEAD after the last idioms step; the next one vets only the commits since
let tidiedAt = ''        // HEAD after the last tidy; the next one vets only the commits since
let stopReason = 'cap'
const block = reason => { stopReason = `blocked: ${reason}`; return null }
const line = f => `${f.severity} ${f.key}` + ('estimate' in f ? ` (${f.estimate})` : '')

// Yields the step's report plus the findings it applied, or null once it has blocked the loop.
async function lensStep(step, n, params = {}) {
  const lens = LENSES[step]
  const r = await run(lensFiles(step),
    { ...common, ...params, applied: JSON.stringify(lens.applied), openQuestions: JSON.stringify(intentQuestions) },
    { label: `${labelPrefix}${step}:r${n}`, phase: lens.phase, schema: lens.schema })
  if (r.blocked) return block(`${step} in round ${n}: ${r.note}`)
  const applied = r.findings.filter(f => f.applied)
  if (uncommitted(r, applied.length)) return block(`${step} in round ${n} applied changes but left HEAD at ${r.headBefore}`)
  lens.applied.push(...applied.map(f => f.key))
  raise(r.intentQuestions)
  log(`${labelPrefix}round ${n}: ${applied.length} ${lens.noun} applied${applied.length ? ` (${r.headAfter})` : ''}`)
  return { ...r, applied }
}

for (let n = 1; n <= maxRounds; n++) {
  const refactor = await lensStep('refactor', n, { ledger: JSON.stringify(ledger) })
  if (!refactor) break
  const perf = await lensStep('perf', n)
  if (!perf) break
  const lensRuns = { refactor, perf }
  // A code target is always versioned, so HEAD says whether any step committed since the last idioms step.
  if (!plan && languages.length && perf.headAfter !== idiomsAt) {
    const idioms = await lensStep('idioms', n, { languages: languages.join(', '), since: idiomsAt })
    if (!idioms) break
    idiomsAt = idioms.headAfter
    lensRuns.idioms = idioms
  }

  const rev = await run(kindFiles('review'),
    { ...common, ledger: JSON.stringify(ledger), openQuestions: JSON.stringify(intentQuestions) },
    { label: `${labelPrefix}review:r${n}`, phase: 'Review', schema: REVIEW })
  if (rev.blocked) { block(`review in round ${n}: ${rev.note}`); break }
  const fixed = rev.findings.filter(f => f.outcome === 'fixed')
  if (uncommitted(rev, fixed.length)) { block(`review in round ${n} fixed findings but left HEAD at ${rev.headBefore}`); break }
  raise(rev.intentQuestions)
  ledger.push(...rev.findings.map(({ key, severity, outcome }) => ({ key, severity, outcome })))

  const significant = rev.findings.filter(f => f.fresh && f.outcome === 'fixed' && f.severity !== 'Low').length
  const round = {
    n,
    ...Object.fromEntries(Object.entries(lensRuns).map(([step, r]) => [step, { applied: r.applied.map(line), sha: r.headAfter }])),
    review: { fixed: fixed.length, declined: rev.findings.length - fixed.length, significant, sha: rev.headAfter },
    belowFloor: Object.entries(lensRuns).flatMap(([step, r]) => r.findings.filter(f => !f.applied).map(f => `${step} ${line(f)}`)),
  }
  rounds.push(round)
  log(`${labelPrefix}round ${n}: review fixed ${fixed.length}/${rev.findings.length}, ${significant} fresh Medium+ (${rev.headAfter})`)

  // Tidy runs after the review, so the final round's tidy commit gets no review: it must change no behavior.
  // Round 1 tidies the whole target; a later round only what it changed, so a round that changed nothing skips it.
  if (n === 1 || fixed.length || Object.values(lensRuns).some(r => r.applied.length)) {
    const tidy = await run(kindFiles('tidy'),
      { ...common, ...(plan ? {} : { since: tidiedAt }) },
      { label: `${labelPrefix}tidy:r${n}`, phase: 'Tidy', schema: TIDY })
    if (tidy.blocked) { block(`tidy in round ${n}: ${tidy.note}`); break }
    if (uncommitted(tidy, tidy.changes.length)) { block(`tidy in round ${n} made changes but left HEAD at ${tidy.headBefore}`); break }
    tidiedAt = tidy.headAfter
    addNew(flagged, tidy.flagged)
    round.tidy = { changes: tidy.changes, sha: tidy.headAfter }
    log(`${labelPrefix}round ${n}: ${tidy.changes.length} tidy edits${tidy.changes.length ? ` (${tidy.headAfter})` : ''}`)
  }

  if (!rev.continue) { stopReason = 'converged'; break }
}

return { stopReason, rounds, intentQuestions, flagged }
