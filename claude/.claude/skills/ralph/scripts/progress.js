export const meta = {
  name: 'ralph-progress',
  description: 'Refine a ralph plan in passes over all its blocks: draft or review each checklist and compact it, fix the mechanical PRD defects, then check the cut and the interfaces between blocks, until a pass changes no block at Medium or above',
  phases: [
    { title: 'Review', detail: 'per block, in parallel: draft an empty checklist, otherwise review all of it and fix' },
    { title: 'Compact', detail: 'per block the review changed: tighten the wording, merge under-floor tasks' },
    { title: 'PRD', detail: 'one agent alone: fix the mechanical PRD defects the blocks reported' },
    { title: 'Structure', detail: 'one agent alone: check the cut as a schedule and the interfaces between blocks' },
  ],
}

// args: {prdPath, progressPath, blocksDir: string (absolute),
//        blocks: [{name, status, tasks}], only: string[], maxPasses: number, prdDefects: string[]}
// The agents' instructions live in ../references/progress/; this script only sequences them and checks what they report.
// No agent commits: the main session commits the plan once, with the message this script returns.
const { maxPasses = 100, blocks: initial, only = [], prdDefects: seeded = [], ...plan } = args
const REFS = '~/.claude/skills/ralph/references/progress'
const SHARED = [`${REFS}/step.md`]
const FROZEN = ['running', 'done', 'merged']
// The Workflow tool fails every agent() past 1000 in one run.
const MAX_AGENTS = 950

const obj = properties => ({ type: 'object', properties, required: Object.keys(properties) })
const str = description => ({ type: 'string', description })
const bool = description => ({ type: 'boolean', description })
const int = description => ({ type: 'integer', description })
const list = (items, description) => ({ type: 'array', items, description })
const SEVERITY = { type: 'string', enum: ['Critical', 'High', 'Medium', 'Low'] }
const finding = (where, extra = {}) => obj({
  key: str(`${where} — the gap, in a few words`),
  severity: SEVERITY,
  fresh: bool('false when the ledger already holds this finding, however reworded'),
  outcome: { type: 'string', enum: ['fixed', 'declined', 'question'] },
  reason: str('why it was declined; empty otherwise'),
  ...extra,
})
const QUESTIONS = list(str('file:line — the question, consumers, cost, migration'), 'decisions left for the user, per common/intent-questions.md')
const DEFECTS = list(str('a PRD defect, in the form step.md gives'), 'defects in PRD.md, for the PRD step')
const ISSUES = list(str('file:line — the defect'), 'defects in PROGRESS.md or between blocks, for the structure step')

// Every field is required, so an agent that declines the work needs `blocked` to say so instead of inventing values.
const COMMON = {
  blocked: bool('true when you did not do the work; the other fields are then empty'),
  note: str('why you stopped when blocked; otherwise empty'),
}
const SCHEMAS = {
  draft: obj({
    tasks: int('top-level tasks written'),
    prdDefects: DEFECTS,
    structureIssues: ISSUES,
    questions: QUESTIONS,
    ...COMMON,
  }),
  review: obj({
    openTasks: int('unticked top-level tasks when you started'),
    findings: list(finding('task id and title, or file:line'), 'every finding, each with its outcome'),
    underFloor: bool('true when an unticked task is under the floor of tasks.md § Task sizing'),
    tasks: int('top-level tasks in the file when you finished, ticked or not'),
    prdDefects: DEFECTS,
    structureIssues: ISSUES,
    questions: QUESTIONS,
    ...COMMON,
  }),
  compact: obj({
    changes: list(str('what moved, merged, cut or was rewritten, and where'), 'every compaction edit'),
    merged: list(str('the merged checkbox and the tasks it now holds'), 'one entry per merge; empty when none'),
    flagged: list(str('file:line — a passage you were unsure about and kept'), 'passages left for the user'),
    tasks: int('top-level tasks in the file when you finished, ticked or not'),
    ...COMMON,
  }),
  prd: obj({
    fixes: list(obj({
      change: str('§heading — what the PRD said, then what it says now'),
      evidence: str('the file:line or §heading that settles it'),
      severity: SEVERITY,
      blocks: list(str('a block name'), 'unfrozen blocks whose tasks cite, build or pin what changed'),
    }), 'every edit to PRD.md'),
    declined: list(str('the defect — why it is not one'), 'reports that were not defects'),
    questions: QUESTIONS,
    ...COMMON,
  }),
  structure: obj({
    blocks: list(obj({
      name: str('the block name, as PROGRESS.md and its file name spell it'),
      status: str('its status in PROGRESS.md'),
      tasks: int('top-level tasks in its file, ticked or not'),
    }), 'every block in PROGRESS.md after this pass'),
    findings: list(finding('block or PROGRESS.md:line', {
      blocks: list(str('a block name'), 'blocks whose files the fix edited or created; empty when it edited none'),
    }), 'every finding on the block structure, each with its outcome'),
    prdDefects: DEFECTS,
    questions: QUESTIONS,
    ...COMMON,
  }),
}
const PHASE = { draft: 'Review', review: 'Review', compact: 'Compact', prd: 'PRD', structure: 'Structure' }

const instruct = (step, params) =>
  `Read these files in order and follow them together as your instructions:\n${[...SHARED, `${REFS}/${step}.md`].map(f => `- ${f}`).join('\n')}\n\nParameters:\n` +
  Object.entries(params).map(([k, v]) => `- ${k}: ${v}`).join('\n')

let pass = 0
let spawned = 0
// agent() yields null when it dies on an API error after retries.
async function run(step, subject, params) {
  spawned++
  const label = `${step}:${subject ? `${subject}:` : ''}p${pass}`
  const result = await agent(instruct(step, { ...plan, ...params }), { label, phase: PHASE[step], schema: SCHEMAS[step] })
  if (!result) throw new Error(`${label} failed; the plan files may hold its unfinished work`)
  if (result.blocked) throw new Error(`${label}: ${result.note}`)
  return result
}

let blocks = initial
let defects = [...seeded]   // PRD defects no PRD step has seen yet
let issues = []             // structure issues no structure step has seen yet
let queue = new Set(only.length ? only : initial.map(b => b.name))   // blocks owed a review
let next = new Set()
const state = {}            // per block: {ledger, changes, ...counts}
const at = name => (state[name] ??= { ledger: [], changes: [], drafts: 0, reviews: 0, fixed: 0, significant: 0, compactions: 0 })
const handled = []          // PRD defects a PRD step fixed, declined or turned into a question
const structureLedger = []
const barren = new Set()    // blocks whose draft found nothing to build
const passes = []
const questions = []
const prdFixes = []
const structural = []
const flagged = []
const addNew = (into, items) => items.forEach(i => { if (!into.includes(i)) into.push(i) })
const live = b => !FROZEN.includes(b.status)
const owed = b => live(b) && (b.tasks ? queue.has(b.name) : !barren.has(b.name))
const names = bs => bs.map(b => b.name).sort().join(', ')
const ledgerEntry = ({ key, severity, outcome }) => ({ key, severity, outcome })
const significant = f => f.outcome === 'fixed' && f.fresh && f.severity !== 'Low'
const raise = qs => qs.forEach(q => {
  if (questions.includes(q)) return
  questions.push(q)
  log(`pass ${pass} question: ${q}`)
})
// Records an edit another agent made to a block, and queues the block when the edit is Medium or above.
const touch = (name, change, requeue) => {
  if (!blocks.some(b => b.name === name && live(b))) return
  at(name).changes.push(change)
  if (requeue) next.add(name)
}
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const sum = (items, pick) => items.reduce((n, i) => n + pick(i), 0)
// Every line is always present, zeros included, so the history can be grepped and compared across runs.
const commitMessage = stop => {
  const mine = blocks.filter(live)
  return [
    `progress: refine ${plan.prdPath.split('/').slice(-2)[0]} (${stop}, ${plural(passes.length, 'pass', 'passes')})`,
    '',
    `- Blocks: ${mine.length}, ${plural(sum(mine, b => b.tasks), 'task')}; ${sum(passes, p => p.drafted)} drafted`,
    `- Reviews: ${sum(passes, p => p.reviewed)}; ${plural(sum(Object.values(state), s => s.fixed), 'fix', 'fixes')}, ${sum(passes, p => p.significant)} fresh at Medium or above`,
    `- Compactions: ${sum(passes, p => p.compacted)}`,
    `- PRD fixes: ${prdFixes.length}`,
    `- Structural changes: ${structural.length}`,
    `- Questions: ${questions.length}; flagged passages: ${flagged.length}`,
    '',
    ...mine.map(b => `- ${b.name}: ${plural(b.tasks, 'task')}, ${plural(at(b.name).reviews, 'review')}, ${plural(at(b.name).fixed, 'fix', 'fixes')}`),
  ].join('\n').trimEnd()
}
const result = stopReason => ({
  stopReason,
  commitMessage: stopReason.startsWith('blocked') ? '' : commitMessage(stopReason),
  passes,
  blocks: Object.fromEntries(blocks.map(b => {
    const { ledger, changes, ...counts } = at(b.name)
    return [b.name, { tasks: b.tasks, ...counts }]
  })),
  questions,
  prdFixes,
  structural,
  flagged,
})

// One block's turn in a pass. It only reads shared state: the pass folds what it returns, in block order, so no prompt
// depends on which agent finished first and a resumed run rebuilds every prompt unchanged.
async function turn(b, shared) {
  const mine = { block: b.name, blockPath: `${plan.blocksDir}/${b.name}.md`, ...shared }
  try {
    if (!b.tasks) return { draft: await run('draft', b.name, mine) }
    const s = at(b.name)
    const review = await run('review', b.name, { ...mine, ledger: JSON.stringify(s.ledger), changes: JSON.stringify(s.changes) })
    const edited = review.findings.some(f => f.outcome === 'fixed')
    if (!review.openTasks || !(edited || review.underFloor)) return { review }
    return { review, compact: await run('compact', b.name, mine) }
  } catch (e) {
    return { failed: e.message }
  }
}

let stopReason = 'cap'
try {
  for (pass = 1; pass <= maxPasses; pass++) {
    const targets = blocks.filter(owed)
    if (spawned + 2 * targets.length + 2 > MAX_AGENTS) {
      log(`stopping before pass ${pass}: ${spawned} agents started, and the Workflow tool allows 1000 in one run`)
      break
    }
    next = new Set()
    const asked = questions.length
    const rec = { n: pass, drafted: 0, reviewed: 0, significant: 0, compacted: 0, prdFixes: 0, structural: 0, questions: 0 }
    const shared = { openQuestions: JSON.stringify(questions), handledDefects: JSON.stringify(handled) }

    const turns = await pipeline(targets, b => turn(b, shared))
    const failed = turns.map((t, i) => (t ? t.failed : `${targets[i].name}: its agents returned nothing`)).filter(Boolean)
    if (failed.length) return result(`blocked: ${failed.join('; ')}`)
    turns.forEach(({ draft, review, compact }, i) => {
      const b = targets[i]
      const s = at(b.name)
      const report = draft || review
      addNew(defects, report.prdDefects)
      addNew(issues, report.structureIssues)
      raise(report.questions)
      if (draft) {
        s.drafts++
        rec.drafted++
        b.tasks = draft.tasks
        // A draft is reviewed by another agent in the next pass, never in the pass that wrote it.
        if (draft.tasks) next.add(b.name)
        else {
          barren.add(b.name)
          issues.push(`blocks/${b.name}.md — its draft found nothing to build`)
        }
        return
      }
      if (!review.openTasks) return
      const fixes = review.findings.filter(f => f.outcome === 'fixed')
      const fresh = fixes.filter(significant)
      s.ledger.push(...review.findings.map(ledgerEntry))
      s.reviews++
      s.fixed += fixes.length
      s.significant += fresh.length
      rec.reviewed++
      rec.significant += fresh.length
      s.changes = fresh.map(f => `review fix: ${f.severity} ${f.key}`)
      if (fresh.length) next.add(b.name)
      b.tasks = (compact || review).tasks
      if (!compact) return
      if (compact.changes.length) {
        s.compactions++
        rec.compacted++
      }
      // A merge never queues its block; it is listed for whichever review the block gets next.
      s.changes.push(...compact.merged.map(m => `compaction merge: ${m}`))
      addNew(flagged, compact.flagged)
    })

    if (defects.length) {
      const prd = await run('prd', '', { defects: JSON.stringify(defects), handledDefects: JSON.stringify(handled), openQuestions: JSON.stringify(questions) })
      // Every defect handed over counts as handled, so one the agent leaves out cannot keep the loop alive.
      handled.push(...defects)
      defects = []
      rec.prdFixes = prd.fixes.length
      prd.fixes.forEach(f => {
        const text = `${f.severity} ${f.change} (${f.evidence})`
        prdFixes.push(text)
        log(`pass ${pass} PRD fix: ${text}`)
        f.blocks.forEach(name => touch(name, `PRD fix: ${f.change}`, f.severity !== 'Low'))
      })
      raise(prd.questions)
    }

    // The structure is checked again whenever the pass changed, at Medium or above, something its last check saw.
    if (pass === 1 || next.size || issues.length) {
      const countOpen = pass === 1 && !only.length
      const structure = await run('structure', '', {
        countOpen,
        changes: JSON.stringify(Object.fromEntries([...next].map(name => [name, at(name).changes]))),
        issues: JSON.stringify(issues),
        ledger: JSON.stringify(structureLedger),
        handledDefects: JSON.stringify(handled),
        openQuestions: JSON.stringify(questions),
      })
      const fixes = structure.findings.filter(f => f.outcome === 'fixed')
      if (!countOpen && names(structure.blocks) !== names(blocks)) {
        return result(`blocked: structure in pass ${pass} changed the block list, which only the first pass of a whole-plan run may: ${names(blocks)} → ${names(structure.blocks)}`)
      }
      blocks = structure.blocks
      issues = []
      structureLedger.push(...structure.findings.map(ledgerEntry))
      rec.structural = fixes.length
      fixes.forEach(f => {
        const text = `${f.severity} ${f.key}`
        structural.push(text)
        log(`pass ${pass} structural change: ${text}`)
        f.blocks.forEach(name => touch(name, `structural change: ${f.key}`, significant(f)))
      })
      addNew(defects, structure.prdDefects)
      raise(structure.questions)
    }

    rec.questions = questions.length - asked
    passes.push(rec)
    queue = next
    const again = blocks.filter(owed).map(b => b.name)
    log(`pass ${pass}: drafted ${rec.drafted}, reviewed ${rec.reviewed} (${rec.significant} fresh Medium+ fixed), compacted ${rec.compacted}, ${rec.prdFixes} PRD fixes, ${rec.structural} structural changes; next pass: ${again.join(', ') || (defects.length ? 'the PRD step only' : 'none')}`)
    if (!again.length && !defects.length) {
      stopReason = 'converged'
      break
    }
  }
} catch (e) {
  return result(`blocked: ${e.message}`)
}

return result(stopReason)
