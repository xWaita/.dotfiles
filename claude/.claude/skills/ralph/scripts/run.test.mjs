// Runs run.js against canned agent and child-workflow results: `node scripts/run.test.mjs`.
import assert from 'node:assert/strict'
import fs from 'node:fs'

const REFS = new URL('../references/run/', import.meta.url)
const src = fs.readFileSync(new URL('./run.js', import.meta.url), 'utf8').replace('export const meta', 'const meta')
const AsyncFunction = (async () => {}).constructor

const OK = { blocked: false, note: '' }
const SHA = 'a'.repeat(40)
const task = (n, checklistDone) => ({ taskId: `T${n}`, title: `task ${n}`, testCommand: '', noneLeft: false, headBefore: `api=${n}`, headAfter: `api=${n + 1}`, checklistDone, ...OK })
const NONE_LEFT = { taskId: '', title: '', testCommand: '', noneLeft: true, headBefore: '', headAfter: '', checklistDone: true, ...OK }
const entry = (repo, extra = {}) => ({ repo, base: SHA, languages: ['python'], dirty: false, ...extra })
const prep = (...worktrees) => ({ worktrees, ...OK })
const REVIEWED = { stopReason: 'converged', rounds: [{ n: 1 }], intentQuestions: ['q'], flagged: [] }
const ONE_TASK = { 'cart:implement:t1': task(1, true) }

// `agents` maps a label to its result, or to null for an agent that died.
// `children` maps a child workflow's labelPrefix to its result, or to an Error it throws; the default is REVIEWED.
async function runBlock(extra, agents, children = {}) {
  const calls = []
  const childCalls = []
  const agent = async (prompt, opts) => {
    calls.push({ label: opts.label, prompt })
    assert.ok(opts.label in agents, `unexpected agent ${opts.label}`)
    const out = agents[opts.label]
    for (const key of out ? opts.schema.required : []) assert.ok(key in out, `${opts.label}: canned result lacks ${key}`)
    return out
  }
  const parallel = thunks => Promise.all(thunks.map(t => t().catch(() => null)))
  const workflow = async (ref, args) => {
    childCalls.push({ ref, args })
    const out = children[args.labelPrefix] ?? REVIEWED
    if (out instanceof Error) throw out
    return out
  }
  const args = {
    specPath: '/p/SPEC.md', progressPath: '/p/PROGRESS.md', blockPath: '/p/blocks/cart.md',
    worktrees: [{ repo: 'api', path: '/w/api/checkout-cart' }, { repo: 'web', path: '/w/web/checkout-cart' }],
    blockReview: true, reviewFlowPath: '/skills/review-flow/scripts/review-flow.js', context: 'block cart of a plan', ...extra,
  }
  const fn = new AsyncFunction('agent', 'parallel', 'log', 'args', 'workflow', src)
  const result = await fn(agent, parallel, () => {}, args, workflow)
  return { result, calls, childCalls, labels: calls.map(c => c.label) }
}

const tests = []
const test = (name, fn) => tests.push([name, fn])

test('a completed block reviews only the worktrees holding commits, each as a child workflow over its pinned range', async () => {
  const { result, labels, calls, childCalls } = await runBlock({}, { ...ONE_TASK, 'cart:review-prep': prep(entry('api')) })
  assert.deepEqual(labels, ['cart:implement:t1', 'cart:review-prep'])
  assert.deepEqual(childCalls, [{
    ref: { scriptPath: '/skills/review-flow/scripts/review-flow.js' },
    args: { target: `${SHA}..HEAD`, repoDir: '/w/api/checkout-cart', languages: ['python'], context: 'block cart of a plan', labelPrefix: 'cart:api:' },
  }])
  assert.equal(result.stopReason, 'complete')
  assert.deepEqual(result.reviews, [{ repo: 'api', dirty: false, ...REVIEWED }])
  assert.equal(result.tasks.length, 1)
  const file = calls[1].prompt.match(/references\/run\/(\S+\.md)/)[1]
  assert.ok(fs.existsSync(new URL(file, REFS)), `${file} is missing`)
  assert.ok(!calls[0].prompt.includes('reviewFlowPath'), 'the review args are not task parameters')
})

test('a restarted block with no task left is still reviewed, and a dirty tree is passed on as found', async () => {
  const { result, labels, childCalls } = await runBlock({}, { 'cart:implement:t1': NONE_LEFT, 'cart:review-prep': prep(entry('web', { dirty: true })) })
  assert.deepEqual(labels, ['cart:implement:t1', 'cart:review-prep'])
  assert.equal(childCalls[0].args.repoDir, '/w/web/checkout-cart')
  assert.deepEqual(result, { stopReason: 'complete', block: 'cart', tasks: [], reviews: [{ repo: 'web', dirty: true, ...REVIEWED }] })
})

test('a blocked review blocks the block and the other review`s result is kept', async () => {
  const { result } = await runBlock({}, { ...ONE_TASK, 'cart:review-prep': prep(entry('api'), entry('web')) },
    { 'cart:web:': { ...REVIEWED, stopReason: 'blocked: tidy in round 1: no formatter' } })
  assert.equal(result.stopReason, 'blocked: block review of web: tidy in round 1: no formatter')
  assert.deepEqual(result.reviews.map(r => [r.repo, r.stopReason]), [['api', 'converged'], ['web', 'blocked: tidy in round 1: no formatter']])
})

test('a review that throws fails the run with the repo and the cause', async () => {
  const run = runBlock({}, { ...ONE_TASK, 'cart:review-prep': prep(entry('api'), entry('web')) },
    { 'cart:web:': new Error('review:r1 failed; the tree may hold its uncommitted work') })
  await assert.rejects(run, /^Error: cart: block review failed in web: review:r1 failed/)
})

test('no review without blockReview, or when the checklist ended at the cap or blocked', async () => {
  const off = await runBlock({ blockReview: false }, ONE_TASK)
  const cap = await runBlock({ maxTasks: 1 }, { 'cart:implement:t1': task(1, false) })
  const blocked = await runBlock({}, { 'cart:implement:t1': { ...task(1, false), blocked: true, note: 'spec hole' } })
  assert.deepEqual([off, cap, blocked].map(r => r.result.stopReason), ['complete', 'cap', 'blocked: implement on task 1: spec hole'])
  for (const r of [off, cap, blocked]) {
    assert.deepEqual(r.labels, ['cart:implement:t1'])
    assert.deepEqual(r.childCalls, [])
    assert.deepEqual(r.result.reviews, [])
  }
})

test('a prep report that names no full sha, an unknown repo or a repo twice blocks before any review starts', async () => {
  for (const worktrees of [[entry('api', { base: 'abc1234' })], [entry('docs')], [entry('api'), entry('api')]]) {
    const { result, childCalls } = await runBlock({}, { ...ONE_TASK, 'cart:review-prep': prep(...worktrees) })
    assert.match(result.stopReason, /^blocked: review prep reported /)
    assert.deepEqual(childCalls, [])
  }
  const refused = await runBlock({}, { ...ONE_TASK, 'cart:review-prep': { worktrees: [], blocked: true, note: 'no Repos row for api' } })
  assert.equal(refused.result.stopReason, 'blocked: review prep: no Repos row for api')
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
