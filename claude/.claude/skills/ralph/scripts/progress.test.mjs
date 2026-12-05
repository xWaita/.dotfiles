// Runs progress.js against canned agent results: `node scripts/progress.test.mjs`.
import assert from 'node:assert/strict'
import fs from 'node:fs'

const REFS = new URL('../references/progress/', import.meta.url)
const src = fs.readFileSync(new URL('./progress.js', import.meta.url), 'utf8').replace('export const meta', 'const meta')
const AsyncFunction = (async () => {}).constructor
const sleep = ms => new Promise(r => setTimeout(r, ms))

const F = (key, severity = 'Medium', fresh = true, outcome = 'fixed') => ({ key, severity, fresh, outcome, reason: '' })
const SHA = { blocked: false, note: '' }
const DEFAULTS = {
  draft: () => ({ tasks: 3, prdDefects: [], structureIssues: [], questions: [], ...SHA }),
  review: () => ({ openTasks: 3, findings: [], underFloor: false, tasks: 3, prdDefects: [], structureIssues: [], questions: [], ...SHA }),
  compact: () => ({ changes: ['tightened T1'], merged: [], flagged: [], tasks: 3, ...SHA }),
  prd: () => ({ fixes: [], declined: [], questions: [], ...SHA }),
  structure: world => ({ blocks: world.map(b => ({ ...b })), findings: [], prdDefects: [], questions: [], ...SHA }),
}

// `canned` maps a label to an override object, null (the agent died), or a function of the call.
// `delays` maps a label to milliseconds, to control which agent finishes first.
async function runFlow(args, canned = {}, delays = {}) {
  const calls = []
  const events = []
  const logs = []
  let world = args.blocks.map(b => ({ ...b }))
  const agent = async (prompt, opts) => {
    const [step, ...rest] = opts.label.split(':')
    const subject = rest.length > 1 ? rest[0] : ''
    const params = Object.fromEntries(prompt.split('Parameters:\n')[1].split('\n').map(l => {
      const m = l.match(/^- (\w+): (.*)$/s)
      return [m[1], m[2]]
    }))
    const call = { label: opts.label, step, subject, phase: opts.phase, schema: opts.schema, prompt, params }
    calls.push(call)
    events.push(`start ${opts.label}`)
    await sleep(delays[opts.label] ?? 1)
    events.push(`end ${opts.label}`)
    let over = canned[opts.label]
    if (typeof over === 'function') over = over(call, world)
    if (over === null) return null
    const out = { ...DEFAULTS[step](world), ...over }
    for (const key of opts.schema.required) assert.ok(key in out, `${opts.label}: canned result lacks ${key}`)
    for (const key of Object.keys(out)) assert.ok(opts.schema.required.includes(key), `${opts.label}: canned result has unknown ${key}`)
    if (step === 'draft' && !out.blocked) world = world.map(b => (b.name === subject ? { ...b, tasks: out.tasks } : b))
    if (step === 'structure') world = out.blocks.map(b => ({ ...b }))
    return out
  }
  const pipeline = (items, ...stages) => Promise.all(items.map(async (item, i) => {
    let value = item
    try {
      for (const stage of stages) value = await stage(value, item, i)
      return value
    } catch {
      return null
    }
  }))
  const parallel = thunks => Promise.all(thunks.map(t => t().catch(() => null)))
  const fn = new AsyncFunction('agent', 'pipeline', 'parallel', 'log', 'phase', 'args', 'budget', 'workflow', src)
  const result = await fn(agent, pipeline, parallel, m => logs.push(m), () => {}, args, { total: null }, null)
  return { result, calls, events, logs, labels: calls.map(c => c.label) }
}

const B = (name, tasks = 3, status = 'todo') => ({ name, status, tasks })
const base = (blocks, extra = {}) => ({ prdPath: '/p/PRD.md', progressPath: '/p/PROGRESS.md', blocksDir: '/p/blocks', blocks, ...extra })
const has = (labels, re) => labels.filter(l => re.test(l))
const tests = []
const test = (name, fn) => tests.push([name, fn])

test('fresh plan: a draft is never reviewed or compacted in its own pass, then reviews run until no fresh Medium+ fix', async () => {
  const { result, labels, calls } = await runFlow(base([B('a', 0), B('b', 0)]), {
    'review:a:p2': { findings: [F('T1 guess')] },
    'review:b:p2': { findings: [F('T2 wording', 'Low')] },
    'compact:a:p2': { merged: ['T4 now holds T4 and T5'] },
  })
  assert.equal(result.stopReason, 'converged')
  assert.deepEqual(has(labels, /:p1$/), ['draft:a:p1', 'draft:b:p1', 'structure:p1'])
  assert.deepEqual(has(labels, /:p2$/).sort(), ['compact:a:p2', 'compact:b:p2', 'review:a:p2', 'review:b:p2', 'structure:p2'])
  assert.deepEqual(has(labels, /:p3$/), ['review:a:p3'], 'only the block with a fresh Medium+ fix is reviewed again, and a clean review ends the loop')
  const again = calls.find(c => c.label === 'review:a:p3')
  assert.deepEqual(JSON.parse(again.params.changes), ['review fix: Medium T1 guess', 'compaction merge: T4 now holds T4 and T5'])
  assert.deepEqual(JSON.parse(again.params.ledger), [{ key: 'T1 guess', severity: 'Medium', outcome: 'fixed' }])
  assert.equal(result.passes.length, 3)
  assert.deepEqual(result.blocks.a, { tasks: 3, drafts: 1, reviews: 2, fixed: 1, significant: 1, compactions: 1 })
})

test('converged plan: one pass of reviews plus structure', async () => {
  const { result, labels } = await runFlow(base([B('a'), B('b')]))
  assert.equal(result.stopReason, 'converged')
  assert.deepEqual(labels.sort(), ['review:a:p1', 'review:b:p1', 'structure:p1'])
})

test('compaction runs on a fix or underFloor only, and one block compacts while another is still in review', async () => {
  const { events, labels } = await runFlow(base([B('a'), B('b'), B('c')]), {
    'review:a:p1': { findings: [F('T1 nit', 'Low')] },
    'review:b:p1': { underFloor: true },
  }, { 'review:c:p1': 40 })
  assert.deepEqual(has(labels, /^compact/).sort(), ['compact:a:p1', 'compact:b:p1'])
  assert.ok(events.indexOf('end compact:a:p1') < events.indexOf('end review:c:p1'), 'no barrier between review and compact')
  assert.ok(events.indexOf('end review:c:p1') < events.indexOf('start structure:p1'), 'structure waits for every block')
})

test('a declined or question finding edits nothing, so no compaction', async () => {
  const { labels } = await runFlow(base([B('a')]), {
    'review:a:p1': { findings: [F('T1 x', 'High', true, 'declined'), F('T2 y', 'High', true, 'question')] },
  })
  assert.deepEqual(labels, ['review:a:p1', 'structure:p1'])
})

test('PRD runs alone after every compaction; a Medium fix queues its blocks, a Low one does not', async () => {
  const { result, labels, events, calls } = await runFlow(base([B('a'), B('b'), B('c'), B('z', 2, 'done')]), {
    'review:a:p1': { findings: [F('T1 nit', 'Low')], prdDefects: ['§X — hole: unit of ttl'] },
    'prd:p1': {
      fixes: [
        { change: '§X — ttl had no unit → ttl is seconds', evidence: 'src/a.py:3', severity: 'Medium', blocks: ['b', 'z', 'ghost'] },
        { change: '§Y — typo', evidence: '§Z', severity: 'Low', blocks: ['c'] },
      ],
    },
  }, { 'compact:a:p1': 30 })
  assert.ok(events.indexOf('end compact:a:p1') < events.indexOf('start prd:p1'))
  assert.ok(events.indexOf('end prd:p1') < events.indexOf('start structure:p1'))
  assert.deepEqual(JSON.parse(calls.find(c => c.label === 'prd:p1').params.defects), ['§X — hole: unit of ttl'])
  assert.deepEqual(has(labels, /:p2$/), ['review:b:p2'], 'frozen and unknown blocks are never queued; the pass after it changes nothing')
  assert.deepEqual(JSON.parse(calls.find(c => c.label === 'review:b:p2').params.changes), ['PRD fix: §X — ttl had no unit → ttl is seconds'])
  assert.deepEqual(JSON.parse(calls.find(c => c.label === 'review:b:p2').params.handledDefects), ['§X — hole: unit of ttl'])
  assert.equal(result.prdFixes.length, 2)
  assert.equal(result.stopReason, 'converged')
})

test('no PRD step without a defect; a defect from structure alone gets a PRD-only pass', async () => {
  const { result, labels } = await runFlow(base([B('a')]), { 'structure:p1': { prdDefects: ['§X — contradiction'] } })
  assert.deepEqual(labels, ['review:a:p1', 'structure:p1', 'prd:p2'])
  assert.equal(result.stopReason, 'converged')
})

test('a defect the PRD step ignores is still handled once', async () => {
  const { result, labels } = await runFlow(base([B('a')]), { 'review:a:p1': { prdDefects: ['§X — hole'] } })
  assert.deepEqual(labels, ['review:a:p1', 'prd:p1', 'structure:p1'])
  assert.equal(result.stopReason, 'converged')
})

test('structure may change the block list in pass 1; new blocks are drafted or reviewed without special handling', async () => {
  const split = [B('a', 2), B('a2', 2), B('new', 0)]
  const { result, labels, calls } = await runFlow(base([B('a', 4)]), {
    'structure:p1': { blocks: split, findings: [{ ...F('a: split along the independent halves', 'High'), blocks: ['a', 'a2'] }] },
  })
  assert.equal(calls.find(c => c.label === 'structure:p1').params.countOpen, 'true')
  assert.deepEqual(has(labels, /:p2$/).sort(), ['draft:new:p2', 'review:a2:p2', 'review:a:p2', 'structure:p2'])
  assert.equal(calls.find(c => c.label === 'structure:p2').params.countOpen, 'false')
  assert.deepEqual(has(labels, /:p3$/), ['review:new:p3'])
  assert.equal(result.stopReason, 'converged')
  assert.deepEqual(Object.keys(result.blocks).sort(), ['a', 'a2', 'new'])
  assert.deepEqual(result.structural, ['High a: split along the independent halves'])
})

test('a block-list change after pass 1 blocks the run', async () => {
  const { result } = await runFlow(base([B('a'), B('b')]), {
    'review:a:p1': { findings: [F('T1 guess')] },
    'review:a:p2': { findings: [F('T2 proof')] },
    'structure:p2': { blocks: [B('a')] },
  })
  assert.match(result.stopReason, /^blocked: structure in pass 2 changed the block list/)
})

test('named blocks: only they are reviewed in pass 1, the block list is frozen, empty blocks are still drafted', async () => {
  const { labels, calls, result } = await runFlow(base([B('a'), B('b'), B('e', 0)], { only: ['b'] }))
  assert.deepEqual(has(labels, /:p1$/).sort(), ['draft:e:p1', 'review:b:p1', 'structure:p1'])
  assert.equal(calls.find(c => c.label === 'structure:p1').params.countOpen, 'false')
  assert.deepEqual(has(labels, /:p2$/), ['review:e:p2'])
  assert.equal(result.stopReason, 'converged')
})

test('structure runs in pass 1 and in every pass that queued a block, and not otherwise', async () => {
  const { labels } = await runFlow(base([B('a')]), {
    'review:a:p1': { findings: [F('T1 guess')] },
    'review:a:p2': { findings: [F('T2 proof', 'High')] },
    'review:a:p3': { findings: [F('T3 nit', 'Low')] },
  })
  assert.deepEqual(has(labels, /^structure/), ['structure:p1', 'structure:p2'])
})

test('a structure fix queues the blocks it touched at Medium+, with the change listed for their review', async () => {
  const { labels, calls } = await runFlow(base([B('a'), B('b')]), {
    'structure:p1': { findings: [
      { ...F('b T2: conform to a`s CartItem', 'Medium'), blocks: ['b'] },
      { ...F('a: worktree row', 'Low'), blocks: ['a'] },
    ] },
  })
  assert.deepEqual(has(labels, /:p2$/), ['review:b:p2'])
  assert.deepEqual(JSON.parse(calls.find(c => c.label === 'review:b:p2').params.changes), ['structural change: b T2: conform to a`s CartItem'])
})

test('non-fresh Medium findings never queue a block', async () => {
  const { result, labels } = await runFlow(base([B('a')]), { 'review:a:p1': { findings: [F('T1 guess', 'High', false)] } })
  assert.deepEqual(has(labels, /^review/), ['review:a:p1'])
  assert.equal(result.stopReason, 'converged')
})

test('a reviewer that always finds something fresh ends at the pass limit', async () => {
  const always = call => ({ findings: [F(`${call.label} guess`)] })
  const canned = Object.fromEntries([1, 2, 3, 4].map(n => [`review:a:p${n}`, always]))
  const { result, labels } = await runFlow(base([B('a')], { maxPasses: 4 }), canned)
  assert.equal(result.stopReason, 'cap')
  assert.equal(has(labels, /^review/).length, 4)
  assert.equal(result.passes.length, 4)
})

test('the agent-limit guard ends at cap before the Workflow tool would fail', async () => {
  const blocks = Array.from({ length: 100 }, (_, i) => B(`b${i}`))
  const always = call => ({ findings: [F(`${call.label} guess`)] })
  const canned = new Proxy({}, { get: (_, label) => (String(label).startsWith('review') ? always : undefined) })
  const { result, calls, logs } = await runFlow(base(blocks), canned)
  assert.equal(result.stopReason, 'cap')
  assert.ok(calls.length <= 1000, `${calls.length} agents`)
  assert.ok(logs.some(l => /stopping before pass/.test(l)))
})

test('a dead agent and a blocked report each end blocked, naming the step, with no commit message', async () => {
  const dead = await runFlow(base([B('a'), B('b')]), { 'review:a:p1': null })
  assert.match(dead.result.stopReason, /^blocked: review:a:p1 failed/)
  assert.ok(!dead.labels.includes('structure:p1'))
  const refused = await runFlow(base([B('a', 0)]), { 'draft:a:p1': { blocked: true, note: 'PRD is empty' } })
  assert.equal(refused.result.stopReason, 'blocked: draft:a:p1: PRD is empty')
  const deadLone = await runFlow(base([B('a')]), { 'structure:p1': null })
  assert.match(deadLone.result.stopReason, /^blocked: structure:p1 failed/)
  for (const r of [dead, refused, deadLone]) assert.equal(r.result.commitMessage, '')
})

test('frozen blocks are never targeted; a block with every task ticked is not queued', async () => {
  const { labels } = await runFlow(base([B('a'), B('r', 3, 'running'), B('d', 3, 'done'), B('m', 0, 'merged')]), {
    'review:a:p1': { openTasks: 0, findings: [F('T1 guess')] },
  })
  assert.deepEqual(labels, ['review:a:p1', 'structure:p1'])
})

test('a draft that writes no tasks is reported to structure and not redrafted', async () => {
  const { result, labels, calls } = await runFlow(base([B('a', 0)]), { 'draft:a:p1': { tasks: 0 } })
  assert.deepEqual(labels, ['draft:a:p1', 'structure:p1'])
  assert.deepEqual(JSON.parse(calls[1].params.issues), ['blocks/a.md — its draft found nothing to build'])
  assert.equal(result.stopReason, 'converged')
})

test('questions are logged in the pass that raised them, deduplicated, and passed on as openQuestions', async () => {
  const { result, logs, calls } = await runFlow(base([B('a'), B('b')]), {
    'review:a:p1': { questions: ['q1'], findings: [F('T1 guess')] },
    'review:b:p1': { questions: ['q1', 'q2'] },
    'structure:p1': { questions: ['q3'] },
  })
  assert.deepEqual(result.questions, ['q1', 'q2', 'q3'])
  assert.deepEqual(logs.filter(l => /question/.test(l)), ['pass 1 question: q1', 'pass 1 question: q2', 'pass 1 question: q3'])
  assert.deepEqual(JSON.parse(calls.find(c => c.label === 'structure:p1').params.openQuestions), ['q1', 'q2'])
  assert.deepEqual(JSON.parse(calls.find(c => c.label === 'review:a:p2').params.openQuestions), ['q1', 'q2', 'q3'])
  assert.equal(result.passes[0].questions, 3)
})

test('prompts within a pass do not depend on which agent finishes first', async () => {
  const canned = {
    'review:a:p1': { questions: ['qa'], findings: [F('T1 guess')], prdDefects: ['§A — hole'] },
    'review:b:p1': { questions: ['qb'], findings: [F('T9 guess')], prdDefects: ['§B — hole'] },
  }
  const prompts = async delays => {
    const { calls } = await runFlow(base([B('a'), B('b')]), canned, delays)
    return Object.fromEntries(calls.map(c => [c.label, c.prompt]))
  }
  assert.deepEqual(await prompts({ 'review:a:p1': 30 }), await prompts({ 'review:b:p1': 30 }))
})

test('the result holds counts, and full text only in the four lists the user acts on', async () => {
  const { result } = await runFlow(base([B('a')]), {
    'review:a:p1': { findings: [F('T1 a very long finding key')], questions: ['q'] },
    'compact:a:p1': { flagged: ['blocks/a.md:9 — kept'] },
  })
  assert.deepEqual(Object.keys(result), ['stopReason', 'commitMessage', 'passes', 'blocks', 'questions', 'prdFixes', 'structural', 'flagged'])
  for (const p of result.passes) for (const v of Object.values(p)) assert.equal(typeof v, 'number')
  for (const b of Object.values(result.blocks)) for (const v of Object.values(b)) assert.equal(typeof v, 'number')
  assert.ok(!JSON.stringify({ passes: result.passes, blocks: result.blocks }).includes('finding key'))
  assert.deepEqual(result.flagged, ['blocks/a.md:9 — kept'])
})

test('the commit message holds the stop reason, the totals and one line per unfrozen block', async () => {
  const { result } = await runFlow(base([B('a'), B('b', 0), B('d', 4, 'done')], { prdPath: '/plans/cart-checkout/PRD.md' }), {
    'review:a:p1': { findings: [F('T1'), F('T2', 'Low')], tasks: 4, prdDefects: ['§A — hole: x'], questions: ['q1'] },
    'compact:a:p1': { tasks: 3, merged: ['T2+T3'], flagged: ['blocks/a.md:9 — kept'] },
    'draft:b:p1': { tasks: 5 },
    'prd:p1': { fixes: [{ change: '§A — x → y', evidence: '§B', severity: 'Low', blocks: ['a'] }] },
    'review:b:p2': { openTasks: 5, findings: [F('T1')], tasks: 6 },
    'compact:b:p2': { tasks: 6 },
    'structure:p2': { blocks: [B('a'), B('b', 6), B('d', 4, 'done')], findings: [{ ...F('edge a → b'), blocks: [] }] },
    'review:b:p3': { openTasks: 6, tasks: 6 },
  })
  assert.equal(result.commitMessage, [
    'progress: refine cart-checkout (converged, 3 passes)',
    '',
    '- Blocks: 2, 9 tasks; 1 drafted',
    '- Reviews: 4; 3 fixes, 2 fresh at Medium or above',
    '- Compactions: 2',
    '- PRD fixes: 1',
    '- Structural changes: 1',
    '- Questions: 1; flagged passages: 1',
    '',
    '- a: 3 tasks, 2 reviews, 2 fixes',
    '- b: 6 tasks, 2 reviews, 1 fix',
  ].join('\n'))
})

test('a run that stops at the pass limit names cap in its commit message', async () => {
  let n = 0
  const { result } = await runFlow(base([B('a')], { maxPasses: 2 }), {
    'review:a:p1': () => ({ findings: [F(`T${++n}`)] }),
    'review:a:p2': () => ({ findings: [F(`T${++n}`)] }),
  })
  assert.equal(result.stopReason, 'cap')
  assert.equal(result.commitMessage.split('\n')[0], 'progress: refine p (cap, 2 passes)')
})

test('every agent gets the shared reading list, its own step file, and the plan paths', async () => {
  const { calls } = await runFlow(base([B('a', 0)]))
  for (const c of calls) {
    assert.match(c.prompt, /instructions:\n- .*progress\/step\.md\n- .*progress\/(draft|review|compact|prd|structure)\.md\n\n/)
    assert.ok(c.prompt.includes(`progress/${c.step}.md`))
    assert.equal(c.params.prdPath, '/p/PRD.md')
    assert.ok(!('versioned' in c.params))
    assert.ok(!c.schema.required.some(k => /sha/i.test(k)), `${c.label} is asked for a commit`)
  }
  assert.equal(calls[0].params.blockPath, '/p/blocks/a.md')
  for (const step of ['step', 'draft', 'review', 'compact', 'prd', 'structure']) assert.ok(fs.existsSync(new URL(`${step}.md`, REFS)))
  const structure = calls.find(c => c.step === 'structure')
  assert.deepEqual(Object.keys(structure.schema.properties.blocks.items.properties), ['name', 'status', 'tasks'])
})

let failures = 0
for (const [name, fn] of tests) {
  try {
    await fn()
    console.log(`ok   ${name}`)
  } catch (e) {
    failures++
    console.log(`FAIL ${name}\n     ${String(e.message).split('\n').join('\n     ')}`)
  }
}
console.log(`${tests.length - failures}/${tests.length} passed`)
process.exit(failures ? 1 : 0)
