// Asks: an update linked to a step, handed to the agent and back, and what the
// user decided kept on the step.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { boardAsks, holdLight, makeUpdates, parseReply, readView, threadWaits, withAgent } from '../client/src/updates.js'
import * as plugin from '../index.js'
import { createAsks } from '../lib/asks.js'
import { createRelay, unreachableText } from '../lib/relay.js'
import { createUpdatesHandler } from '../lib/route.js'
import { createStore } from '../lib/store.js'
import { createBoardTools } from '../lib/tools.js'
import { createUpdates, createUpdatesTool, updatesContext } from '../lib/updates.js'
import { createHost, load } from './cordis-host.mjs'
import { exec, tempHome } from './helpers.mjs'

const ask = { action: 'post', title: 'Keep old links?', text: 'Saved links will break.', replies: ['Redirect', 'No, leave it'], suggested: 'Redirect', step: '1' }
const settle = () => new Promise((done) => setTimeout(done, 20))

/** Everything from the click to the board, with a stand-in for DSH's session: send() records, the test plays the agent. */
async function rig(dataDir) {
  dataDir ??= await tempHome()
  const updates = createUpdates({ dataDir })
  const store = createStore({ dataDir })
  const asks = createAsks({ updates, store })
  const tools = createBoardTools({ store, asked: asks.asked, named: asks.named, decided: updates.decided })
  const tool = createUpdatesTool(updates, asks)
  const { ctx } = createHost()
  const sent = []
  const r = { dataDir, updates, store, tools, tool, ctx, sent, send: async (m) => { sent.push(m) }, signals: 0 }
  const deliver = createRelay(ctx, { updates, send: (m) => r.send(m) })
  const handler = createUpdatesHandler({ updates, asks, deliver, signal: async () => { r.signals += 1 } })
  r.click = async (body) => { const res = await handler(new Request('http://x/', { method: 'POST', body: JSON.stringify({ sessionId: 'a', id: 'U1', ...body }) })); return { status: res.status, body: await res.json() } }
  r.agent = { status: 'running', session: { id: 'a' } }
  r.takes = (turn) => ctx.emit('agent/inbox/claimed', { agent: r.agent, message: sent.at(-1).message ?? { source: { kind: 'user', rpcId: sent.at(-1).messageId } }, turn })
  r.ends = async (turn) => { ctx.emit('session/event', { id: 'a' }, { type: 'turn/end', data: { turn } }); await settle() }
  r.idles = async () => { r.agent.status = 'idle'; ctx.emit('agent/status', { agent: r.agent, status: 'idle' }); await settle() }
  r.step = async (item = '1') => (await store.read('shop')).tasks.find((t) => t.item === item)
  await tools.board_open({ key: 'shop' }, exec('a'))
  if (!(await store.read('shop')).tasks.length) await tools.board_add({ what: 'Move the links', status: 'now' }, exec('a'))
  return r
}

test('posting an ask with a step marks it as waiting on the user in the same act; a bad step posts nothing', async () => {
  const r = await rig()
  const out = await r.tool(ask, exec('a'))
  assert.deepEqual([out.thread.step, out.thread.board, out.step.status, out.step.waitingOn], ['1', 'shop', 'waiting', 'user'])
  assert.equal((await r.tool({ ...ask, step: '9' }, exec('a'))).code, 'item_unknown')
  assert.equal((await r.tool({ ...ask, step: '1' }, exec('no-board'))).code, 'not_bound')
  await r.tools.board_add({ item: '2', what: 'Old', status: 'done' }, exec('a'))
  assert.match((await r.tool({ ...ask, step: '2' }, exec('a'))).message, /is done/)
  assert.equal(r.updates.ofSession('a').length, 1)
  assert.match(updatesContext(r.updates, 'a'), /U1 "Keep old links\?" \(step 1\): the user has not answered/)
})

test('no step waits on the user without an open ask; a subagent is told to report instead', async () => {
  const r = await rig()
  for (const waitingOn of ['user', ' Owner ']) {
    const add = await r.tools.board_add({ what: 'x', status: 'waiting', waitingOn }, exec('a'))
    assert.match(add.message, /without an open ask[^]*board_updates[^]*what you need, why and what you suggest/)
    assert.equal((await r.tools.board_update({ item: '1', set: { waitingOn } }, exec('a'))).ok, false)
  }
  assert.equal((await r.store.read('shop')).tasks.length, 1)
  const child = exec('a')
  child.agent.session.header = { origin: 'subagent' }
  assert.match((await r.tools.board_update({ item: '1', set: { status: 'waiting', waitingOn: 'user' } }, child)).message, /A subagent does not ask the user: report/)
  assert.equal((await r.tools.board_update({ item: '1', set: { status: 'waiting', waitingOn: 'CI' } }, exec('a'))).ok, true)
  await r.tool(ask, exec('a'))
  assert.equal((await r.tools.board_update({ item: '1', set: { status: 'waiting', waitingOn: 'user', nextAction: 'n' } }, exec('a'))).ok, true, 'with its ask open')
  assert.match((await r.tools.board_update({ item: '1', remove: true }, exec('a'))).message, /open ask/)
})

test('a reply hands the thread to the agent, which resolves it: the user\'s words become the step\'s decision', async () => {
  const r = await rig()
  await r.tool(ask, exec('a'))
  const { body } = await r.click({ action: 'reply', text: 'No, leave it' })
  assert.equal(threadWaits(body.threads[0]), false, 'off the user\'s list at once')
  assert.equal(withAgent(body.threads[0]), true)
  assert.match(r.sent[0].text, /^My reply to update U1 /)
  assert.equal((await r.step()).status, 'waiting', 'until the agent settles it')
  const early = await r.tool({ action: 'resolve', id: 'U1', reason: 'done' }, exec('a'))
  assert.match(early.message, /has just answered/, 'the agent cannot settle an answer it has not read')
  r.takes(4)
  const out = await r.tool({ action: 'resolve', id: 'U1', reason: 'Leaving the links', status: 'now' }, exec('a'))
  assert.deepEqual([out.thread.state, out.step.status, out.step.waitingOn], ['resolved', 'now', undefined])
  const [d, ...more] = (await r.step()).decisions
  assert.deepEqual([d.update, d.question, d.answer, more.length], ['U1', 'Keep old links?', 'No, leave it', 0])
  const read = await r.tools.board_read({}, exec('a'))
  assert.match(read.tree, /user decided: "No, leave it" \(U1: Keep old links\?\)/)
  assert.equal(read.tasks[0].decisions.length, 1)
  // Taken away and put back, the step keeps the user's words, and only those.
  const { previous } = await r.tools.board_update({ item: '1', remove: true }, exec('a'))
  await r.tools.board_add({ ...previous[0], decisions: [{ update: 'U1', question: 'q', answer: 'made up' }] }, exec('a'))
  assert.equal((await r.step()).decisions[0].answer, 'No, leave it')
})

test('a follow-up returns the thread to the user; an answer is kept with the question it answered', async () => {
  const r = await rig()
  await r.tool(ask, exec('a'))
  await r.click({ action: 'reply', text: 'Redirect' })
  r.takes(1)
  const asked = await r.tool({ action: 'reply', id: 'U1', title: 'Redirect for how long?', text: 'A year or for good?', replies: ['A year', 'For good'] }, exec('a'))
  assert.equal(threadWaits(asked.thread), true)
  assert.equal((await r.step()).status, 'waiting')
  await r.ends(1)
  assert.equal(r.updates.get('U1').returned, undefined, 'the agent did answer')
  await r.click({ action: 'reply', text: 'A year' })
  r.takes(2)
  assert.equal((await r.tool({ action: 'resolve', id: 'U1', reason: 'ok' }, exec('a'))).step.status, 'next', 'the default')
  assert.deepEqual((await r.step()).decisions.map((d) => [d.question, d.answer]), [['Redirect for how long?', 'A year']], 'the last answer, unless the agent picks')
})

test('the agent picks which of the user\'s messages stay on the step, by number; the text is the thread\'s own', async () => {
  const settle = async (keep, how = { action: 'resolve', reason: 'ok' }) => {
    const r = await rig()
    await r.tool(ask, exec('a'))
    let turn = 0
    for (const text of ['Redirect, but only for a year', 'What does this cost?', 'Fine, thanks']) {
      await r.click({ action: 'reply', text })
      r.takes(++turn)
      if (turn < 3) await r.tool({ action: 'reply', id: 'U1', text: 'Noted: ' + turn }, exec('a'))
    }
    const out = await r.tool({ id: 'U1', ...how, ...(keep === undefined ? {} : { keep }) }, exec('a'))
    return { r, out, said: ((await r.step()).decisions ?? []).map((d) => d.answer) }
  }
  const last = await settle(undefined)
  assert.deepEqual(last.said, ['Fine, thanks'])
  assert.match(last.r.sent[1].text, /This is my message 2 there: resolving keeps it on step 1 as a limit, unless keep names others/)
  assert.equal(parseReply(last.r.sent[1].text).text, 'What does this cost?', 'the chat card shows only the words')
  const read = await last.r.tool({ action: 'read', id: 'U1' }, exec('a'))
  assert.deepEqual(read.threads[0].messages.filter((m) => m.n).map((m) => [m.n, m.text]), [[1, 'Redirect, but only for a year'], [2, 'What does this cost?'], [3, 'Fine, thanks']])
  assert.ok(!(await readFile(last.r.updates.file, 'utf8')).includes('"n":'), 'numbers are not stored')
  const first = await settle([1])
  assert.deepEqual(first.said, ['Redirect, but only for a year'])
  assert.deepEqual((await settle([3, 1, 3], { action: 'reply', text: 'Done.', resolve: true })).said, ['Redirect, but only for a year', 'Fine, thanks'])
  assert.deepEqual((await settle([])).said, [])
  // A removed step put back, and settling again without a pick, keep the choice.
  const { previous } = await first.r.tools.board_update({ item: '1', remove: true }, exec('a'))
  await first.r.tools.board_add(previous[0], exec('a'))
  await first.r.tool({ action: 'resolve', id: 'U1', reason: 'again' }, exec('a'))
  assert.deepEqual((await first.r.step()).decisions.map((d) => d.answer), ['Redirect, but only for a year'])
  for (const bad of [[4], [0], ['Redirect'], 1]) {
    const { r, out } = await settle(bad)
    assert.equal(out.code, 'invalid_input')
    assert.match(out.message, /keep: no message .* of the user in U1; theirs are 1 to 3/)
    assert.deepEqual([r.updates.get('U1').state, (await r.step()).status], ['open', 'waiting'], 'nothing changed')
  }
  assert.match((await last.r.tool({ action: 'reply', id: 'U1', text: 'x', keep: [1] }, exec('a'))).message, /keep goes with resolve/)
  await last.r.tool({ action: 'post', title: 't', text: 'x' }, exec('a'))
  assert.match((await last.r.tool({ action: 'resolve', id: 'U2', reason: 'x', keep: [] }, exec('a'))).message, /not linked to a step/)
})

test('a step\'s ask settled before picks existed keeps every answer it kept then', async () => {
  const r = await rig()
  await r.tool(ask, exec('a'))
  for (const text of ['One', 'Two']) await r.click({ action: 'reply', text })
  r.takes(1)
  await r.tool({ action: 'resolve', id: 'U1', reason: 'ok', keep: [1, 2] }, exec('a'))
  const file = JSON.parse(await readFile(r.updates.file, 'utf8'))
  delete file.threads[0].kept
  await writeFile(r.updates.file, JSON.stringify(file))
  const again = await rig(r.dataDir)
  await again.tool({ action: 'resolve', id: 'U1', reason: 'again' }, exec('a'))
  assert.deepEqual((await again.step()).decisions.map((d) => d.answer), ['One', 'Two'])
})

test('Resolve on an ask is a claim the agent checks: it wakes the agent, and can come back with what is missing', async () => {
  const r = await rig()
  await r.tool({ ...ask, title: 'Merge PR 7?', replies: undefined, suggested: undefined, command: 'gh pr merge 7' }, exec('a'))
  const { body } = await r.click({ action: 'resolve' })
  assert.deepEqual([body.threads[0].state, withAgent(body.threads[0]), r.signals], ['open', true, 0])
  assert.match(r.sent[0].message.content[0].text, /^<system-reminder>\nThe user says update U1 [^]*Check this against the work[^]*<\/system-reminder>$/, 'a reminder: hooks that want the user\'s whole message leave it out')
  await r.click({ action: 'resolve' })
  assert.equal(r.sent.length, 1, 'a second click changes nothing')
  r.takes(1)
  assert.match(updatesContext(r.updates, 'a'), /U1 .*says this is resolved: check it/)
  await r.tool({ action: 'reply', id: 'U1', text: 'PR 7 is still open.' }, exec('a'))
  assert.equal(threadWaits(r.updates.get('U1')), true)
  await r.click({ action: 'resolve' })
  r.takes(2)
  await r.tool({ action: 'resolve', id: 'U1', reason: 'Merged' }, exec('a'))
  const [d] = (await r.step()).decisions
  assert.deepEqual([d.update, 'answer' in d], ['U1', false], 'no words: the choice was left to the agent')
})

test('the agent alone resolving an ask nobody answered records no decision; two asks of a step are settled one by one', async () => {
  const r = await rig()
  await r.tool(ask, exec('a'))
  await r.tool({ ...ask, title: 'Which colour?' }, exec('a'))
  assert.equal((await r.tool({ action: 'resolve', id: 'U1', reason: 'No longer needed' }, exec('a'))).step.status, 'waiting', 'U2 is still open')
  assert.equal((await r.step()).decisions, undefined)
  assert.equal((await r.tool({ action: 'resolve', id: 'U2', reason: 'Nor this', status: 'done' }, exec('a'))).step.status, 'done')
})

test('a turn that took the message and ends without settling it gives the thread back; an earlier turn does not', async () => {
  const r = await rig()
  await r.tool(ask, exec('a'))
  await r.click({ action: 'reply', text: 'Redirect' })
  await r.ends(3)
  assert.equal(withAgent(r.updates.get('U1')), true, 'turn 3 ended before the message was taken')
  r.takes(4)
  await r.ends(4)
  const t = r.updates.get('U1')
  assert.deepEqual([threadWaits(t), t.returned, t.replies.length], [true, true, 2])
  assert.match(updatesContext(r.updates, 'a'), /U1 .*the user answered: resolve it or reply/, 'the next turn still sees the answer')
  // Stopped before the agent read it: an idle agent works on nothing.
  await r.click({ action: 'resolve' })
  assert.equal(r.updates.get('U1').returned, undefined)
  await r.idles()
  assert.equal(threadWaits(r.updates.get('U1')), true)
})

test('after a restart what was with the agent is on the user\'s list again', async () => {
  const r = await rig()
  await r.tool(ask, exec('a'))
  await r.click({ action: 'reply', text: 'Redirect' })
  const again = await rig(r.dataDir)
  assert.deepEqual([threadWaits(again.updates.get('U1')), again.updates.get('U1').returned], [true, true])
  assert.equal((await again.tool({ action: 'resolve', id: 'U1', reason: 'ok' }, exec('a'))).step.decisions[0].answer, 'Redirect')
})

// ---- A settled ask opened again ----

/** An ask on step 1, answered and settled: the step has the answer and is next. */
async function settledAsk(status) {
  const r = await rig()
  await r.tool(ask, exec('a'))
  await r.click({ action: 'reply', text: 'Ask for their phone number' })
  r.takes(1)
  await r.tool({ action: 'resolve', id: 'U1', reason: 'ok', ...(status ? { status } : {}) }, exec('a'))
  r.state = async (item) => { const s = await r.step(item); return [s.status, s.waitingOn, (s.decisions ?? []).map((d) => d.answer)] }
  assert.deepEqual(await r.state(), [status ?? 'next', undefined, ['Ask for their phone number']])
  return r
}

test('Reopen: the step waits on the user again without the old answer, and settling keeps only the new one', async () => {
  for (const status of ['next', 'now']) {
    const r = await settledAsk(status)
    await r.click({ action: 'reopen' })
    assert.deepEqual(await r.state(), ['waiting', 'user', []])
    assert.equal(threadWaits(r.updates.get('U1')), true)
    assert.match((await r.updates.takeSignals('a'))[0].content[0].text, /reopened update U1 [^]*off step 1 until the thread is settled again, and the step waits on them/)
    await r.click({ action: 'reply', text: 'Do not ask for the phone number' })
    assert.deepEqual([withAgent(r.updates.get('U1')), ...await r.state()], [true, 'waiting', 'user', []], 'as for a first answer')
    r.takes(2)
    await r.tool({ action: 'resolve', id: 'U1', reason: 'ok', status: 'now' }, exec('a'))
    assert.deepEqual(await r.state(), ['now', undefined, ['Do not ask for the phone number']])
  }
})

test('a reply in a settled ask, or the agent\'s own without resolving, makes the step wait again; with resolve it does not', async () => {
  const r = await settledAsk()
  await r.click({ action: 'reply', text: 'No, leave it out' })
  assert.deepEqual([withAgent(r.updates.get('U1')), ...await r.state()], [true, 'waiting', 'user', []])
  assert.match(r.sent[1].text, /This is my message 2 there: [^]*others of mine that still hold, or \[\] for none\. Where my messages there differ, the latest one counts/)
  assert.doesNotMatch(r.sent[0].text, /differ/)
  assert.equal(parseReply(r.sent[1].text).text, 'No, leave it out', 'the chat card shows only the words')
  r.takes(2)
  await r.tool({ action: 'resolve', id: 'U1', reason: 'ok' }, exec('a'))
  const out = await r.tool({ action: 'reply', id: 'U1', text: 'E-mail instead?', replies: ['Yes'] }, exec('a'))
  assert.deepEqual([out.step.status, ...await r.state()], ['waiting', 'waiting', 'user', []])
  await r.tool({ action: 'resolve', id: 'U1', reason: 'never mind' }, exec('a'))
  await r.tool({ action: 'reply', id: 'U1', text: 'Done.', resolve: true }, exec('a'))
  assert.deepEqual(await r.state(), ['next', undefined, ['No, leave it out']])
})

test('a step that is done or dropped stays so when its ask is opened again, and settling leaves it', async () => {
  for (const status of ['done', 'dropped']) {
    const r = await settledAsk(status)
    await r.click({ action: 'reopen' })
    assert.deepEqual(await r.state(), [status, undefined, []])
    await r.click({ action: 'reply', text: 'Do not ask' })
    r.takes(2)
    await r.tool({ action: 'resolve', id: 'U1', reason: 'ok' }, exec('a'))
    assert.deepEqual(await r.state(), [status, undefined, ['Do not ask']])
  }
})

test('what other threads put on the step stays; the step waits until all of its asks are settled', async () => {
  const r = await settledAsk()
  await r.tool({ ...ask, title: 'Colour?' }, exec('a'))
  await r.click({ id: 'U2', action: 'reply', text: 'Blue' })
  r.takes(2)
  await r.tool({ action: 'resolve', id: 'U2', reason: 'ok' }, exec('a'))
  await r.click({ action: 'reopen' })
  await r.click({ id: 'U2', action: 'reopen' })
  await r.click({ id: 'U2', action: 'reopen' })
  assert.equal(r.updates.get('U2').signal, 'reopened', 'a second click does not take the signal back')
  assert.deepEqual(await r.state(), ['waiting', 'user', []])
  await r.click({ id: 'U2', action: 'close' })
  assert.deepEqual(await r.state(), ['waiting', 'user', ['Blue']])
  await r.click({ action: 'close' })
  assert.deepEqual(await r.state(), ['next', undefined, ['Blue', 'Ask for their phone number']])
})

test('a board changed meanwhile by another session is changed as it is now', async () => {
  const r = await settledAsk()
  await r.tools.board_open({ key: 'shop' }, exec('b'))
  await r.tools.board_add({ what: 'Another' }, exec('b'))
  await Promise.all([r.tools.board_update({ item: '1', set: { nextAction: 'Ship' } }, exec('b')), r.click({ action: 'reopen' }), r.tools.board_update({ item: '2', set: { status: 'now' } }, exec('b'))])
  assert.deepEqual([...await r.state(), (await r.step()).nextAction, (await r.store.read('shop')).tasks.length], ['waiting', 'user', [], 'Ship', 2])
  // A reply that comes while the agent settles the ask opens it again.
  await Promise.all([r.tool({ action: 'resolve', id: 'U1', reason: 'ok' }, exec('a')), r.click({ action: 'reply', text: 'Wait' })])
  assert.deepEqual([r.updates.get('U1').state, ...await r.state()], ['open', 'waiting', 'user', []])
  await r.tools.board_update({ item: '1', set: { status: 'done', waitingOn: null } }, exec('b'))
  r.takes(2)
  await r.tool({ action: 'resolve', id: 'U1', reason: 'ok' }, exec('a'))
  assert.deepEqual(await r.state(), ['done', undefined, ['Wait']])
})

test('the step was removed: the thread opens alone, its id goes to no other step, and put back it waits', async () => {
  const r = await settledAsk()
  const { previous } = await r.tools.board_update({ item: '1', remove: true }, exec('a'))
  await r.click({ action: 'reopen' })
  assert.equal(threadWaits(r.updates.get('U1')), true)
  assert.equal((await r.tools.board_add({ what: 'New' }, exec('a'))).task.item, '2')
  await r.tools.board_add(previous[0], exec('a'))
  assert.deepEqual(await r.state(), ['waiting', 'user', []])
  await r.click({ action: 'reply', text: 'Do not ask' })
  r.takes(2)
  await r.tool({ action: 'resolve', id: 'U1', reason: 'ok' }, exec('a'))
  assert.deepEqual(await r.state(), ['next', undefined, ['Do not ask']])
})

test('after a restart a reopened ask still holds its step, also one an older version opened again', async () => {
  const r = await settledAsk()
  const old = await readFile(r.store.file('shop'), 'utf8')
  await r.click({ action: 'reply', text: 'Do not ask' })
  let again = await rig(r.dataDir)
  assert.deepEqual([threadWaits(again.updates.get('U1')), (await again.step()).status, (await again.step()).decisions], [true, 'waiting', undefined])
  // 0.6.0-rc.12 left the step as it was.
  await writeFile(r.store.file('shop'), old)
  again = await rig(r.dataDir)
  await again.click({ action: 'reply', text: 'Really not' })
  assert.deepEqual([(await again.step()).status, (await again.step()).decisions], ['waiting', undefined])
  again.takes(1)
  await again.tool({ action: 'resolve', id: 'U1', reason: 'ok' }, exec('a'))
  assert.deepEqual((await again.step()).decisions.map((d) => d.answer), ['Really not'])
})

test('a reply in a settled ask that does not reach the agent leaves the thread and the step as they were', async () => {
  const r = await settledAsk('now')
  const was = await r.state()
  r.send = async () => { throw Object.assign(new Error('archived'), { code: 'session/archived' }) }
  assert.equal((await r.click({ action: 'reply', text: 'Do not ask' })).status, 502)
  assert.deepEqual([r.updates.get('U1').state, ...await r.state()], ['resolved', ...was])
  // Moved on while the message was under way: it stays where it was put.
  r.send = async () => { await r.tools.board_update({ item: '1', set: { status: 'done', waitingOn: null } }, exec('b')); throw new Error('gone') }
  await r.tools.board_open({ key: 'shop' }, exec('b'))
  await r.click({ action: 'reply', text: 'Do not ask' })
  assert.deepEqual(await r.state(), ['done', undefined, was[2]])
})

test('a board that cannot be read: a settled ask stays settled, an open one still takes the answer', async () => {
  const r = await settledAsk()
  await r.tool({ ...ask, title: 'Colour?' }, exec('a'))
  await writeFile(r.store.file('shop'), 'not json')
  assert.equal((await r.click({ action: 'reopen' })).status, 400)
  assert.equal(r.updates.get('U1').state, 'resolved')
  assert.equal((await r.click({ id: 'U2', action: 'reply', text: 'Blue' })).status, 200)
  assert.equal(withAgent(r.updates.get('U2')), true)
})

test('a session that cannot be reached: the thread stays with the user, says why, and Close anyway closes it', async () => {
  const r = await rig()
  await r.tool(ask, exec('a'))
  r.send = async () => { throw Object.assign(new Error('archived'), { code: 'session/archived' }) }
  for (const body of [{ action: 'reply', text: 'Redirect' }, { action: 'resolve' }]) {
    const res = await r.click(body)
    assert.equal(res.status, 502)
    const t = res.body.view.threads[0]
    assert.deepEqual([threadWaits(t), t.messages.length, t.unreachable], [true, 1, 'This conversation is archived, so its agent cannot be reached.'])
  }
  await r.click({ action: 'close' })
  const t = r.updates.get('U1')
  assert.deepEqual([t.state, t.resolvedBy, t.unreachable], ['resolved', 'user', undefined])
  assert.equal((await r.step()).status, 'next')
  assert.match(unreachableText({ code: 'session/not-found', message: 'x' }), /no longer exists/)
  // Back within reach, the note goes with the next answer.
  await r.tool(ask, exec('a'))
  await r.click({ id: 'U2', action: 'resolve' })
  r.send = async (m) => { r.sent.push(m) }
  await r.click({ id: 'U2', action: 'resolve' })
  assert.equal(r.updates.get('U2').unreachable, undefined)
})

test('news has no quick replies, command or step; a reply in it goes to the agent like any other', async () => {
  const r = await rig()
  for (const extra of [{ replies: ['ok'] }, { command: 'ls' }, { step: '1' }]) assert.equal((await r.tool({ action: 'post', title: 't', text: 'x', fyi: true, ...extra }, exec('a'))).code, 'invalid_input')
  assert.equal((await r.step()).status, 'now')
  await r.tool({ action: 'post', title: 'Built', text: 'It works.', fyi: true }, exec('a'))
  await r.click({ action: 'reply', text: 'Where?' })
  assert.equal(withAgent(r.updates.get('U1')), true)
  r.takes(1)
  assert.equal((await r.tool({ action: 'reply', id: 'U1', text: 'In dist.' }, exec('a'))).thread.fyi, true)
  assert.equal((await r.tool({ action: 'reply', id: 'U1', text: 'Ship it?', replies: ['Yes'] }, exec('a'))).thread.fyi, undefined, 'a question makes it an ask')
})

test('a second message while the agent works on the first stays with the agent when it answers the first', async () => {
  const r = await rig()
  await r.tool(ask, exec('a'))
  await r.click({ action: 'reply', text: 'Redirect' })
  r.takes(1)
  await r.click({ action: 'reply', text: 'And log it' })
  await r.tool({ action: 'reply', id: 'U1', text: 'For how long?' }, exec('a'))
  assert.equal(withAgent(r.updates.get('U1')), true)
  await r.ends(1)
  assert.equal(withAgent(r.updates.get('U1')), true, 'the next turn takes it')
})

test('files from before asks load as they are: threads the user wrote last in are on their list, a pending signal is still sent', async () => {
  const dataDir = await tempHome()
  const at = '2026-01-01T00:00:00.000Z'
  const thread = (id, more) => ({ id, sessionId: 'a', title: id, state: 'open', createdAt: at, updatedAt: at, messages: [{ from: 'agent', text: 'x', at }], ...more })
  await writeFile(dataDir + '/updates.json', JSON.stringify({ format: 'dsh-cockpit.updates', version: 1, seq: 3, unattended: { all: false, sessions: [] }, threads: [
    thread('U1', { messages: [{ from: 'agent', text: 'x', at }, { from: 'user', text: 'y', at, messageId: 'm' }] }), thread('U2', { state: 'resolved', resolvedBy: 'user', signal: 'dismissed' }), thread('U3')] }))
  const r = await rig(dataDir)
  assert.equal(threadWaits(r.updates.get('U1')), true)
  assert.match((await r.updates.takeSignals('a'))[0].content[0].text, /without answering/)
  await r.click({ id: 'U3', action: 'resolve' })
  assert.equal(r.sent.length, 1)
  assert.equal(JSON.parse(await readFile(r.updates.file, 'utf8')).version, 1)
})

test('the context: decisions on the steps in progress and next, and steps waiting with no ask as a problem', async () => {
  process.env.DSH_HOME = await tempHome()
  const { ctx, tools, contexts } = createHost()
  const fork = await load(ctx, plugin, {})
  const call = (name, args) => tools.get(name).execute(args, exec('s'))
  const text = () => contexts.get('rs-dsh:cockpit-context').text({ scope: { id: 's' } })
  await call('board_open', { key: 'k' })
  await call('board_add', { what: 'A' })
  await call('board_add', { what: 'B' })
  const file = process.env.DSH_HOME + '/data/dsh-cockpit/boards/k.json'
  const board = JSON.parse(await readFile(file, 'utf8'))
  Object.assign(board.tasks[0], { status: 'waiting', waitingOn: 'Owner' })
  board.inbox = [{ id: 'i3', text: 'Keep it\nsimple', state: 'refined', refinedInto: ['1', '2'] }]
  board.tasks[1].decisions = [{ update: 'U5', question: 'Keep old links?', answer: 'No,\nleave it' }, { update: 'U6', question: 'Colour?' }]
  await writeFile(file, JSON.stringify(board))
  assert.equal((await call('board_update', { item: '1', set: { nextAction: 'other changes to it are fine' } })).ok, true)
  assert.match(text(), /Board problems[^]*- Waiting on the user, but no open update asks for it: step 1\./)
  assert.match(text(), /The user's own words that steps came from \(Inbox items\):\n- step 2, i3: "Keep it simple"\nWhat the user decided \(limits to work within; do not ask again what is decided; board_updates read with the id has the whole thread\):\n- step 2, U5 "Keep old links\?": "No, leave it"\n- step 2, U6 "Colour\?": resolved without an answer, so the choice is yours/)
  await call('board_updates', { action: 'post', title: 'A?', text: 'x', step: '1' })
  assert.doesNotMatch(text(), /no open update/)
  await call('board_update', { item: '2', set: { status: 'done' } })
  assert.doesNotMatch(text(), /What the user decided|own words/)
  await fork.dispose()
})

// ---- What the user sees ----

/** The Updates list as elements, components expanded, without a browser. */
function draw(data, name = 'UpdatesView', props = {}) {
  const React = { createElement: (type, p, ...children) => ({ type, props: p || {}, children }), useState: (v) => [v, () => {}], useRef: () => ({}), useEffect: () => {} }
  const StateDot = ({ state }) => ({ type: 'dot', props: { state }, children: [] })
  const CommandBox = ({ command }) => ({ type: 'code', props: { command }, children: [command] })
  const ui = makeUpdates(React, { primitives: () => ({ StateDot }), whenText: () => '', chevIcon: () => null, warnIcon: () => null, CommandBox })
  const out = []
  const walk = (n) => { if (n === null || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach(walk); if (typeof n.type === 'function') return walk(n.type(n.props)); out.push(n); n.children.forEach(walk) }
  const text = (n) => (n === null || n === undefined || n === false ? '' : Array.isArray(n) ? n.map(text).join('') : typeof n !== 'object' ? String(n) : typeof n.type === 'function' ? text(n.type(n.props)) : text(n.children))
  walk(ui[name]({ data, sessionId: 'a', now: 0, act: async () => {}, ...props }))
  const card = (id) => { const from = out.findIndex((n) => n.props['data-update'] === id); const all = []; const inner = (n) => { if (n === null || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach(inner); if (typeof n.type === 'function') return inner(n.type(n.props)); all.push(n); n.children.forEach(inner) }; inner(out[from]); return { all, buttons: all.filter((n) => n.type === 'button').map(text), text: text(out[from]) } }
  return { out, card, text: out.length ? text(out[0]) : '' }
}
const t = (id, more) => ({ id, sessionId: 'a', title: 'T' + id, state: 'open', updatedAt: '2026-01-01', messages: [{ from: 'agent', text: 'x' }], ...more })

test('the list: an ask has Resolve and its command, news has Got it, an answered one a spinner and no buttons of its own', () => {
  const data = { handover: true, threads: [t('U1', { replies: ['Yes'], command: 'gh pr merge 7' }), t('U2', { fyi: true }), t('U3', { replies: ['Yes'], pending: { id: 'm' }, messages: [{ from: 'agent', text: 'x' }, { from: 'user', text: 'Marked as resolved', claim: true }] }),
    t('U4', { unreachable: 'This conversation is archived.' }), t('U5', { returned: true })] }
  const { card, out, text } = draw(data)
  assert.deepEqual(card('U1').buttons, ['Resolve', 'Yes', 'Send'])
  assert.match(card('U1').text, /gh pr merge 7/)
  assert.deepEqual(card('U2').buttons, ['Got it', 'Send'])
  assert.deepEqual(card('U3').buttons, ['Send'])
  assert.match(card('U3').text, /^U3TU3With the agent/, 'where Resolve was, in words')
  assert.ok(!out.some((n) => n.type === 'dot'), 'no spinner: the light round the card is what moves')
  assert.deepEqual(['U1', 'U2', 'U3', 'U4', 'U5'].filter((id) => card(id).all.some((n) => n.props.className === 'dshc-light')), ['U3'])
  assert.equal(card('U3').all.find((n) => n.props.className === 'dshc-light').children.length, 4, 'one spot for each colour')
  assert.deepEqual(['U1', 'U2', 'U3', 'U4', 'U5'].filter((id) => card(id).all.some((n) => n.props.className === 'dshc-glass')), ['U3'], 'no other card has the glass, so nothing moves in it')
  assert.deepEqual(['U1', 'U3'].map((id) => card(id).all[0].props).map((p) => ['data-waiting' in p && p['data-waiting'], p['data-with-agent']]), [['', undefined], [undefined, '']], 'no orange border while the agent has it')
  assert.match(card('U3').text, /You marked this as resolved/)
  assert.deepEqual(card('U4').buttons, ['Close anyway', 'Resolve', 'Send'])
  assert.match(card('U5').text, /stopped without answering/)
  assert.ok(text.indexOf('TU4') < text.indexOf('TU3') && text.indexOf('TU3') < text.indexOf('TU1'), 'between the others')
})

test('answering or resolving moves no card and no board group; only a new update, or news that becomes an ask, does', () => {
  const at = (n) => '2026-01-01T00:00:0' + n
  const threads = [t('U1', { board: 'x' }), t('U2', { board: 'y' }), t('U3', { board: 'x' }), t('U10', { board: 'z' }), t('U11', { fyi: true, board: 'y' })].map((x) => ({ ...x, updatedAt: at(1) }))
  const view = (list, hq = true) => {
    const { out } = draw({ handover: true, threads: list, boardSessions: {} }, 'UpdatesView', hq ? { sessionId: undefined, titles: {}, sessions: {} } : {})
    return [out.filter((n) => 'data-update' in n.props).map((n) => n.props['data-update']), out.filter((n) => 'data-board' in n.props).map((n) => n.props['data-board'])]
  }
  assert.deepEqual(view(threads), [['U10', 'U3', 'U1', 'U2', 'U11'], ['z', 'x', 'y']])
  assert.deepEqual(view(threads, false)[0], ['U10', 'U3', 'U2', 'U1', 'U11'])
  const said = [{ from: 'agent', text: 'x' }, { from: 'user', text: 'y' }]
  for (const id of ['U1', 'U2', 'U3', 'U10', 'U11']) {
    for (const more of [{ pending: { id: 'm' }, messages: said }, { returned: true, messages: said }, { messages: [...said, { from: 'agent', text: 'z' }] }]) {
      // The host sends the last changed first.
      const list = [{ ...threads.find((x) => x.id === id), ...more, updatedAt: at(9) }, ...threads.filter((x) => x.id !== id)]
      for (const hq of [true, false]) assert.deepEqual(view(list, hq), view(threads, hq), id + ' ' + Object.keys(more)[0])
    }
  }
  assert.equal(view([...threads, t('U12')], false)[0][0], 'U12')
})

test('a card with the agent is counted nowhere as waiting for the user', () => {
  const data = { handover: true, boardSessions: {}, threads: [t('U1', { board: 'x' }), t('U2', { board: 'x', pending: { id: 'm' } }), t('U3', { board: 'y', pending: { id: 'n' } })] }
  const { out, text } = draw(data, 'UpdatesView', { sessionId: undefined, titles: {}, sessions: {} })
  assert.deepEqual(out.filter((n) => 'data-open-updates' in n.props).map((n) => n.children[0]), [1], 'y has none, x has one')
  assert.doesNotMatch(text, /Nothing needs you/)
  assert.match(draw(data, 'TopBar', { tab: 'tasks' }).text, /^TasksUpdates1Inbox/)
  assert.equal(draw(data, 'UpdatesStrip').text, 'Needs you: TU1Updates ›')
})

test('the light stays where it is on the edge when its card changes size', () => {
  const before = globalThis.ResizeObserver
  let resized
  globalThis.ResizeObserver = class { constructor(fn) { resized = fn } observe() {} disconnect() {} }
  try {
    // The middle of the light: where it is on a w by h card, from the top left corner clockwise.
    const place = (s, w, h) => (s < w ? ['top', s] : s < w + h ? ['right', s - w] : s < 2 * w + h ? ['bottom', 2 * w + h - s] : ['left', 2 * (w + h) - s])
    for (const [progress, edge] of [[0.1, 'top'], [0.4, 'right'], [0.6, 'bottom'], [0.85, 'left'], [0.99, 'left']]) {
      for (const height of [150, 500]) {
        const el = { offsetWidth: 600, offsetHeight: 300, getAnimations: () => [light, other] }
        const timed = (animationName, currentTime) => ({ animationName, currentTime, effect: { getComputedTiming: () => ({ duration: 6000, progress: (light.currentTime / 6000) % 1 }) } })
        const light = timed('dshc-light', progress * 6000)
        const other = timed('dshc-drift', 5)
        const stop = holdLight(el)
        const at = (h) => place(((light.currentTime / 6000) % 1) * 2 * (600 + h), 600, h)
        const was = at(300)
        assert.equal(was[0], edge)
        el.offsetHeight = height
        resized()
        // The same place along its edge, unless the card is now too short to have it.
        if (edge === 'top' || edge === 'bottom' || was[1] < height) assert.deepEqual([at(height)[0], Math.round(at(height)[1])], [edge, Math.round(was[1])], edge + ' ' + height)
        assert.ok(light.currentTime >= 0)
        assert.equal(other.currentTime, 5, 'the breathing goes on')
        stop()
      }
    }
  } finally { globalThis.ResizeObserver = before }
})

test('a count of updates is orange only when one of them asks for something, and says so in words', () => {
  const news = (id, more) => t(id, { fyi: true, board: 'x', ...more })
  const counts = (threads, name, props) => draw({ handover: true, boardSessions: {}, threads }, name, props).out.filter((n) => 'data-open-updates' in n.props).map((n) => [n.children[0], n.props.className, n.props.title])
  const everywhere = (threads) => [counts(threads, 'TopBar', { tab: 'tasks' }), counts(threads, 'UpdatesView', { sessionId: undefined, titles: {}, sessions: {} })]
  const cases = [
    [[news('U1'), news('U2')], [2, 'dshc-n dshc-nq', '2 open, only news']],
    [[news('U1'), t('U2', { board: 'x' })], [2, 'dshc-n', '2 open, 1 needs you']],
    [[t('U1', { board: 'x' }), t('U2', { board: 'x' })], [2, 'dshc-n', '2 open, 2 need you']],
    [[news('U1'), t('U2', { board: 'x', pending: { id: 'm' } })], [1, 'dshc-n dshc-nq', '1 open, only news']],
  ]
  for (const [threads, want] of cases) assert.deepEqual(everywhere(threads), [[want], [want]], want[2])
  assert.deepEqual(everywhere([t('U2', { board: 'x', pending: { id: 'm' } })]), [[], []])
})

test('the tabs: Updates counts in orange, Inbox its open items in grey', () => {
  const { out, text } = draw({ handover: true, threads: [t('U1')] }, 'TopBar', { tab: 'tasks', setTab: () => {}, items: 2 })
  assert.match(text, /^TasksUpdates1Inbox2/)
  const count = (key) => out.find((n) => key in n.props).props.className
  assert.deepEqual([count('data-open-updates'), count('data-open-items')], ['dshc-n', 'dshc-n dshc-nq'])
  assert.doesNotMatch(draw({ threads: [] }, 'TopBar', { tab: 'tasks', items: 0 }).text, /\d/)
})

test('the strip names what needs the user from open asks only; an older host\'s answer still draws', () => {
  const strip = (threads, more) => { const opened = []; const d = draw({ threads, ...more }, 'UpdatesStrip', { open: (id) => opened.push(id) }); d.out.find((n) => n.props.role === 'button')?.props.onClick(); return [d.text, opened] }
  assert.deepEqual(strip([t('U1'), t('U2', { fyi: true })]), ['Needs you: TU1Updates ›', ['U1']])
  assert.equal(strip([t('U1'), t('U3')])[0], '2 updates need youUpdates ›')
  assert.equal(strip([t('U2', { fyi: true }), t('U4', { pending: {} })])[0], '1 open updateUpdates ›')
  assert.equal(strip([t('U4', { pending: {} })])[0], '')
  assert.equal(strip([t('U1')], { unattended: true })[0], 'Unattended · Needs you: TU1Updates ›')
  assert.equal(strip([], { unattended: true })[0], 'Unattended: the agent\'s news and questions go to Updates' + 'Updates ›')
  const old = readView({ threads: [t('U1', { messages: [{ from: 'agent', text: 'x' }, { from: 'user', text: 'y' }] }), t('U2')] })
  assert.deepEqual(old.threads.map(withAgent), [true, false])
  assert.doesNotThrow(() => draw(old))
  assert.equal(readView(undefined), undefined)
  assert.equal(boardAsks(undefined, 'k').size, 0)
})
