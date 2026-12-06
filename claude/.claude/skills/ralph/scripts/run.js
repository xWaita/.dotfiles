export const meta = {
  name: 'ralph-run',
  description: 'Run one ralph block: implement and commit one task at a time, with a code review before each commit when taskReview is set, until the block checklist is done; then, when blockReview is set, run the review flow over each worktree the block committed to',
  phases: [
    { title: 'Implement', detail: 'take the highest-priority unchecked task of the block, write it, format, test; with no task review, also tick the box and commit' },
    { title: 'Review+commit', detail: 'with a task review only: code-review each changed worktree, fix every finding, tick the box, commit' },
    { title: 'Block review', detail: 'with a block review only: find the worktrees holding commits, then run the review flow over each as a child workflow' },
  ],
}

// args: {specPath, progressPath, blockPath: string (absolute), worktrees: [{repo, path}], taskReview: boolean, maxTasks: number,
//   blockReview: boolean, reviewFlowPath: string (absolute, `~` resolved: workflow() does not expand it), context: string}
// The agents' instructions live in ../references/run/; this script only sequences them and checks what they report.
const { maxTasks = 100, taskReview = false, blockReview = false, reviewFlowPath, context = '', worktrees, ...plan } = args
if (blockReview && !reviewFlowPath) throw new Error('blockReview needs reviewFlowPath')
const REFS = '~/.claude/skills/ralph/references/run'
const block = plan.blockPath.split('/').pop().replace(/\.md$/, '')
const params = { ...plan, taskReview, worktrees: worktrees.map(w => `${w.repo}=${w.path}`).join(' ') }

const obj = properties => ({ type: 'object', properties, required: Object.keys(properties) })
const str = description => ({ type: 'string', description })
const bool = description => ({ type: 'boolean', description })
const int = description => ({ type: 'integer', description })
const list = (items, description) => ({ type: 'array', items, description })

// Every field is required, so an agent that declines the work needs `blocked` to say so instead of inventing values.
const BLOCKED = {
  blocked: bool('true when you did not do the work; the other fields are then empty or zero'),
  note: str('why you stopped when blocked; otherwise empty'),
}
const TASK = {
  taskId: str('the checkbox taken, labelled as the block file labels it; empty when noneLeft'),
  title: str('one line naming what was built; empty when noneLeft'),
  testCommand: str('the command the task names as its proof, with its repo prefix, or empty when it names none'),
  noneLeft: bool('true when no unchecked box remained to take; the other fields are then empty'),
}
// One string covers every worktree, so a commit in any of them changes it.
const COMMIT = {
  headBefore: str('short HEAD of every worktree as `repo=sha` joined by spaces, read before you changed anything'),
  headAfter: str('the same reading after committing; equal to headBefore when you did not commit'),
  checklistDone: bool('true when no unchecked box remains in the block after this task'),
}
// The agent that commits the task reports COMMIT: the implement agent with no task review, else the review agent.
const IMPLEMENT = obj({ ...TASK, ...(taskReview ? {} : COMMIT), ...BLOCKED })
const REVIEW = obj({
  ...COMMIT,
  findingCount: int('findings the reviews returned, over every changed worktree'),
  fixedCount: int('findings resolved by an edit'),
  ...BLOCKED,
})
const PREP = obj({
  worktrees: list(obj({
    repo: str('the repo, named as `worktrees` names it'),
    base: str('the full 40-character sha of the merge-base with the plan branch'),
    languages: list(str('a language skill name'), 'the language skills whose files the range adds or changes; empty when none'),
    dirty: bool('true when the worktree has uncommitted changes'),
  }), 'one entry per worktree holding commits over its plan branch; empty when none does'),
  ...BLOCKED,
})

const instruct = (file, values) =>
  `Read ${REFS}/${file} and follow it as your instructions. Invoke the code-review skill only where they say to and with the arguments they give, never while activating skills.\n\nParameters:\n` +
  Object.entries(values).map(([k, v]) => `- ${k}: ${v}`).join('\n')

// agent() yields null when it dies on an API error after retries; fail the run and leave the trees for the next run.
async function run(file, values, opts, left) {
  const result = await agent(instruct(file, values), opts)
  if (!result) throw new Error(`${opts.label} failed; ${left}`)
  return result
}
const taskLeft = n => `the worktrees hold task ${n}'s uncommitted work`

const tasks = []
let stopReason = 'cap'

for (let n = 1; n <= maxTasks; n++) {
  const impl = await run('implement.md', params, { label: `${block}:implement:t${n}`, phase: 'Implement', schema: IMPLEMENT }, taskLeft(n))
  if (impl.blocked) { stopReason = `blocked: implement on task ${n}: ${impl.note}`; break }
  if (impl.noneLeft) { stopReason = 'complete'; break }
  log(`${block} task ${n}: ${impl.taskId} — ${impl.title}`)

  const { taskId, title, testCommand } = impl
  let done = impl
  if (taskReview) {
    done = await run('review-commit.md', { ...params, taskId, title, testCommand },
      { label: `${block}:review+commit:t${n}`, phase: 'Review+commit', schema: REVIEW }, taskLeft(n))
    if (done.blocked) { stopReason = `blocked: review+commit on task ${n}: ${done.note}`; break }
  }
  if (done.headAfter === done.headBefore) {
    stopReason = `blocked: task ${n} left HEAD at ${done.headBefore}; the next run resumes it`
    break
  }

  tasks.push({ n, taskId, title, ...done })
  log(`${block} task ${n}: ${done.headAfter}` + (taskReview ? ` — ${done.fixedCount}/${done.findingCount} findings fixed` : ''))
  if (done.checklistDone) { stopReason = 'complete'; break }
}

// One review-flow run per worktree holding commits, each a child workflow; yields their results, or null when the prep step blocked the block.
async function reviewBlock() {
  const prep = await run('review-prep.md', { progressPath: plan.progressPath, worktrees: params.worktrees },
    { label: `${block}:review-prep`, phase: 'Block review', schema: PREP, effort: 'low' }, 'every task is committed and no review has started')
  if (prep.blocked) { stopReason = `blocked: review prep: ${prep.note}`; return null }
  const pathOf = Object.fromEntries(worktrees.map(w => [w.repo, w.path]))
  const seen = new Set()
  for (const w of prep.worktrees) {
    if (!pathOf[w.repo] || seen.has(w.repo) || !/^[0-9a-f]{40}$/.test(w.base)) {
      stopReason = `blocked: review prep reported ${w.repo} at base ${w.base}, which is no worktree of the block, a repeat, or no full sha`
      return null
    }
    seen.add(w.repo)
  }
  // parallel() turns a rejection into null, so each thunk keeps its own error text.
  const settled = await parallel(prep.worktrees.map(w => () => {
    log(`${block}: reviewing ${w.repo} from ${w.base.slice(0, 12)}` + (w.dirty ? ', carrying an interrupted review forward' : ''))
    return workflow({ scriptPath: reviewFlowPath },
      { target: `${w.base}..HEAD`, repoDir: pathOf[w.repo], languages: w.languages, context, labelPrefix: `${block}:${w.repo}:` })
      .then(r => ({ repo: w.repo, dirty: w.dirty, ...r }), e => ({ repo: w.repo, error: String(e?.message ?? e) }))
  }))
  const failed = settled.filter(r => r.error)
  if (failed.length) throw new Error(`${block}: block review failed in ` + failed.map(r => `${r.repo}: ${r.error}`).join('; '))
  const stuck = settled.filter(r => r.stopReason.startsWith('blocked'))
  if (stuck.length) stopReason = 'blocked: block review of ' + stuck.map(r => `${r.repo}: ${r.stopReason.replace(/^blocked: /, '')}`).join('; ')
  return settled
}

const reviews = (stopReason === 'complete' && blockReview && await reviewBlock()) || []
return { stopReason, block, tasks, reviews }
