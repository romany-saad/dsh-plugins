// Scheduled runs tell the user things through dsh-cockpit's updates, when it is there.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import * as plugin from '../index.js'
import { CONTEXT, runText, waitingSessions } from '../lib/updates.js'
import { createHost, quiet, tempDir } from './host.mjs'

process.env.DSH_HOME = await tempDir('dsh-automations-home-')
const cockpit = join(process.env.DSH_HOME, 'data', 'dsh-cockpit')
const updates = async (threads, more) => {
  await mkdir(cockpit, { recursive: true })
  await writeFile(join(cockpit, 'updates.json'), JSON.stringify({ format: 'dsh-cockpit.updates', version: 1, threads, ...more }))
}
const until = async (fn) => { for (const end = Date.now() + 60000; Date.now() < end;) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 5)) } throw new Error('it did not happen') }

async function setup(tasks, { extra, host = createHost(), withCockpit = true } = {}) {
  const dir = await tempDir()
  await writeFile(join(dir, 'tasks.json'), JSON.stringify({ defaults: { cwd: dir, timeZone: 'UTC' }, tasks }))
  if (withCockpit) host.tools.set('board_updates', { name: 'board_updates' })
  const fork = host.ctx.plugin(plugin, quiet({ sources: [dir], intro: false, ...extra }))
  await fork
  await host.run()
  await until(() => host.contexts.has(CONTEXT))
  const catalog = await host.schedule.catalog()
  const sessionOf = (title) => catalog.find((e) => e.title === title).target.sessionId
  /** What the session's agent is told; through DSH's assembly when the prompt has sections. */
  const told = async (id, sections = []) => {
    const context = { scope: { id } }
    const assembly = { sections, contexts: [{ name: CONTEXT, text: host.contexts.get(CONTEXT).text(context) }] }
    return (await host.ctx.waterfall('system-prompt/assemble', assembly, context, () => Promise.resolve(assembly))).contexts[0].text
  }
  let n = 0
  /** One scheduled delivery to a fresh task; returns the run's conversation. */
  const deliver = async (title) => {
    const id = 'm' + (n += 1)
    const count = host.sessionController.prompts.length
    host.ctx.emit('agent/inbox/inserted', { agent: { id: sessionOf(title), session: {} }, message: { id, source: { kind: 'schedule' }, content: [{ type: 'text', text: 'occurrence_at: 2026-01-01T00:00:0' + (n % 10) + '.000Z\nreminder_prompt_json: "Go"' }] } })
    await until(() => host.sessionController.prompts.length > count && ![...host.storageDomain.domains.get('automation_sync_runs').get('runs')?.keys() ?? []].length)
    return host.sessionController.prompts.at(-1).sessionId
  }
  return { ...host, host, fork, sessionOf, told, deliver }
}

const digest = { id: 'digest', title: 'Daily digest', prompt: 'Summarize', schedule: { daily: '09:00' } }
const audit = { ...digest, id: 'audit', title: 'Audit', session: 'fresh' }

test('only the conversations of workflows are told, and only when the updates tool is there', async () => {
  const h = await setup([digest, audit])
  const persistent = await h.told(h.sessionOf('Daily digest'))
  assert.equal(persistent, runText({ title: 'Daily digest', fresh: false }))
  assert.equal(await h.told(h.sessionOf('Audit')), '', 'nothing runs in the own conversation of a fresh task')
  const run = await h.deliver('Audit')
  assert.equal(await h.told(run), runText({ title: 'Audit', fresh: true }))
  for (const other of ['session-of-the-user', 'subagent-of-a-run']) assert.equal(await h.told(other), '')
  assert.equal(h.contexts.get(CONTEXT).text({}), '', 'an assembly without a session')
  h.tools.delete('board_updates')
  assert.equal(await h.told(run), '')
  // DSH 0.3's program mode: the tool is named in the prompt's list of programs only.
  const programs = (text) => [{ name: 'tools:sdk', text }]
  assert.match(await h.told(run, programs('board_add: {}\n  board_updates: {')), /scheduled workflow "Audit"/)
  assert.equal(await h.told(run, programs('board_add: {}')), '', 'a session whose preset hides it')
  await h.fork.dispose()
})

test('without dsh-cockpit nothing is added', async () => {
  const h = await setup([digest], { withCockpit: false })
  assert.equal(await h.told(h.sessionOf('Daily digest')), '')
  await h.fork.dispose()
})

test('after a restart the earlier runs are still known; a removed task is not', async () => {
  const h = await setup([audit, digest])
  const run = await h.deliver('Audit')
  const gone = h.sessionOf('Daily digest')
  await h.fork.dispose()
  const again = await setup([audit], { host: h.host })
  assert.match(await until(() => again.told(run)), /"Audit"/)
  assert.equal(await again.told(gone), '')
  await again.fork.dispose()
})

test('the text: one line of name, and what differs for a fresh run', () => {
  const kept = runText({ title: 'A "b"\nc', fresh: false })
  assert.match(kept, /^This conversation belongs to the scheduled workflow "A b c"\. In a scheduled run/)
  assert.match(kept, /look at your open threads/)
  const fresh = runText({ title: 'A', fresh: true })
  assert.match(fresh, /the first message is the task/)
  assert.doesNotMatch(fresh, /open threads/, 'it has none')
})

test('an old run with an update that waits is not archived until it is settled', async () => {
  const h = await setup([audit], { extra: { keepRunSessions: 1 } })
  const first = await h.deliver('Audit')
  const open = { id: 'U1', state: 'open', sessionId: first }
  await updates([open])
  const second = await h.deliver('Audit')
  assert.deepEqual(h.archived, [])
  await updates([{ ...open, fyi: true, pending: { id: 'x' } }, { id: 'U2', state: 'open', fyi: true, sessionId: second }])
  await h.deliver('Audit')
  await until(() => h.archived.length)
  assert.deepEqual(h.archived, [second], 'news does not keep a run, an answer on its way does')
  // A file that cannot be read says nothing about who waits.
  await writeFile(join(cockpit, 'updates.json'), 'no json')
  assert.equal(await waitingSessions(), undefined)
  await updates([{ state: 'open', fyi: true, sessionId: 'runs', run: { state: 'running' } }, { state: 'open', fyi: true, sessionId: 'ran', run: { state: 'worked' } }])
  assert.deepEqual([...await waitingSessions()], ['runs'])
  await writeFile(join(cockpit, 'updates.json'), 'no json')
  const fourth = await h.deliver('Audit')
  assert.equal(h.archived.length, 1)
  await updates([{ ...open, state: 'resolved' }])
  await h.deliver('Audit')
  await until(() => h.archived.length >= 4)
  assert.ok(h.archived.includes(first) && h.archived.includes(fourth))
  // One that still works stays too, and goes after a later run.
  const busy = await h.deliver('Audit')
  h.liveAgents.set(busy, [])
  await h.deliver('Audit')
  await h.deliver('Audit')
  assert.equal(h.archived.includes(busy), false)
  h.liveAgents.delete(busy)
  await h.deliver('Audit')
  await until(() => h.archived.includes(busy))
  await rm(cockpit, { recursive: true })
  assert.equal((await waitingSessions()).size, 0)
  await h.fork.dispose()
})
