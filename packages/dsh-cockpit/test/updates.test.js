import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createAsks } from '../lib/asks.js'
import { claimMessage, createUpdates, createUpdatesTool, replyPrompt, updatesContext, UNATTENDED } from '../lib/updates.js'
import { boardConversations, parseReply, replyDefinition, signalDefinition } from '../client/src/updates.js'
import { createUpdatesHandler } from '../lib/route.js'
import { createStore } from '../lib/store.js'
import { exec, tempHome } from './helpers.mjs'

const make = async (dataDir) => {
  dataDir ??= await tempHome()
  let tick = 0
  const updates = createUpdates({ dataDir, now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, tick++)).toISOString() })
  const store = createStore({ dataDir })
  const asks = createAsks({ updates, store })
  return { dataDir, updates, store, asks, tool: createUpdatesTool(updates, asks) }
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
  assert.match(updatesContext(updates, 'a'), /U1 .*you get it in your next turn/)
  await updates.take('m1')
  assert.match(updatesContext(updates, 'a'), /U1 .*the user answered: resolve it or reply in it before this turn ends/)
  await tool({ action: 'post', title: 'Build done', text: 'It works.' }, exec('a'))
  await tool({ action: 'resolve', id: 'U2', reason: 'Nothing left' }, exec('a'))
  assert.match(updatesContext(updates, 'a'), /Resolved by you alone[^]*U2/)
})

test('unattended: per session, and all sessions on top without losing each choice', async () => {
  const { updates } = await make()
  await updates.setUnattended({ sessionId: 'a', on: true })
  assert.deepEqual([updates.isUnattended('a'), updates.isUnattended('b')], [true, false])
  assert.ok(updatesContext(updates, 'a').startsWith(UNATTENDED))
  assert.match(UNATTENDED, /typed a message in this chat that asks something[^]*answer it in the chat[^]*from Updates are not typed here: answer them in their thread[^]*does not end it/)
  await updates.setUnattended({ all: true, on: true })
  assert.equal(updates.isUnattended('b'), true)
  await updates.setUnattended({ all: true, on: false })
  assert.deepEqual([updates.isUnattended('a'), updates.isUnattended('b')], [true, false])
})

test('a reply is delivered to the owning session and reopens the thread', async () => {
  const { updates, asks, tool } = await make()
  await tool({ action: 'post', title: 'Build done', text: 'It works.', fyi: true }, exec('a'))
  const sent = []
  const handler = createUpdatesHandler({ updates, asks, deliver: async (thread, text) => { sent.push([thread.sessionId, thread.id, text]) } })
  await post(handler, { sessionId: 'b', action: 'resolve', id: 'U1' })
  const view = await (await post(handler, { sessionId: 'b', action: 'reply', id: 'U1', text: 'Redirect' })).json()
  assert.deepEqual(sent, [['a', 'U1', replyPrompt({ id: 'U1', title: 'Build done' }, 'Redirect')]])
  assert.equal(view.threads[0].state, 'open')
})

test('two DSH processes on one home keep each other\'s threads, and an answer lost with a stopped one stays returned', async () => {
  const one = await make()
  await one.tool(question, exec('a'))
  const two = await make(one.dataDir)
  await two.tool(question, exec('b'))
  assert.equal((await one.tool(question, exec('a'))).thread.id, 'U3', 'no id is given twice')
  assert.deepEqual(two.updates.view('b').threads.map((t) => t.id).sort(), ['U1', 'U2', 'U3'])
  // one is at work on an answer and stops: a process started after that gives it back, whatever two writes later.
  await one.updates.userReply('U1', 'Redirect', 'm1')
  await one.updates.take('m1')
  const three = await make(one.dataDir)
  await two.tool(question, exec('b'))
  assert.deepEqual([three.updates.get('U1').pending, three.updates.get('U1').returned], [undefined, true])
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
  assert.equal(parseReply('My reply to update U5 ("a"):\n\nyes\n\n(Answer in that thread with board_updates, not in this chat.)').text, 'yes', 'as earlier versions sent it')
  const event = (text, kind = 'user') => ({ type: 'user/message', surfaceOp: 'append', seq: 1, time: 2, data: { id: 'm', source: { kind }, content: [{ type: 'text', text }] } })
  assert.equal(replyDefinition.match(event(sent)).exclusive, true)
  assert.equal(replyDefinition.match(event('My reply to update U5 is no')), null)
  assert.equal(replyDefinition.match(event(sent, 'agent-message')), null)
  const claim = { ...event(''), data: claimMessage(thread, 'm') }
  assert.equal(replyDefinition.match(claim), null)
  assert.equal(signalDefinition.match(claim).exclusive, true)
  assert.deepEqual(signalDefinition.start({}, { event: claim }), { seq: 1, time: 2, id: 'U5', title: thread.title, action: 'claimed' })
})

test('a thread keeps the board it was written on; an older one takes its session\'s board', async () => {
  const { updates } = await make()
  const boards = { a: 'shop', b: undefined }
  const tool = createUpdatesTool(updates, createAsks({ updates, store: { readBinding: async (id) => boards[id] } }))
  await tool(question, exec('b'))
  await tool(question, exec('a'))
  boards.a = 'other'
  const get = createUpdatesHandler({ updates, bindings: async () => new Map(Object.entries(boards).filter(([, key]) => key)) })
  const read = async () => (await (await get(new Request('http://x/api/dsh-cockpit/updates'))).json()).threads
  assert.deepEqual((await read()).map((t) => [t.id, t.board]), [['U2', 'shop'], ['U1', undefined]])
  boards.b = 'late'
  assert.equal((await read())[1].board, 'late')
})

test('a board lists the sessions that have it open or wrote on it, last updated first, without subagents or unlisted ones', async () => {
  const { updates, store, tool } = await make()
  assert.equal((await store.readBindings()).size, 0, 'no folder yet')
  await store.writeBinding('a', 'shop')
  // readBindings goes by the folder's time: an old one, so that the next write surely changes it.
  await utimes(join(store.dataDir, 'sessions'), 1e9, 1e9)
  assert.deepEqual([...await store.readBindings()], [['a', 'shop']])
  await tool(question, exec('a'))
  await store.writeBinding('a', 'other')
  await store.writeBinding('c', 'shop')
  const get = createUpdatesHandler({ updates, bindings: () => store.readBindings() })
  const view = await (await get(new Request('http://x/api/dsh-cockpit/updates'))).json()
  assert.deepEqual(view.boardSessions, { shop: ['c', 'a'] })
  const sessions = { a: { updatedAt: 9 }, c: { updatedAt: 5 }, d: { updatedAt: 7, origin: 'subagent' } }
  assert.deepEqual(boardConversations(['c', 'a', 'd', 'gone'], sessions), ['a', 'c'])
})

test('Got it on news closes it at once and signals the session without waking it; undoing it before it was sent signals nothing', async () => {
  const { updates, asks, tool } = await make()
  await tool({ action: 'post', title: 'Done <b>', text: 'It works.', fyi: true }, exec('a'))
  const told = []
  const handler = createUpdatesHandler({ updates, asks, deliver: async () => assert.fail('the agent is not woken'), signal: async (id) => { told.push(id) } })
  const view = await (await post(handler, { sessionId: 'z', action: 'resolve', id: 'U1' })).json()
  assert.equal(view.threads[0].state, 'resolved')
  assert.deepEqual(told, ['a'])
  const [signal] = await updates.takeSignals('a')
  assert.match(signal.content[0].text, /^<system-reminder>\nSignal: the user resolved update U1 \("Done b"\)\. They have seen it[^]*<\/system-reminder>$/)
  assert.equal(updates.hasSignals('a'), false)
  const event = { type: 'user/message', surfaceOp: 'append', seq: 1, time: 2, data: signal }
  assert.equal(signalDefinition.match(event).exclusive, true)
  assert.equal(replyDefinition.match(event), null)
  await post(handler, { sessionId: 'z', action: 'reopen', id: 'U1' })
  await post(handler, { sessionId: 'z', action: 'resolve', id: 'U1' })
  assert.equal(updates.hasSignals('a'), false)
})
