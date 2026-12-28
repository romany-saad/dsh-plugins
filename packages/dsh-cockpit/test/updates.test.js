import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { createUpdates, createUpdatesTool, replyPrompt, updatesContext, UNATTENDED } from '../lib/updates.js'
import { boardConversations, groupByBoard, parseReply, replyDefinition, signalDefinition } from '../client/src/updates.js'
import { createUpdatesHandler } from '../lib/route.js'
import { createStore } from '../lib/store.js'
import { exec, tempHome } from './helpers.mjs'

const make = async (dataDir) => {
  dataDir ??= await tempHome()
  let tick = 0
  const updates = createUpdates({ dataDir, now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, tick++)).toISOString() })
  return { dataDir, updates, tool: createUpdatesTool(updates) }
}
const question = { action: 'post', title: 'Keep old links?', text: 'Saved links will break.', replies: ['Redirect', 'Let them break'], suggested: 'Redirect' }
const post = (handler, body) => handler(new Request('http://x/api/dsh-cockpit/updates', { method: 'POST', body: JSON.stringify(body) }))

test('ids count across sessions and survive a restart', async () => {
  const { dataDir, tool } = await make()
  assert.equal((await tool(question, exec('a'))).thread.id, 'U1')
  assert.equal((await tool(question, exec('b'))).thread.id, 'U2')
  const again = await make(dataDir)
  assert.equal((await again.tool(question, exec('a'))).thread.id, 'U3')
})

test('only the owning session writes in a thread, and a subagent writes in none', async () => {
  const { tool } = await make()
  await tool(question, exec('a'))
  assert.equal((await tool({ action: 'reply', id: 'U1', text: 'x' }, exec('b'))).ok, false)
  const child = exec('c')
  child.agent.session.header = { origin: 'subagent' }
  assert.equal((await tool(question, child)).ok, false)
  assert.equal((await tool({ ...question, suggested: 'Other' }, exec('a'))).code, 'invalid_input')
})

test('the context tells apart what the user answered, has not answered, and may not know', async () => {
  const { updates, tool } = await make()
  await tool(question, exec('a'))
  assert.match(updatesContext(updates, 'a'), /U1 .*has not answered.*do not ask again/)
  assert.equal(updatesContext(updates, 'b'), '')
  await updates.userReply('U1', 'Redirect', 'm1')
  assert.match(updatesContext(updates, 'a'), /U1 .*the user wrote last/)
  await tool({ action: 'post', title: 'Build done', text: 'It works.' }, exec('a'))
  await tool({ action: 'resolve', id: 'U2', reason: 'Nothing left' }, exec('a'))
  assert.match(updatesContext(updates, 'a'), /Resolved by you alone[^]*U2/)
})

test('unattended: per session, and all sessions on top without losing each choice', async () => {
  const { updates } = await make()
  await updates.setUnattended({ sessionId: 'a', on: true })
  assert.deepEqual([updates.isUnattended('a'), updates.isUnattended('b')], [true, false])
  assert.ok(updatesContext(updates, 'a').startsWith(UNATTENDED))
  await updates.setUnattended({ all: true, on: true })
  assert.equal(updates.isUnattended('b'), true)
  await updates.setUnattended({ all: true, on: false })
  assert.deepEqual([updates.isUnattended('a'), updates.isUnattended('b')], [true, false])
})

test('a reply is delivered to the owning session and reopens the thread; a failed delivery is taken back', async () => {
  const { updates, tool } = await make()
  await tool(question, exec('a'))
  const sent = []
  const ok = createUpdatesHandler(updates, async (thread, text) => { sent.push([thread.sessionId, thread.id, text]) })
  await post(ok, { sessionId: 'b', action: 'resolve', id: 'U1' })
  const view = await (await post(ok, { sessionId: 'b', action: 'reply', id: 'U1', text: 'Redirect' })).json()
  assert.deepEqual(sent, [['a', 'U1', 'Redirect']])
  assert.equal(view.threads[0].state, 'open')
  const bad = createUpdatesHandler(updates, async () => { throw new Error('archived') })
  const res = await post(bad, { sessionId: 'b', action: 'reply', id: 'U1', text: 'Again' })
  assert.equal(res.status, 502)
  assert.equal(updates.get('U1').messages.length, 2)
})

test('an unreadable file is reported and never overwritten', async () => {
  const { dataDir, updates } = await make()
  await writeFile(updates.file, 'broken')
  const again = await make(dataDir)
  assert.equal((await again.tool(question, exec('a'))).code, 'board_unreadable')
  assert.equal(await readFile(updates.file, 'utf8'), 'broken')
})

test('the chat card reads back exactly what replyPrompt sends, and claims nothing else', () => {
  const thread = { id: 'U5', title: 'Keep "old" links (all)?' }
  const sent = replyPrompt(thread, 'No, leave it\n\nand (this) too')
  assert.deepEqual(parseReply(sent), { id: 'U5', title: thread.title, text: 'No, leave it\n\nand (this) too' })
  const event = (text, kind = 'user') => ({ type: 'user/message', surfaceOp: 'append', seq: 1, time: 2, data: { id: 'm', source: { kind }, content: [{ type: 'text', text }] } })
  assert.equal(replyDefinition.match(event(sent)).exclusive, true)
  assert.equal(replyDefinition.match(event('My reply to update U5 is no')), null)
  assert.equal(replyDefinition.match(event(sent, 'agent-message')), null)
})

test('a thread keeps the board it was written on; an older one takes its session\'s board; groups keep order, no board last', async () => {
  const { updates } = await make()
  const boards = { a: 'shop', b: undefined }
  const boardOf = async (id) => boards[id]
  const tool = createUpdatesTool(updates, boardOf)
  await tool(question, exec('b'))
  await tool(question, exec('a'))
  boards.a = 'other'
  const get = createUpdatesHandler(updates, async () => {}, async () => new Map(Object.entries(boards).filter(([, key]) => key)))
  const read = async () => (await (await get(new Request('http://x/api/dsh-cockpit/updates'))).json()).threads
  assert.deepEqual((await read()).map((t) => [t.id, t.board]), [['U2', 'shop'], ['U1', undefined]])
  boards.b = 'late'
  assert.equal((await read())[1].board, 'late')
  assert.deepEqual(groupByBoard([{ id: 1 }, { id: 2, board: 'x' }, { id: 3, board: 'y' }, { id: 4, board: 'x' }]).map((g) => [g.board, g.threads.map((t) => t.id)]), [['x', [2, 4]], ['y', [3]], [undefined, [1]]])
})

test('a board lists the sessions that have it open or wrote on it, last updated first, without subagents or unlisted ones', async () => {
  const { dataDir, updates } = await make()
  const store = createStore({ dataDir })
  assert.equal((await store.readBindings()).size, 0, 'no folder yet')
  await store.writeBinding('a', 'shop')
  assert.deepEqual([...await store.readBindings()], [['a', 'shop']])
  await createUpdatesTool(updates, store.readBinding)(question, exec('a'))
  await new Promise((done) => setTimeout(done, 20))
  await store.writeBinding('a', 'other')
  await store.writeBinding('c', 'shop')
  const get = createUpdatesHandler(updates, async () => {}, () => store.readBindings())
  const view = await (await get(new Request('http://x/api/dsh-cockpit/updates'))).json()
  assert.deepEqual(view.boardSessions, { shop: ['c', 'a'] })
  const sessions = { a: { updatedAt: 9 }, c: { updatedAt: 5 }, d: { updatedAt: 7, origin: 'subagent' } }
  assert.deepEqual(boardConversations(['c', 'a', 'd', 'gone'], sessions), ['a', 'c'])
})

test('resolving signals the owning session once; undoing it before it was sent signals nothing', async () => {
  const { updates, tool } = await make()
  await tool(question, exec('a'))
  await tool({ action: 'post', title: 'Done <b>', text: 'It works.' }, exec('a'))
  const told = []
  const handler = createUpdatesHandler(updates, async () => {}, undefined, async (id) => { told.push(id) })
  await post(handler, { sessionId: 'z', action: 'resolve', id: 'U1' })
  await post(handler, { sessionId: 'z', action: 'resolve', id: 'U2' })
  assert.deepEqual(told, ['a', 'a'])
  assert.equal(updates.hasSignals('a'), true)
  const [one, two] = await updates.takeSignals('a')
  assert.match(one.content[0].text, /^<system-reminder>\nSignal: the user resolved update U1 [^]*without answering[^]*<\/system-reminder>$/)
  assert.match(two.content[0].text, /U2 \("Done b"\)\. They have seen it/)
  assert.equal(updates.hasSignals('a'), false)
  const event = { type: 'user/message', surfaceOp: 'append', seq: 1, time: 2, data: one }
  assert.equal(signalDefinition.match(event).exclusive, true)
  assert.equal(replyDefinition.match(event), null)
  assert.deepEqual(signalDefinition.start({}, { event }), { seq: 1, time: 2, id: 'U1', title: question.title, action: 'resolved' })
  await updates.userResolve('U1', false)
  await updates.userResolve('U1', true)
  assert.equal(updates.hasSignals('a'), false)
})
