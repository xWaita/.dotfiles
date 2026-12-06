// Runs progress.js against canned agent results: `node scripts/progress.test.mjs`.
import assert from 'node:assert/strict'
import fs from 'node:fs'

const REFS = new URL('../references/progress/', import.meta.url)
const src = fs.readFileSync(new URL('./progress.js', import.meta.url), 'utf8').replace('export const meta', 'const meta')
const AsyncFunction = (async () => {}).constructor
const sleep = ms => new Promise(r => setTimeout(r, ms))

const F = (key, severity = 'Medium', fresh = true, outcome = 'fixed') => ({ key, impact: 'moderate', exposure: 'medium', severity, consequence: '', fresh, outcome, reason: '' })
const OK = { blocked: false, note: '' }
const count = (world, name) => world.find(b => b.name === name)?.tasks ?? 0
const DEFAULTS = {
  'progress-cut': world => ({ blocks: world.map(b => ({ ...b, estimate: b.tasks })), criticalPath: 'a, 3 tasks', findings: [], specDefects: [], questions: [], ...OK }),
  'progress-review': world => ({ blocks: world.map(b => ({ ...b })), findings: [], cutIssues: [], specDefects: [], questions: [], ...OK }),
  'block-draft': () => ({ tasks: 3, specDefects: [], progressIssues: [], questions: [], ...OK }),
  'block-review': (world, name) => ({ openTasks: count(world, name), findings: [], tasks: count(world, name), specDefects: [], progressIssues: [], questions: [], ...OK }),
  'spec-apply': () => ({ fixes: [], declined: [], questions: [], ...OK }),
  'progress-compact': () => ({ changes: ['tightened T1'], flagged: [], commit: 'abc1234', ...OK }),
}
const SOLO = ['progress-cut', 'progress-review', 'spec-apply', 'progress-compact']

// `canned` maps a label to an override object, null (the agent died), or a function of the call.
// `delays` maps a label to milliseconds, to control which agent finishes first.
// `world` is the plan as the agents would find it on disk: the default results report its task counts.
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
    const out = { ...DEFAULTS[step](world, subject), ...over }
    for (const key of opts.schema.required) assert.ok(key in out, `${opts.label}: canned result lacks ${key}`)
    for (const key of Object.keys(out)) assert.ok(opts.schema.required.includes(key), `${opts.label}: canned result has unknown ${key}`)
    if (out.blocked) return out
    if (subject && 'tasks' in out) world = world.map(b => (b.name === subject ? { ...b, tasks: out.tasks } : b))
    if ('blocks' in out) world = out.blocks.map(({ estimate, ...b }) => b)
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
const E = (name, estimate, tasks = 0) => ({ ...B(name, tasks), estimate })
const base = (blocks, extra = {}) => ({ specPath: '/p/SPEC.md', progressPath: '/p/PROGRESS.md', blocksDir: '/p/blocks', blocks, ...extra })
const has = (labels, re) => labels.filter(l => re.test(l))
const param = (calls, label, name) => JSON.parse(calls.find(c => c.label === label).params[name])
const message = (calls, label) => param(calls, label, 'message').split('\n')
const tests = []
const test = (name, fn) => tests.push([name, fn])

test('each pass runs the cut, progress-review, the blocks, spec-apply, then progress-compact, and a solo step never overlaps another agent', async () => {
  const { events, labels } = await runFlow(base([B('a'), B('b')]), {
    'block-review:a:p1': { findings: [F('T1 nit', 'Low')], specDefects: ['§X — hole'] },
  }, { 'block-review:b:p1': 30 })
  assert.deepEqual(labels.slice(0, 2), ['progress-cut:p1', 'progress-review:p1'])
  assert.deepEqual(labels.slice(-2), ['spec-apply:p1', 'progress-compact:p1'])
  for (const l of labels.filter(l => SOLO.includes(l.split(':')[0]))) {
    assert.equal(events.indexOf(`end ${l}`), events.indexOf(`start ${l}`) + 1, `${l} overlapped another agent`)
  }
  assert.ok(events.indexOf('end block-review:b:p1') < events.indexOf('start spec-apply:p1'), 'spec-apply waits for every block')
})

test('empty blocks: a draft is never reviewed in its own pass, then reviews run until no fresh Medium+ fix', async () => {
  const { result, labels, calls } = await runFlow(base([B('a', 0), B('b', 0)]), {
    'block-review:a:p2': { findings: [F('T1 guess')] },
    'block-review:b:p2': { findings: [F('T2 wording', 'Low')] },
  })
  assert.equal(result.stopReason, 'converged')
  assert.deepEqual(has(labels, /:p1$/), ['progress-cut:p1', 'progress-review:p1', 'block-draft:a:p1', 'block-draft:b:p1', 'progress-compact:p1'])
  assert.deepEqual(has(labels, /:p2$/).sort(), ['block-review:a:p2', 'block-review:b:p2', 'progress-compact:p2', 'progress-cut:p2', 'progress-review:p2'])
  assert.deepEqual(has(labels, /:p3$/), ['progress-review:p3', 'block-review:a:p3'], 'only the block with a fresh Medium+ fix is reviewed again, and a clean review ends the loop')
  assert.deepEqual(param(calls, 'block-review:a:p3', 'changes'), ['review fix: Medium T1 guess'])
  assert.deepEqual(param(calls, 'block-review:a:p3', 'ledger'), [{ key: 'T1 guess', severity: 'Medium', outcome: 'fixed' }])
  assert.equal(result.passes.length, 3)
  assert.deepEqual(result.blocks.a, { tasks: 3, drafts: 1, reviews: 2, fixed: 1, significant: 1 })
})

test('no PROGRESS.md: the cut creates the blocks, they are drafted in pass 1 and reviewed in pass 2', async () => {
  const { result, labels, calls } = await runFlow(base([], { repoHint: '~/code/api', settings: 'parallel: 2' }), {
    'progress-cut:p1': { blocks: [E('api', 14), E('web', 12)], criticalPath: 'api → web, ~26 tasks' },
  })
  assert.deepEqual(has(labels, /:p1$/), ['progress-cut:p1', 'progress-review:p1', 'block-draft:api:p1', 'block-draft:web:p1', 'progress-compact:p1'])
  assert.deepEqual(has(labels, /:p2$/).sort(), ['block-review:api:p2', 'block-review:web:p2', 'progress-cut:p2', 'progress-review:p2'])
  const cut = calls[0].params
  assert.deepEqual([cut.repoHint, cut.settings, cut.weighed], ['~/code/api', 'parallel: 2', '{}'])
  assert.equal(result.stopReason, 'converged')
  assert.equal(message(calls, 'progress-compact:p1')[0], 'progress: refine p, pass 1 (cut into 2 blocks, 2 blocks drafted)')
})

test('cutOnly runs the two progress steps once, commits the cut message and returns the pending spec defects', async () => {
  const { result, labels, calls } = await runFlow(base([], { cutOnly: true, specPath: '/plans/cart-checkout/SPEC.md' }), {
    'progress-cut:p1': {
      blocks: [E('api', 14), E('web', 12), E('sync', 11)],
      criticalPath: 'api → sync, ~25 tasks',
      specDefects: ['§A — hole: x'],
      questions: ['q1'],
    },
  })
  assert.deepEqual(labels, ['progress-cut:p1', 'progress-review:p1', 'progress-compact:p1'])
  assert.equal(result.stopReason, 'cut')
  assert.deepEqual(result.specDefects, ['§A — hole: x'])
  const summary = ['- Blocks: api (~14 tasks), web (~12 tasks), sync (~11 tasks)', '- Critical path: api → sync, ~25 tasks']
  assert.deepEqual(message(calls, 'progress-compact:p1'), ['progress: cut cart-checkout into 3 blocks', '', ...summary, '- Spec defects: 1; questions: 1'])
  assert.equal(result.cutSummary, summary.join('\n'))
})

test('converged plan: one pass, and a pass that wrote nothing is neither compacted nor committed', async () => {
  const { result, labels } = await runFlow(base([B('a'), B('b')]))
  assert.equal(result.stopReason, 'converged')
  assert.deepEqual(labels.sort(), ['block-review:a:p1', 'block-review:b:p1', 'progress-cut:p1', 'progress-review:p1'])
  assert.equal(result.passes[0].commit, '')
})

test('progress-compact runs once per pass that wrote anything, with what each step wrote by file', async () => {
  const { labels, calls, result } = await runFlow(base([B('a'), B('b'), B('c'), B('d', 2, 'done')], { versioned: true }), {
    'progress-review:p1': { findings: [{ ...F('edge a → b'), blocks: ['b', 'd'] }] },
    'block-review:a:p1': { findings: [F('T1 nit', 'Low')] },
  })
  assert.deepEqual(has(labels, /^progress-compact/), ['progress-compact:p1'])
  assert.deepEqual(param(calls, 'progress-compact:p1', 'changes'), {
    'PROGRESS.md': ['progress-review fix: edge a → b'],
    'blocks/b.md': ['progress-review fix: edge a → b'],
    'blocks/a.md': ['review fix: Low T1 nit'],
  }, 'a frozen block`s file is never handed over')
  assert.equal(param(calls, 'progress-compact:p1', 'versioned'), true)
  assert.equal(result.passes[0].commit, 'abc1234')
  const specOnly = await runFlow(base([B('a')]), {
    'block-review:a:p1': { specDefects: ['§X — hole'] },
    'spec-apply:p1': { fixes: [{ change: '§X — a → b', evidence: '§Y', severity: 'Low', blocks: [] }] },
  })
  assert.equal(specOnly.labels.at(-1), 'progress-compact:p1', 'a spec fix alone still needs its commit')
  assert.equal(param(specOnly.calls, 'progress-compact:p1', 'versioned'), false)
})

test('a declined or question finding edits nothing, so no compaction', async () => {
  const { labels } = await runFlow(base([B('a')]), {
    'block-review:a:p1': { findings: [F('T1 x', 'High', true, 'declined'), F('T2 y', 'High', true, 'question')] },
  })
  assert.deepEqual(labels, ['progress-cut:p1', 'progress-review:p1', 'block-review:a:p1'])
})

test('a Medium spec fix queues its blocks for the next pass, a Low one does not', async () => {
  const { result, labels, calls } = await runFlow(base([B('a'), B('b'), B('c'), B('z', 2, 'done')]), {
    'block-review:a:p1': { findings: [F('T1 nit', 'Low')], specDefects: ['§X — hole: unit of ttl'] },
    'spec-apply:p1': {
      fixes: [
        { change: '§X — ttl had no unit → ttl is seconds', evidence: 'src/a.py:3', severity: 'Medium', blocks: ['b', 'z', 'ghost'] },
        { change: '§Y — typo', evidence: '§Z', severity: 'Low', blocks: ['c'] },
      ],
    },
  })
  assert.deepEqual(param(calls, 'spec-apply:p1', 'defects'), ['§X — hole: unit of ttl'])
  assert.deepEqual(has(labels, /:p2$/), ['progress-review:p2', 'block-review:b:p2'], 'frozen and unknown blocks are never queued; the pass after it changes nothing')
  assert.deepEqual(param(calls, 'block-review:b:p2', 'changes'), ['spec fix: §X — ttl had no unit → ttl is seconds'])
  assert.deepEqual(param(calls, 'block-review:b:p2', 'handledDefects'), ['§X — hole: unit of ttl'])
  assert.equal(result.specFixes.length, 2)
  assert.equal(result.stopReason, 'converged')
})

test('defects from the cut, progress-review and the blocks all reach the same pass`s spec-apply; none means no spec-apply', async () => {
  const { result, labels, calls } = await runFlow(base([B('a')]), {
    'progress-cut:p1': { specDefects: ['§C — hole'] },
    'progress-review:p1': { specDefects: ['§P — contradiction'] },
    'block-review:a:p1': { specDefects: ['§B — hole'] },
  })
  assert.deepEqual(labels, ['progress-cut:p1', 'progress-review:p1', 'block-review:a:p1', 'spec-apply:p1'])
  assert.deepEqual(param(calls, 'spec-apply:p1', 'defects'), ['§C — hole', '§P — contradiction', '§B — hole'])
  assert.equal(result.stopReason, 'converged', 'a defect spec-apply leaves out is still handled once')
  assert.deepEqual(result.specDefects, [])
  assert.ok(!(await runFlow(base([B('a')]))).labels.some(l => l.startsWith('spec-apply')))
})

test('a re-cut in a later pass: the grown block is split, and both halves and a new empty block get their turn in that pass', async () => {
  const split = [B('a', 4), B('a2', 4), B('b'), B('new', 0)]
  const { result, labels, calls } = await runFlow(base([B('a', 6), B('b')]), {
    'block-review:a:p1': { findings: [F('T1 guess')], tasks: 8 },
    'progress-cut:p2': { blocks: split.map(b => ({ ...b, estimate: b.tasks || 5 })), findings: [{ ...F('a: split along the independent halves', 'High'), blocks: ['a', 'a2'] }] },
  })
  assert.deepEqual(param(calls, 'progress-cut:p2', 'weighed'), { a: 6, b: 3 })
  assert.deepEqual(has(labels, /:p2$/).sort(), ['block-draft:new:p2', 'block-review:a2:p2', 'block-review:a:p2', 'progress-compact:p2', 'progress-cut:p2', 'progress-review:p2'])
  assert.deepEqual(param(calls, 'block-review:a:p2', 'changes'), ['review fix: Medium T1 guess', 'progress-cut: 8 tasks became 4', 'cut change: a: split along the independent halves'])
  assert.deepEqual(param(calls, 'block-review:a2:p2', 'changes'), ['progress-cut: the block is new', 'cut change: a: split along the independent halves'])
  assert.deepEqual(Object.keys(param(calls, 'progress-review:p2', 'changes')).sort(), ['a', 'a2', 'new'])
  assert.deepEqual(has(labels, /:p3$/), ['progress-cut:p3', 'progress-review:p3', 'block-review:new:p3'])
  assert.equal(result.stopReason, 'converged')
  assert.deepEqual(Object.keys(result.blocks).sort(), ['a', 'a2', 'b', 'new'])
  assert.deepEqual(result.cuts, ['High a: split along the independent halves'])
  assert.deepEqual(message(calls, 'progress-compact:p2').slice(2, 4), ['Cut: 1 change', '- [High] a: split along the independent halves'])
})

test('a re-cut re-opens a converged block whatever the agent rated it or named', async () => {
  const { result, labels } = await runFlow(base([B('a'), B('b')]), {
    'block-review:b:p1': { findings: [F('T4 nit', 'Low')], tasks: 5 },
    'progress-cut:p2': { blocks: [E('a', 4, 4), E('b', 4, 4)], findings: [{ ...F('T5 moved from b to a', 'Low'), blocks: [] }] },
  })
  assert.deepEqual(has(labels, /:p2$/).sort(), ['block-review:a:p2', 'block-review:b:p2', 'progress-compact:p2', 'progress-cut:p2', 'progress-review:p2'])
  assert.equal(result.stopReason, 'converged')
})

test('weight drift alone runs the cut; a Medium+ fix with unchanged counts runs progress-review and not the cut', async () => {
  const drift = await runFlow(base([B('a')]), {
    'block-review:a:p1': { findings: [F('T3 merged into T2', 'Low')], tasks: 2 },
  })
  assert.deepEqual(has(drift.labels, /:p2$/), ['progress-cut:p2'])
  assert.deepEqual(param(drift.calls, 'progress-cut:p2', 'weighed'), { a: 3 })
  assert.equal(drift.result.stopReason, 'converged')
  const steady = await runFlow(base([B('a')]), {
    'block-review:a:p1': { findings: [F('T1 guess')] },
    'block-review:a:p2': { findings: [F('T2 proof', 'High')] },
    'block-review:a:p3': { findings: [F('T3 nit', 'Low')] },
  })
  assert.deepEqual(has(steady.labels, /^progress-cut/), ['progress-cut:p1'])
  assert.deepEqual(has(steady.labels, /^progress-review/), ['progress-review:p1', 'progress-review:p2', 'progress-review:p3'])
  assert.equal(steady.result.passes.length, 3)
})

test('a draft that writes no tasks goes to the cut and is not redrafted; a removed block is never targeted again', async () => {
  const canned = { 'block-draft:e:p1': { tasks: 0 } }
  const kept = await runFlow(base([B('a'), B('e', 0)]), canned)
  assert.deepEqual(has(kept.labels, /:p2$/), ['progress-cut:p2'])
  assert.deepEqual(param(kept.calls, 'progress-cut:p2', 'issues'), ['blocks/e.md — its draft found nothing to build'])
  assert.equal(kept.result.stopReason, 'converged')
  const removed = await runFlow(base([B('a'), B('e', 0)]), {
    ...canned,
    'progress-cut:p2': { blocks: [E('a', 3, 3)], findings: [{ ...F('e: nothing to build, removed'), blocks: [] }] },
  })
  assert.deepEqual(has(removed.labels, /:p2$/), ['progress-cut:p2', 'progress-review:p2', 'progress-compact:p2'], 'progress-review checks the index after any cut change')
  assert.equal(removed.result.stopReason, 'converged')
  assert.deepEqual(Object.keys(removed.result.blocks), ['a'])
})

test('the cut may not drop or restatus a frozen block, and progress-review may not change the set of blocks', async () => {
  const dropped = await runFlow(base([B('a'), B('d', 4, 'done')]), { 'progress-cut:p1': { blocks: [E('a', 3, 3)] } })
  assert.match(dropped.result.stopReason, /^blocked: progress-cut in pass 1 dropped or changed the frozen blocks d$/)
  const reopened = await runFlow(base([B('a'), B('d', 4, 'done')]), { 'progress-cut:p1': { blocks: [E('a', 3, 3), E('d', 4, 4)] } })
  assert.match(reopened.result.stopReason, /^blocked: progress-cut in pass 1/)
  const renamed = await runFlow(base([B('a'), B('b')]), { 'progress-review:p1': { blocks: [B('a')] } })
  assert.match(renamed.result.stopReason, /^blocked: progress-review in pass 1 changed the set of blocks/)
})

test('named blocks: only they are reviewed in pass 1, the cut never runs, empty blocks are still drafted, a cut issue is a question', async () => {
  const { labels, result } = await runFlow(base([B('a'), B('b'), B('e', 0)], { only: ['b'] }), {
    'progress-review:p1': { cutIssues: ['blocks/b.md:1 — two independent halves'] },
    'block-review:b:p1': { findings: [F('T1 nit', 'Low')] },
  })
  assert.deepEqual(has(labels, /:p1$/).sort(), ['block-draft:e:p1', 'block-review:b:p1', 'progress-compact:p1', 'progress-review:p1'])
  assert.deepEqual(has(labels, /:p2$/), ['progress-review:p2', 'block-review:e:p2'])
  assert.ok(!labels.some(l => l.startsWith('progress-cut')))
  assert.deepEqual(result.questions, ['blocks/b.md:1 — two independent halves'])
  assert.equal(result.stopReason, 'converged')
})

test('an issue for the cut or for progress-review gets one closing pass', async () => {
  const forCut = await runFlow(base([B('a')]), { 'progress-review:p1': { cutIssues: ['blocks/a.md:1 — two independent halves'] } })
  assert.deepEqual(has(forCut.labels, /:p2$/), ['progress-cut:p2'])
  assert.deepEqual(param(forCut.calls, 'progress-cut:p2', 'issues'), ['blocks/a.md:1 — two independent halves'])
  assert.equal(forCut.result.passes.length, 2)
  const forReview = await runFlow(base([B('a')]), { 'block-review:a:p1': { progressIssues: ['blocks/a.md:9 — needs b, no edge'] } })
  assert.deepEqual(has(forReview.labels, /:p2$/), ['progress-review:p2'])
  assert.deepEqual(param(forReview.calls, 'progress-review:p2', 'issues'), ['blocks/a.md:9 — needs b, no edge'])
  assert.equal(forReview.result.stopReason, 'converged')
})

test('a progress-review fix queues the blocks it touched at Medium+ for the same pass, with the change listed for their review', async () => {
  const { labels, calls } = await runFlow(base([B('a'), B('b')]), {
    'block-review:a:p1': { findings: [F('T1 guess')] },
    'progress-review:p2': { findings: [
      { ...F('b T2: conform to a`s CartItem', 'Medium'), blocks: ['b'] },
      { ...F('a: worktree row', 'Low'), blocks: ['a'] },
    ] },
  })
  assert.deepEqual(has(labels, /^block-review.*:p2$/).sort(), ['block-review:a:p2', 'block-review:b:p2'])
  assert.deepEqual(param(calls, 'block-review:b:p2', 'changes'), ['progress-review fix: b T2: conform to a`s CartItem'])
  assert.deepEqual(param(calls, 'block-review:a:p2', 'changes'), ['review fix: Medium T1 guess', 'progress-review fix: a: worktree row'])
  assert.deepEqual(has(labels, /:p3$/), [])
})

test('non-fresh Medium findings never queue a block', async () => {
  const { result, labels } = await runFlow(base([B('a')]), { 'block-review:a:p1': { findings: [F('T1 guess', 'High', false)] } })
  assert.deepEqual(has(labels, /^block-review/), ['block-review:a:p1'])
  assert.equal(result.stopReason, 'converged')
})

test('a reviewer that always finds something fresh ends at the pass limit', async () => {
  const always = call => ({ findings: [F(`${call.label} guess`)] })
  const canned = Object.fromEntries([1, 2, 3, 4].map(n => [`block-review:a:p${n}`, always]))
  const { result, labels, calls } = await runFlow(base([B('a')], { maxPasses: 4 }), canned)
  assert.equal(result.stopReason, 'cap')
  assert.equal(has(labels, /^block-review/).length, 4)
  assert.equal(result.passes.length, 4)
  assert.equal(message(calls, 'progress-compact:p4').at(-1), 'Next pass: a')
})

test('the agent-limit guard ends at cap before the Workflow tool would fail', async () => {
  const blocks = Array.from({ length: 100 }, (_, i) => B(`b${i}`))
  const always = call => ({ findings: [F(`${call.label} guess`)] })
  const canned = new Proxy({}, { get: (_, label) => (String(label).startsWith('block-review') ? always : undefined) })
  const { result, calls, logs } = await runFlow(base(blocks), canned)
  assert.equal(result.stopReason, 'cap')
  assert.ok(calls.length <= 1000, `${calls.length} agents`)
  assert.ok(logs.some(l => /stopping before pass/.test(l)))
})

test('a dead agent and a blocked report each end blocked, naming the step, and the failed pass is never committed', async () => {
  const dead = await runFlow(base([B('a'), B('b')]), { 'block-review:a:p1': null, 'block-review:b:p1': { findings: [F('T1')], specDefects: ['§X — hole'] } })
  assert.match(dead.result.stopReason, /^blocked: block-review:a:p1 failed/)
  assert.ok(!dead.labels.includes('spec-apply:p1'))
  const refused = await runFlow(base([B('a', 0)]), { 'block-draft:a:p1': { blocked: true, note: 'spec is empty' } })
  assert.equal(refused.result.stopReason, 'blocked: block-draft:a:p1: spec is empty')
  const deadCut = await runFlow(base([B('a')]), { 'progress-cut:p1': null })
  assert.match(deadCut.result.stopReason, /^blocked: progress-cut:p1 failed/)
  assert.deepEqual(deadCut.labels, ['progress-cut:p1'])
  const deadReview = await runFlow(base([B('a')]), { 'progress-review:p1': null })
  assert.match(deadReview.result.stopReason, /^blocked: progress-review:p1 failed/)
  for (const r of [dead, refused, deadCut, deadReview]) assert.ok(!r.labels.some(l => l.startsWith('progress-compact')))
  const deadCompact = await runFlow(base([B('a')]), { 'block-review:a:p1': { findings: [F('T1')] }, 'progress-compact:p1': null })
  assert.match(deadCompact.result.stopReason, /^blocked: progress-compact:p1 failed/)
})

test('frozen blocks are never targeted; a block with every task ticked is not queued', async () => {
  const { labels } = await runFlow(base([B('a'), B('r', 3, 'running'), B('d', 3, 'done')]), {
    'block-review:a:p1': { openTasks: 0, findings: [F('T1 guess')] },
  })
  assert.deepEqual(labels, ['progress-cut:p1', 'progress-review:p1', 'block-review:a:p1'])
})

test('questions are logged in the pass that raised them, deduplicated, and passed on as openQuestions', async () => {
  const { result, logs, calls } = await runFlow(base([B('a'), B('b')]), {
    'progress-review:p1': { questions: ['q0'] },
    'block-review:a:p1': { questions: ['q1'], findings: [F('T1 guess')] },
    'block-review:b:p1': { questions: ['q1', 'q2'] },
  })
  assert.deepEqual(result.questions, ['q0', 'q1', 'q2'])
  assert.deepEqual(logs.filter(l => /question/.test(l)), ['pass 1 question: q0', 'pass 1 question: q1', 'pass 1 question: q2'])
  assert.deepEqual(param(calls, 'progress-review:p1', 'openQuestions'), [])
  assert.deepEqual(param(calls, 'block-review:a:p1', 'openQuestions'), ['q0'])
  assert.deepEqual(param(calls, 'block-review:a:p2', 'openQuestions'), ['q0', 'q1', 'q2'])
  assert.equal(result.passes[0].questions, 3)
})

test('prompts within a pass do not depend on which agent finishes first', async () => {
  const canned = {
    'block-review:a:p1': { questions: ['qa'], findings: [F('T1 guess')], specDefects: ['§A — hole'] },
    'block-review:b:p1': { questions: ['qb'], findings: [F('T9 guess')], specDefects: ['§B — hole'] },
  }
  const prompts = async delays => {
    const { calls } = await runFlow(base([B('a'), B('b')]), canned, delays)
    return Object.fromEntries(calls.map(c => [c.label, c.prompt]))
  }
  assert.deepEqual(await prompts({ 'block-review:a:p1': 30 }), await prompts({ 'block-review:b:p1': 30 }))
})

test('the result holds counts and each pass`s commit, and full text only in the lists the user acts on', async () => {
  const { result } = await runFlow(base([B('a')]), {
    'block-review:a:p1': { findings: [F('T1 a very long finding key')], questions: ['q'] },
    'progress-compact:p1': { flagged: ['blocks/a.md:9 — kept'] },
  })
  assert.deepEqual(Object.keys(result), ['stopReason', 'cutSummary', 'passes', 'blocks', 'questions', 'specDefects', 'specFixes', 'cuts', 'progressFixes', 'flagged'])
  for (const { commit, ...counts } of result.passes) for (const v of Object.values(counts)) assert.equal(typeof v, 'number')
  for (const b of Object.values(result.blocks)) for (const v of Object.values(b)) assert.equal(typeof v, 'number')
  assert.ok(!JSON.stringify({ passes: result.passes, blocks: result.blocks }).includes('finding key'))
  assert.deepEqual(result.passes.map(p => p.commit), ['abc1234', ''])
  assert.deepEqual(result.flagged, ['blocks/a.md:9 — kept'])
})

test('the pass message lists each step`s work, one line per fix by severity, and what the next pass owes', async () => {
  const { calls } = await runFlow(base([B('a'), B('b', 0), B('d', 4, 'done')], { specPath: '/plans/cart-checkout/SPEC.md' }), {
    'progress-review:p1': { findings: [{ ...F('edge a → b: T3 imports the client'), blocks: [] }] },
    'block-review:a:p1': { findings: [F('T2 — over-pin', 'Low'), F('T1 — proof passes with no file written', 'High'), F('T4 — scope', 'High', true, 'question')], tasks: 4, specDefects: ['§A — hole: x'], questions: ['q1'] },
    'block-draft:b:p1': { tasks: 5 },
    'spec-apply:p1': { fixes: [{ change: '§A — x → y', evidence: '§B', severity: 'Low', blocks: [] }] },
    'block-review:b:p2': { findings: [F('T1 — wording', 'Low')] },
  })
  assert.deepEqual(message(calls, 'progress-compact:p1'), [
    'progress: refine cart-checkout, pass 1 (1 block drafted, 4 fixes)',
    '',
    'Progress review: 1 fix',
    '- [Medium] edge a → b: T3 imports the client',
    '',
    'a: 4 tasks, 2 fixes',
    '- [High] T1 — proof passes with no file written',
    '- [Low] T2 — over-pin',
    '',
    'b: drafted, 5 tasks',
    '',
    'Spec: 1 fix',
    '- [Low] §A — x → y (§B)',
    '',
    'Questions: 1',
    '- q1',
    '',
    'Next pass: a, b, progress-cut',
  ])
  assert.deepEqual(message(calls, 'progress-compact:p2').slice(-4), ['b: 5 tasks, 1 fix', '- [Low] T1 — wording', '', 'Converged'])
})

test('every agent gets the shared reading list, its own step file, and the plan paths', async () => {
  const { calls } = await runFlow(base([B('a', 0)], { repoHint: '~/code/api' }), { 'block-review:a:p2': { findings: [F('T1 nit', 'Low')], specDefects: ['§X — hole'] } })
  const steps = ['progress-cut', 'progress-review', 'block-draft', 'block-review', 'spec-apply', 'progress-compact']
  assert.deepEqual([...new Set(calls.map(c => c.step))].sort(), [...steps].sort())
  for (const c of calls) {
    assert.ok(c.prompt.includes(`instructions:\n- ~/.claude/skills/ralph/references/progress/step.md\n- ~/.claude/skills/ralph/references/progress/${c.step}.md\n\n`))
    assert.equal(c.phase, c.step === 'block-draft' ? 'block-review' : c.step)
    assert.equal(c.params.specPath, '/p/SPEC.md')
    assert.equal('repoHint' in c.params, c.step === 'progress-cut')
    assert.equal(c.schema.required.includes('commit'), c.step === 'progress-compact', `${c.label}: only progress-compact commits`)
  }
  assert.equal(calls.find(c => c.step === 'block-draft').params.blockPath, '/p/blocks/a.md')
  for (const step of ['step', ...steps]) assert.ok(fs.existsSync(new URL(`${step}.md`, REFS)), `${step}.md is missing`)
  const keys = step => Object.keys(calls.find(c => c.step === step).schema.properties.blocks.items.properties)
  assert.deepEqual(keys('progress-cut'), ['name', 'status', 'tasks', 'estimate'])
  assert.deepEqual(keys('progress-review'), ['name', 'status', 'tasks'])
  for (const step of ['progress-cut', 'progress-review', 'block-review']) {
    const { required } = calls.find(c => c.step === step).schema.properties.findings.items
    for (const field of ['impact', 'exposure', 'consequence']) assert.ok(required.includes(field), `${step}: findings must carry ${field}`)
  }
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
