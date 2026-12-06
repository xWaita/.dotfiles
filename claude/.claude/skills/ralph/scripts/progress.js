export const meta = {
  name: 'ralph-progress',
  description: 'Cut a ralph plan into blocks and refine it in passes: re-judge the block split, check the blocks against each other, draft or review each checklist, fix the mechanical spec defects, then compact and commit what the pass changed, until a pass leaves nothing to check',
  phases: [
    { title: 'progress-cut', detail: 'one agent alone: create PROGRESS.md when absent, otherwise work toward the optimal block split' },
    { title: 'progress-review', detail: 'one agent alone: check edges, shared files, interfaces, coverage and worktree rows' },
    { title: 'block-review', detail: 'per block, in parallel: draft an empty checklist, otherwise review all of it and fix' },
    { title: 'spec-apply', detail: 'one agent alone: fix the mechanical spec defects the other steps reported' },
    { title: 'progress-compact', detail: 'one agent alone: tighten what the pass changed, then commit the pass' },
  ],
}

// args: {specPath, progressPath, blocksDir: string (absolute), blocks: [{name, status, tasks}] (empty when PROGRESS.md
//        does not exist), only: string[], maxPasses: number, cutOnly: boolean, versioned: boolean, repoHint: string,
//        settings: string}
// The agents' instructions live in ../references/progress/; this script only sequences them and checks what they report.
// Only progress-compact commits: once per pass, with the message this script builds.
const { maxPasses = 100, blocks: initial = [], only = [], cutOnly = false, versioned = false, repoHint = '', settings = '', ...plan } = args
const REFS = '~/.claude/skills/ralph/references/progress'
const SHARED = [`${REFS}/step.md`]
const FROZEN = ['running', 'done']
// The Workflow tool fails every agent() past 1000 in one run.
const MAX_AGENTS = 950
// Naming blocks scopes the run to them, so the set of blocks is then fixed.
const cutOpen = !only.length

const obj = properties => ({ type: 'object', properties, required: Object.keys(properties) })
const str = description => ({ type: 'string', description })
const bool = description => ({ type: 'boolean', description })
const int = description => ({ type: 'integer', description })
const list = (items, description) => ({ type: 'array', items, description })
const SEVERITY = { type: 'string', enum: ['Critical', 'High', 'Medium', 'Low'] }
const finding = (where, extra = {}) => obj({
  key: str(`${where} — the gap, in a few words`),
  impact: { type: 'string', enum: ['unrecoverable', 'severe', 'moderate', 'minor'] },
  exposure: { type: 'string', enum: ['high', 'medium', 'low'] },
  severity: SEVERITY,
  consequence: str("what goes wrong if the finding stays: the wrong choice the implementing agent would make and whether the task's proof fails on it, or what is built wrong or late whatever that agent chooses"),
  fresh: bool('false when the ledger already holds this finding, however reworded'),
  outcome: { type: 'string', enum: ['fixed', 'declined', 'question'] },
  reason: str('why it was declined; empty otherwise'),
  ...extra,
})
const EDITED = { blocks: list(str('a block name'), 'blocks whose files the fix edited or created; empty when it edited none') }
const QUESTIONS = list(str('file:line — the question, consumers, cost, migration'), 'decisions left for the user, per common/intent-questions.md')
const DEFECTS = list(str('a spec defect, in the form step.md gives'), 'defects in SPEC.md, for spec-apply')
const PROGRESS_ISSUES = list(str('file:line — the defect'), 'defects in PROGRESS.md or between blocks, for progress-review')
const BLOCK = {
  name: str('the block name, as PROGRESS.md and its file name spell it'),
  status: str('its status in PROGRESS.md'),
  tasks: int('top-level tasks in its file, ticked or not'),
}

// Every field is required, so an agent that declines the work needs `blocked` to say so instead of inventing values.
const COMMON = {
  blocked: bool('true when you did not do the work; the other fields are then empty'),
  note: str('why you stopped when blocked; otherwise empty'),
}
const SCHEMAS = {
  'progress-cut': obj({
    blocks: list(obj({
      ...BLOCK,
      estimate: int('tasks the block will hold: its count once it has tasks, otherwise your estimate'),
    }), 'every block in PROGRESS.md as it now stands'),
    criticalPath: str('the critical path and its length in tasks, as `api → sync, ~25 tasks`; `~` when any block on it is estimated'),
    findings: list(finding('block or PROGRESS.md:line', EDITED), 'every finding on the block split, each with its outcome'),
    specDefects: DEFECTS,
    questions: QUESTIONS,
    ...COMMON,
  }),
  'progress-review': obj({
    blocks: list(obj(BLOCK), 'every block in PROGRESS.md as it now stands'),
    findings: list(finding('block or PROGRESS.md:line', EDITED), 'every finding on the index and between blocks, each with its outcome'),
    cutIssues: list(str('file:line — the defect'), 'defects whose fix would add, remove, split or merge a block, for progress-cut'),
    specDefects: DEFECTS,
    questions: QUESTIONS,
    ...COMMON,
  }),
  'block-draft': obj({
    tasks: int('top-level tasks written'),
    specDefects: DEFECTS,
    progressIssues: PROGRESS_ISSUES,
    questions: QUESTIONS,
    ...COMMON,
  }),
  'block-review': obj({
    openTasks: int('unticked top-level tasks when you started'),
    findings: list(finding('task id and title, or file:line'), 'every finding, each with its outcome'),
    tasks: int('top-level tasks in the file when you finished, ticked or not'),
    specDefects: DEFECTS,
    progressIssues: PROGRESS_ISSUES,
    questions: QUESTIONS,
    ...COMMON,
  }),
  'spec-apply': obj({
    fixes: list(obj({
      change: str('§heading — what the spec said, then what it says now'),
      evidence: str('the file:line or §heading that settles it'),
      severity: SEVERITY,
      blocks: list(str('a block name'), 'unfrozen blocks whose tasks cite, build or pin what changed'),
    }), 'every edit to SPEC.md'),
    declined: list(str('the defect — why it is not one'), 'reports that were not defects'),
    questions: QUESTIONS,
    ...COMMON,
  }),
  'progress-compact': obj({
    changes: list(str('what moved, was cut or was rewritten, and where'), 'every compaction edit'),
    flagged: list(str('file:line — a passage you were unsure about and kept'), 'passages left for the user'),
    commit: str('the short sha of the commit you made; empty when you committed nothing'),
    ...COMMON,
  }),
}
const PHASE = { 'block-draft': 'block-review' }

const instruct = (step, params) =>
  `Read these files in order and follow them together as your instructions:\n${[...SHARED, `${REFS}/${step}.md`].map(f => `- ${f}`).join('\n')}\n\nParameters:\n` +
  Object.entries(params).map(([k, v]) => `- ${k}: ${v}`).join('\n')

let pass = 0
let spawned = 0
// agent() yields null when it dies on an API error after retries.
async function run(step, subject, params) {
  spawned++
  const label = `${step}:${subject ? `${subject}:` : ''}p${pass}`
  const result = await agent(instruct(step, { ...plan, ...params }), { label, phase: PHASE[step] ?? step, schema: SCHEMAS[step] })
  if (!result) throw new Error(`${label} failed; the plan files may hold its unfinished work`)
  if (result.blocked) throw new Error(`${label}: ${result.note}`)
  return result
}

let blocks = initial
let defects = []            // spec defects no spec-apply has seen yet
let progressIssues = []     // issues no progress-review has seen yet
let cutIssues = []          // issues no progress-cut has seen yet
let queue = new Set(cutOpen ? initial.map(b => b.name) : only)   // blocks owed a review in this pass
let next = new Set()        // blocks owed a review in the next pass
let weighed = {}            // each block's task count when progress-cut last ran
let estimates = {}
let criticalPath = ''
const state = {}            // per block: {ledger, changes, ...counts}
const at = name => (state[name] ??= { ledger: [], changes: [], drafts: 0, reviews: 0, fixed: 0, significant: 0 })
const handled = []          // spec defects a spec-apply fixed, declined or turned into a question
const cutLedger = []
const progressLedger = []
const barren = new Set()    // blocks whose draft found nothing to build
const passes = []
const questions = []
const specFixes = []
const cuts = []
const progressFixes = []
const flagged = []
const addNew = (into, items) => items.forEach(i => { if (!into.includes(i)) into.push(i) })
const live = b => !FROZEN.includes(b.status)
const owed = b => live(b) && (b.tasks ? queue.has(b.name) : !barren.has(b.name))
const names = bs => bs.map(b => b.name).sort().join(', ')
const moved = () => cutOpen && blocks.some(b => live(b) && weighed[b.name] !== b.tasks)
const frozenLost = (before, after) => before.filter(b => !live(b) && !after.some(a => a.name === b.name && a.status === b.status))
const ledgerEntry = ({ key, severity, outcome }) => ({ key, severity, outcome })
const fixed = f => f.outcome === 'fixed'
const significant = f => fixed(f) && f.fresh && f.severity !== 'Low'
const raise = qs => qs.forEach(q => {
  if (questions.includes(q)) return
  questions.push(q)
  log(`pass ${pass} question: ${q}`)
})
const forCut = items => (cutOpen ? addNew(cutIssues, items) : raise(items))
// Records an edit another agent made to a block, and queues the block for a review when asked to.
const touch = (into, name, change, requeue) => {
  if (!blocks.some(b => b.name === name && live(b))) return
  at(name).changes.push(change)
  if (requeue) into.add(name)
}
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const sum = (items, pick) => items.reduce((n, i) => n + pick(i), 0)
const planName = plan.specPath.split('/').slice(-2)[0]
const RANK = ['Critical', 'High', 'Medium', 'Low']
const ranked = items => [...items].sort((a, b) => RANK.indexOf(a.severity) - RANK.indexOf(b.severity))
const fixLines = fixes => ranked(fixes).map(f => `- [${f.severity}] ${f.key}`)
const section = (title, lines = []) => ['', title, ...lines]
const cutLines = () => [
  `- Blocks: ${blocks.filter(live).map(b => `${b.name} (~${plural(estimates[b.name] ?? b.tasks, 'task')})`).join(', ')}`,
  `- Critical path: ${criticalPath}`,
]
const cutMessage = () => [
  `progress: cut ${planName} into ${plural(blocks.filter(live).length, 'block')}`,
  '',
  ...cutLines(),
  `- Spec defects: ${defects.length}; questions: ${questions.length}`,
].join('\n')
// One section per step that wrote something and one line per fix: the commit is the only record of what a pass did.
const passMessage = (work, raised, again) => {
  const drafted = work.blocks.filter(b => b.drafted).length
  const fixes = work.cut.length + work.review.length + work.spec.length + sum(work.blocks, b => b.fixes.length)
  const cutInto = plural(blocks.filter(live).length, 'block')
  const parts = [
    ...(work.created ? [`cut into ${cutInto}`] : []),
    ...(drafted ? [`${plural(drafted, 'block')} drafted`] : []),
    ...(fixes ? [plural(fixes, 'fix', 'fixes')] : []),
  ]
  return [
    `progress: refine ${planName}, pass ${pass}${parts.length ? ` (${parts.join(', ')})` : ''}`,
    ...(work.created ? section(`Cut: ${cutInto}`, cutLines()) : []),
    ...(work.cut.length ? section(`Cut: ${plural(work.cut.length, 'change')}`, fixLines(work.cut)) : []),
    ...(work.review.length ? section(`Progress review: ${plural(work.review.length, 'fix', 'fixes')}`, fixLines(work.review)) : []),
    ...work.blocks.flatMap(b => section(
      b.drafted ? `${b.name}: drafted, ${plural(b.tasks, 'task')}` : `${b.name}: ${plural(b.tasks, 'task')}, ${plural(b.fixes.length, 'fix', 'fixes')}`,
      fixLines(b.fixes),
    )),
    ...(work.spec.length ? section(`Spec: ${plural(work.spec.length, 'fix', 'fixes')}`, ranked(work.spec).map(f => `- [${f.severity}] ${f.change} (${f.evidence})`)) : []),
    ...(raised.length ? section(`Questions: ${raised.length}`, raised.map(q => `- ${q}`)) : []),
    '',
    again.length ? `Next pass: ${again.join(', ')}` : 'Converged',
  ].join('\n')
}
const result = stopReason => ({
  stopReason,
  cutSummary: stopReason === 'cut' ? cutLines().join('\n') : '',
  passes,
  blocks: Object.fromEntries(blocks.map(b => {
    const { ledger, changes, ...counts } = at(b.name)
    return [b.name, { tasks: b.tasks, ...counts }]
  })),
  questions,
  specDefects: defects,
  specFixes,
  cuts,
  progressFixes,
  flagged,
})

// One block's turn in a pass. It only reads shared state: the pass folds what it returns, in block order, so no prompt
// depends on which agent finished first and a resumed run rebuilds every prompt unchanged.
async function turn(b, shared) {
  const mine = { block: b.name, blockPath: `${plan.blocksDir}/${b.name}.md`, ...shared }
  try {
    if (!b.tasks) return { draft: await run('block-draft', b.name, mine) }
    const s = at(b.name)
    return { review: await run('block-review', b.name, { ...mine, ledger: JSON.stringify(s.ledger), changes: JSON.stringify(s.changes) }) }
  } catch (e) {
    return { failed: e.message }
  }
}

let stopReason = 'cap'
try {
  for (pass = 1; pass <= maxPasses; pass++) {
    // The cut may add blocks to a pass; the 50 agents between MAX_AGENTS and the tool's limit cover them.
    if (spawned + blocks.filter(live).length + 4 > MAX_AGENTS) {
      log(`stopping before pass ${pass}: ${spawned} agents started, and the Workflow tool allows 1000 in one run`)
      break
    }
    next = new Set()
    const asked = questions.length
    const rec = { n: pass, blocks: 0, cuts: 0, progressFixes: 0, drafted: 0, reviewed: 0, significant: 0, specFixes: 0, questions: 0, commit: '' }
    const known = () => ({ handledDefects: JSON.stringify(handled), openQuestions: JSON.stringify(questions) })
    // What the pass wrote: `files` goes to progress-compact, the rest into the commit message.
    const work = { created: false, cut: [], review: [], blocks: [], spec: [], files: {} }
    const wrote = (file, change) => (work.files[file] ??= []).push(change)
    const wroteBlock = (name, change) => {
      if (blocks.some(b => b.name === name && live(b))) wrote(`blocks/${name}.md`, change)
    }
    const close = async message => {
      if (!Object.keys(work.files).length && !work.spec.length) return
      const done = await run('progress-compact', '', { versioned, changes: JSON.stringify(work.files), message: JSON.stringify(message) })
      rec.commit = done.commit
      addNew(flagged, done.flagged)
      log(`pass ${pass}: ${plural(done.changes.length, 'compaction edit')}${done.commit ? `, committed ${done.commit}` : ''}`)
    }

    if (cutOpen && (pass === 1 || cutIssues.length || moved())) {
      const before = blocks
      const cut = await run('progress-cut', '', {
        repoHint,
        settings,
        weighed: JSON.stringify(weighed),
        issues: JSON.stringify(cutIssues),
        ledger: JSON.stringify(cutLedger),
        ...known(),
      })
      const lost = frozenLost(before, cut.blocks)
      if (lost.length) return result(`blocked: progress-cut in pass ${pass} dropped or changed the frozen blocks ${names(lost)}`)
      blocks = cut.blocks.map(({ estimate, ...b }) => b)
      estimates = Object.fromEntries(cut.blocks.map(b => [b.name, b.estimate]))
      criticalPath = cut.criticalPath
      weighed = Object.fromEntries(blocks.map(b => [b.name, b.tasks]))
      cutIssues = []
      cutLedger.push(...cut.findings.map(ledgerEntry))
      // A re-cut block is reviewed again whatever severity the agent gave the change: no agent has read its tasks there.
      blocks.forEach(b => {
        const was = before.find(o => o.name === b.name)
        if (!was) touch(queue, b.name, 'progress-cut: the block is new', true)
        else if (was.tasks !== b.tasks) touch(queue, b.name, `progress-cut: ${plural(was.tasks, 'task')} became ${b.tasks}`, true)
      })
      const fixes = cut.findings.filter(fixed)
      rec.cuts = fixes.length
      work.cut = fixes
      if (!before.length && blocks.length) {
        work.created = true
        wrote('PROGRESS.md', 'progress-cut: created the index')
      }
      fixes.forEach(f => {
        const text = `${f.severity} ${f.key}`
        cuts.push(text)
        log(`pass ${pass} cut change: ${text}`)
        wrote('PROGRESS.md', `cut change: ${f.key}`)
        f.blocks.forEach(name => {
          touch(queue, name, `cut change: ${f.key}`, f.fresh)
          wroteBlock(name, `cut change: ${f.key}`)
        })
      })
      addNew(defects, cut.specDefects)
      raise(cut.questions)
    }

    if (pass === 1 || rec.cuts || progressIssues.length || blocks.some(b => live(b) && queue.has(b.name))) {
      const review = await run('progress-review', '', {
        changes: JSON.stringify(Object.fromEntries(blocks.filter(b => live(b) && queue.has(b.name)).map(b => [b.name, at(b.name).changes]))),
        issues: JSON.stringify(progressIssues),
        ledger: JSON.stringify(progressLedger),
        ...known(),
      })
      if (names(review.blocks) !== names(blocks) || frozenLost(blocks, review.blocks).length) {
        return result(`blocked: progress-review in pass ${pass} changed the set of blocks, which only progress-cut may: ${names(blocks)} → ${names(review.blocks)}`)
      }
      blocks = review.blocks
      progressIssues = []
      progressLedger.push(...review.findings.map(ledgerEntry))
      const fixes = review.findings.filter(fixed)
      rec.progressFixes = fixes.length
      work.review = fixes
      fixes.forEach(f => {
        const text = `${f.severity} ${f.key}`
        progressFixes.push(text)
        log(`pass ${pass} progress-review fix: ${text}`)
        wrote('PROGRESS.md', `progress-review fix: ${f.key}`)
        f.blocks.forEach(name => {
          touch(queue, name, `progress-review fix: ${f.key}`, significant(f))
          wroteBlock(name, `progress-review fix: ${f.key}`)
        })
      })
      addNew(defects, review.specDefects)
      forCut(review.cutIssues)
      raise(review.questions)
    }
    rec.blocks = blocks.filter(live).length
    if (cutOnly) {
      rec.questions = questions.length - asked
      passes.push(rec)
      await close(cutMessage())
      return result('cut')
    }

    const targets = blocks.filter(owed)
    const shared = known()
    const turns = await pipeline(targets, b => turn(b, shared))
    const failed = turns.map((t, i) => (t ? t.failed : `${targets[i].name}: its agents returned nothing`)).filter(Boolean)
    if (failed.length) return result(`blocked: ${failed.join('; ')}`)
    turns.forEach(({ draft, review }, i) => {
      const b = targets[i]
      const s = at(b.name)
      const report = draft || review
      addNew(defects, report.specDefects)
      addNew(progressIssues, report.progressIssues)
      raise(report.questions)
      if (draft) {
        s.drafts++
        rec.drafted++
        b.tasks = draft.tasks
        // A draft is reviewed by another agent in the next pass, never in the pass that wrote it.
        if (draft.tasks) {
          next.add(b.name)
          work.blocks.push({ name: b.name, tasks: draft.tasks, drafted: true, fixes: [] })
          wroteBlock(b.name, `drafted ${plural(draft.tasks, 'task')}`)
        } else {
          barren.add(b.name)
          forCut([`blocks/${b.name}.md — its draft found nothing to build`])
        }
        return
      }
      if (!review.openTasks) return
      const fixes = review.findings.filter(fixed)
      const fresh = fixes.filter(significant)
      s.ledger.push(...review.findings.map(ledgerEntry))
      s.reviews++
      s.fixed += fixes.length
      s.significant += fresh.length
      rec.reviewed++
      rec.significant += fresh.length
      s.changes = fresh.map(f => `review fix: ${f.severity} ${f.key}`)
      if (fresh.length) next.add(b.name)
      b.tasks = review.tasks
      if (!fixes.length) return
      work.blocks.push({ name: b.name, tasks: review.tasks, drafted: false, fixes })
      fixes.forEach(f => wroteBlock(b.name, `review fix: ${f.severity} ${f.key}`))
    })

    if (defects.length) {
      const applied = await run('spec-apply', '', { defects: JSON.stringify(defects), ...known() })
      // Every defect handed over counts as handled, so one the agent leaves out cannot keep the loop alive.
      handled.push(...defects)
      defects = []
      rec.specFixes = applied.fixes.length
      work.spec = applied.fixes
      applied.fixes.forEach(f => {
        const text = `${f.severity} ${f.change} (${f.evidence})`
        specFixes.push(text)
        log(`pass ${pass} spec fix: ${text}`)
        f.blocks.forEach(name => touch(next, name, `spec fix: ${f.change}`, f.severity !== 'Low'))
      })
      raise(applied.questions)
    }

    rec.questions = questions.length - asked
    passes.push(rec)
    queue = next
    const again = [
      ...blocks.filter(owed).map(b => b.name),
      ...(cutIssues.length || moved() ? ['progress-cut'] : []),
      ...(progressIssues.length ? ['progress-review'] : []),
    ]
    log(`pass ${pass}: ${rec.blocks} blocks, ${rec.cuts} cut changes, ${rec.progressFixes} progress-review fixes, drafted ${rec.drafted}, reviewed ${rec.reviewed} (${rec.significant} fresh Medium+ fixed), ${rec.specFixes} spec fixes; next pass: ${again.join(', ') || 'none'}`)
    await close(passMessage(work, questions.slice(asked), again))
    if (!again.length) {
      stopReason = 'converged'
      break
    }
  }
} catch (e) {
  return result(`blocked: ${e.message}`)
}

return result(stopReason)
