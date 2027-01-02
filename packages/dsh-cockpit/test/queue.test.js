// What the user does on an update goes through DSH's own queue, and the card follows it.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createAsks } from '../lib/asks.js'
import { createHand, createRelay } from '../lib/relay.js'
import { createUpdatesHandler } from '../lib/route.js'
import { createStore } from '../lib/store.js'
import { createBoardTools } from '../lib/tools.js'
import { claimMessage, createUpdates, createUpdatesTool, replyPrompt, replyWords, runMessage, updatesContext } from '../lib/updates.js'
import { createHost } from './cordis-host.mjs'
import { queueLine, queueRule } from '../client/src/updates.js'
import { draw } from './draw.mjs'
import { exec, tempHome, written } from './helpers.mjs'

/** An agent with DSH's inbox rules (dsh-agent-loop 0.3.0-rc.5): a turn takes all of next-step and one of next-turn. */
function createAgent(ctx, id, { queue = [], settle } = {}) {
  const emit = (name, payload) => ctx.emit(name, { agent, ...payload })
  const lists = { nextTurn: [...queue], nextStep: [] }
  const where = (mid) => ['nextTurn', 'nextStep'].find((k) => lists[k].some((m) => m.id === mid))
  const put = (key, at, message) => { lists[key].splice(at, 0, message); emit('agent/inbox/inserted', { message }) }
  const agent = {
    turn: 0, status: 'idle', session: { id },
    inbox: {
      get nextTurn() { return [...lists.nextTurn] }, get nextStep() { return [...lists.nextStep] },
      remove(mid) { const k = where(mid); if (!k) return false; const [message] = lists[k].splice(lists[k].findIndex((m) => m.id === mid), 1); emit('agent/inbox/discarded', { message }); return true },
      replace(mid, next) { const k = where(mid); if (!k) return false; const i = lists[k].findIndex((m) => m.id === mid); const [message] = lists[k].splice(i, 1); emit('agent/inbox/discarded', { message }); put(k, i, next); return true },
    },
    followup(message) { put('nextTurn', Infinity, message); agent.wake() },
    steer(message) { put('nextStep', Infinity, message); agent.wake() },
    claim(turnToo) { const got = [...lists.nextStep.splice(0), ...(turnToo ? lists.nextTurn.splice(0, 1) : [])]; for (const message of got) emit('agent/inbox/claimed', { message, turn: agent.turn }); return got },
    wake() { if (agent.status === 'idle') { agent.status = 'running'; agent.begin() } },
    begin() { agent.turn += 1; agent.got = agent.claim(true) },
    step() { agent.got = agent.claim(false); return agent.got },
    async end() {
      ctx.emit('session/event', agent.session, { type: 'turn/end', data: { turn: agent.turn } })
      if (lists.nextTurn.length || lists.nextStep.length) agent.begin()
      else { agent.status = 'idle'; emit('agent/status', { status: 'idle' }) }
      await settle()
    },
    /** The Stop button: the queue stays and waits for the next message. unread: before the turn's first step. */
    async stop(unread) {
      if (unread) { lists.nextTurn.unshift(...agent.got); for (const message of agent.got) emit('agent/inbox/inserted', { message }) }
      ctx.emit('session/event', agent.session, { type: 'turn/end', data: { turn: agent.turn } })
      agent.status = 'idle'
      emit('agent/status', { status: 'idle' })
      await settle()
    },
  }
  return agent
}

async function rig(dataDir, { loaded = true, queue } = {}) {
  dataDir ??= await tempHome()
  const { ctx } = createHost()
  const updates = createUpdates({ dataDir }), store = createStore({ dataDir }), asks = createAsks({ updates, store })
  const r = { ctx, dataDir, updates, store, tool: createUpdatesTool(updates, asks), tools: createBoardTools({ store, asked: asks.asked, named: asks.named, decided: updates.decided }) }
  r.settle = () => written(updates)
  let n = 0
  const load = () => { r.agent ??= createAgent(ctx, 'a', { queue, settle: r.settle }); return r.agent }
  const deliver = createRelay(ctx, { updates, agentOf: () => r.agent, warn: (m) => { throw new Error(m) },
    resolve: async () => { if (r.gone) throw r.gone; if (!r.agent) { load(); ctx.emit('agent/created', { agent: r.agent }) } return r.agent },
    send: async ({ messageId, text, message }) => { load().followup(message ?? { id: 'dsh-' + (n += 1), role: 'user', content: [{ type: 'text', text }], source: { kind: 'user', rpcId: messageId } }) } })
  if (loaded) load()
  r.load = async () => { load(); ctx.emit('agent/created', { agent: r.agent }); await r.settle() }
  const handler = createUpdatesHandler({ updates, asks, deliver })
  r.click = async (id, body) => { const res = await handler(new Request('http://x/', { method: 'POST', body: JSON.stringify({ sessionId: 'a', id, ...body }) })); await r.settle(); return { status: res.status, body: await res.json() } }
  r.card = async (id = 'U1') => (await (await handler(new Request('http://x/?sessionId=a'))).json()).threads.find((t) => t.id === id)
  r.state = async (id) => { const t = await r.card(id); return t.state !== 'open' ? t.state : t.queued ? 'queued, ' + t.queued : t.pending ? 'with the agent' : t.unsent ? 'not sent' : t.returned ? 'returned' : 'yours' }
  r.texts = () => r.agent.got.map((m) => m.content[0].text)
  r.hand = createHand({ asks, deliver })
  await r.tools.board_open({ key: 'shop' }, exec('a'))
  if (!(await store.read('shop')).tasks.length) for (const what of ['Links', 'Filters', 'Help']) await r.tools.board_add({ what, status: 'now' }, exec('a'))
  return r
}
const post = (r, step) => r.tool({ action: 'post', title: 'Question ' + step, text: 'x', step, replies: ['Yes', 'No'] }, exec('a'))
const working = async () => { const r = await rig(); for (const s of ['1', '2', '3']) await post(r, s); r.agent.wake(); return r }

test('an idle agent starts at once; a working one takes each answer as a turn of its own, in order', async () => {
  const idle = await rig()
  await post(idle, '1')
  await idle.click('U1', { action: 'reply', text: 'Yes' })
  assert.deepEqual([await idle.state('U1'), idle.agent.turn, idle.agent.got.length], ['with the agent', 1, 1])

  const r = await working()
  await r.click('U1', { action: 'reply', text: 'Yes' })
  await r.click('U2', { action: 'resolve' })
  await r.updates.runStart('U3', { id: 'r', command: 'ls', cwd: '/w', state: 'running', send: { worked: false, failed: false } }, () => {})
  await r.updates.runEnd('U3', 'r', { state: 'worked', code: 0 })
  await r.hand('U3', (id) => r.updates.userRan('U3', id), (t, id) => runMessage(t, id))
  for (const id of ['U1', 'U2', 'U3']) assert.equal(await r.state(id), 'queued, working', id)
  assert.match(updatesContext(r.updates, 'a'), /U1 [^\n]*the user has answered; you get it in your next turn, so leave the thread until then/)
  assert.match((await r.tool({ action: 'resolve', id: 'U1', reason: 'x' }, exec('a'))).message, /comes to you in your next turn/)
  assert.deepEqual(r.agent.step(), [], 'nothing comes into the running turn')
  for (const [id, text] of [['U1', /My reply to update U1/], ['U2', /says update U2/], ['U3', /ran the command of update U3/]]) {
    await r.agent.end()
    assert.equal(r.texts().length, 1)
    assert.match(r.texts()[0], text)
    assert.equal(await r.state(id), 'with the agent')
    assert.match(updatesContext(r.updates, 'a'), new RegExp(id + ' [^\\n]*before this turn ends'))
    assert.equal((await r.tool({ action: 'resolve', id, reason: 'Done' }, exec('a'))).ok, true)
  }
  await r.agent.end()
  assert.equal(r.agent.status, 'idle')
})

test('a turn that took an answer and did not settle it gives back that one, not the next in the queue', async () => {
  const r = await working()
  await r.click('U1', { action: 'reply', text: 'Yes' })
  await r.click('U2', { action: 'reply', text: 'No' })
  await r.agent.end()
  await r.agent.end()
  assert.deepEqual([await r.state('U1'), await r.state('U2')], ['returned', 'with the agent'])
})

test('Send now puts an answer into the running turn; a second click changes nothing', async () => {
  const r = await working()
  await r.click('U1', { action: 'reply', text: 'Yes' })
  await r.click('U2', { action: 'reply', text: 'No' })
  await r.click('U2', { action: 'sendNow' })
  assert.deepEqual([await r.state('U1'), await r.state('U2')], ['queued, working', 'with the agent'])
  assert.equal((await r.click('U2', { action: 'sendNow' })).status, 200)
  assert.deepEqual(r.agent.inbox.nextStep.length, 1)
  r.agent.step()
  assert.match(r.texts()[0], /update U2/)
  assert.equal((await r.tool({ action: 'resolve', id: 'U2', reason: 'ok' }, exec('a'))).ok, true)
  // The same from DSH's own list.
  const [row] = r.agent.inbox.nextTurn
  r.agent.inbox.remove(row.id)
  r.agent.steer(row)
  await r.settle()
  assert.equal(await r.state('U1'), 'with the agent')
})

test('a second message in a queued thread comes along with the first, and neither is lost or settled early', async () => {
  const r = await working()
  await r.click('U1', { action: 'reply', text: 'Yes' })
  await r.click('U2', { action: 'reply', text: 'Other' })
  await r.click('U1', { action: 'reply', text: 'But only for a year' })
  await r.agent.end()
  assert.deepEqual(r.texts().map(replyWords), ['Yes'])
  await r.settle()
  assert.match((await r.tool({ action: 'resolve', id: 'U1', reason: 'x' }, exec('a'))).message, /have not read it yet/)
  assert.deepEqual(r.agent.step().map((m) => replyWords(m.content[0].text)), ['But only for a year'])
  assert.equal(await r.state('U1'), 'with the agent')
  await r.tool({ action: 'resolve', id: 'U1', reason: 'ok', keep: [1, 2] }, exec('a'))
  assert.deepEqual((await r.store.read('shop')).tasks[0].decisions.map((d) => d.answer), ['Yes', 'But only for a year'])
  assert.equal(await r.state('U2'), 'queued, working')
  // One that comes while the agent works on the first waits for its own turn.
  await r.agent.end()
  await r.click('U2', { action: 'reply', text: 'Wait, no' })
  assert.equal(await r.state('U2'), 'queued, working')
  await r.agent.end()
  assert.deepEqual([r.texts().map(replyWords), await r.state('U2')], [['Wait, no'], 'with the agent'])
})

test('removed from the queue: the agent never got it, the words stay, and the thread is the user\'s again', async () => {
  const r = await working()
  await r.click('U1', { action: 'reply', text: 'Yes' })
  await r.click('U1', { action: 'reply', text: 'And soon' })
  r.agent.inbox.remove(r.agent.inbox.nextTurn[1].id)
  await r.settle()
  assert.equal(await r.state('U1'), 'queued, working', 'the first is still on its way')
  r.agent.inbox.remove(r.agent.inbox.nextTurn[0].id)
  await r.settle()
  const t = await r.card('U1')
  assert.deepEqual([await r.state('U1'), t.messages.slice(1).map((m) => [m.text, m.unsent])], ['not sent', [['Yes', true], ['And soon', true]]])
  assert.match(updatesContext(r.updates, 'a'), /U1 [^\n]*waiting for the user; do not ask again/)
  assert.equal((await r.store.read('shop')).tasks[0].status, 'waiting')
  await r.click('U1', { action: 'reply', text: 'No' })
  await r.agent.end()
  await r.tool({ action: 'resolve', id: 'U1', reason: 'ok' }, exec('a'))
  assert.deepEqual((await r.store.read('shop')).tasks[0].decisions.map((d) => d.answer), ['No'], 'only what the agent got')
})

test('edited in the queue: the card and the decision are what the agent reads', async () => {
  const r = await working()
  await r.click('U1', { action: 'reply', text: 'Yes' })
  const edit = async (text) => { const m = r.agent.inbox.nextTurn[0]; r.agent.inbox.replace(m.id, { ...m, content: [{ type: 'text', text }] }); await r.settle() }
  await edit(r.agent.inbox.nextTurn[0].content[0].text.replace('\n\nYes\n\n', '\n\nYes, but later\n\n'))
  assert.deepEqual([(await r.card('U1')).messages[1].text, await r.state('U1')], ['Yes, but later', 'queued, working'])
  await edit('Just no')
  assert.equal((await r.card('U1')).messages[1].text, 'Just no')
  const t = { id: 'U1', title: 'T "x" (y)', messages: [], step: '1' }
  assert.equal(replyWords(replyPrompt(t, 'one\n\n(two)')), 'one\n\n(two)')
})

test('Stop keeps the queue: the card says the agent is stopped, and Send now starts it', async () => {
  const r = await working()
  await r.click('U1', { action: 'reply', text: 'Yes' })
  await r.click('U1', { action: 'reply', text: 'Soon' })
  await r.click('U2', { action: 'reply', text: 'No' })
  await r.agent.stop()
  assert.deepEqual([await r.state('U1'), await r.state('U2')], ['queued, stopped', 'queued, stopped'])
  await r.click('U1', { action: 'sendNow' })
  const all = [...r.agent.got, ...r.agent.step(), ...r.agent.step()].map((m) => replyWords(m.content[0].text))
  assert.deepEqual([all.filter((x) => x === 'Yes').length, all.filter((x) => x === 'Soon').length], [1, 1], 'each once')
  assert.equal(await r.state('U1'), 'with the agent')
  // Stopped in the moment it was taken: DSH puts it back.
  const early = await working()
  await early.click('U1', { action: 'reply', text: 'Yes' })
  await early.agent.end()
  assert.equal(await early.state('U1'), 'with the agent')
  await early.agent.stop(true)
  assert.equal(await early.state('U1'), 'queued, stopped')
  early.agent.wake()
  assert.equal(await early.state('U1'), 'with the agent')
})

test('a restart: what waited is still queued, what the agent had is the user\'s again, and a lost one comes back', async () => {
  const r = await working()
  await r.click('U1', { action: 'reply', text: 'Yes' })
  await r.agent.end()
  await r.click('U2', { action: 'reply', text: 'No' })
  await r.click('U3', { action: 'reply', text: 'Never stored' })
  const queue = r.agent.inbox.nextTurn.slice(0, 1)
  const again = await rig(r.dataDir, { loaded: false, queue })
  assert.deepEqual([await again.state('U1'), await again.state('U2'), await again.state('U3')], ['returned', 'queued, stopped', 'queued, stopped'])
  await again.load()
  assert.deepEqual([await again.state('U2'), await again.state('U3')], ['queued, stopped', 'returned'])
  const other = await rig(r.dataDir, { loaded: false, queue })
  await other.click('U2', { action: 'sendNow' })
  assert.deepEqual([await other.state('U2'), other.texts().map(replyWords)], ['with the agent', ['No']])
})

test('stopped between two messages of an update: the one the agent never read is still queued', async () => {
  const r = await working()
  await r.click('U1', { action: 'reply', text: 'Yes' })
  await r.click('U1', { action: 'reply', text: 'Soon' })
  const [, second] = r.agent.inbox.nextTurn
  r.agent.inbox.remove(second.id)
  r.agent.steer(second)
  await r.settle()
  r.agent.step()
  await r.settle()
  await r.agent.stop()
  assert.equal(await r.state('U1'), 'queued, stopped')
  assert.match((await r.tool({ action: 'resolve', id: 'U1', reason: 'x' }, exec('a'))).message, /have not read it yet/)
})

test('Send now for a conversation that is gone gives the update back and says why', async () => {
  const r = await working()
  await r.click('U1', { action: 'reply', text: 'Yes' })
  const again = await rig(r.dataDir, { loaded: false })
  again.gone = Object.assign(new Error('x'), { code: 'session/not-found' })
  const out = await again.click('U1', { action: 'sendNow' })
  assert.deepEqual([out.status, out.body.error, await again.state('U1')], [502, 'This conversation no longer exists, so its agent cannot be reached.', 'returned'])
})

test('an answer that wakes a stored session is not taken for a lost one', async () => {
  const r = await rig()
  await post(r, '1')
  const again = await rig(r.dataDir, { loaded: false })
  await again.click('U1', { action: 'reply', text: 'Yes' })
  assert.equal(await again.state('U1'), 'with the agent')
})

// ---- The card ----

const thread = (more) => ({ id: 'U1', sessionId: 'a', title: 'T', state: 'open', board: 'b', step: '1', updatedAt: '2026', messages: [{ from: 'agent', text: 'x' }, { from: 'user', text: 'Yes', messageId: 'm' }], ...more })
const see = (t, props) => draw({ handover: true, threads: [t] }, 'UpdatesView', props)

test('a queued card is still: no glass and no light, no orange, and Send now', async () => {
  const said = []
  const d = see(thread({ pending: { id: 'm', queued: true }, queued: 'working' }), { act: async (a) => { said.push(a) } })
  const card = d.out.find((n) => n.props.className === 'dshc-up')
  assert.deepEqual(['data-with-agent', 'data-waiting', 'data-queued'].map((k) => card.props[k]), [undefined, undefined, ''])
  assert.equal(d.out.filter((n) => /dshc-glass|dshc-light/.test(n.props.className ?? '')).length, 0)
  assert.match(d.text, /QueuedSend now/)
  assert.doesNotMatch(d.text, /Resolve|With the agent|not working/)
  await d.out.find((n) => n.type === 'button' && d.textOf(n) === 'Send now').props.onClick()
  assert.deepEqual(said, [{ action: 'sendNow', id: 'U1' }])
  assert.match(see(thread({ pending: { id: 'm', queued: true }, queued: 'stopped' })).text, /The agent is not working now\. It takes this after your next message/)
  const back = see(thread({ unsent: true, messages: [{ from: 'agent', text: 'x' }, { from: 'user', text: 'Yes', unsent: true }] }))
  assert.match(back.text, /Resolve[^]*YesNot sent[^]*The agent did not get this: it was taken out of the queue\. That also happens when DSH restarts/)
})

test('in DSH\'s list of queued messages each is one plain line, and other texts stay as they are', () => {
  const t = { id: 'U5', title: 'Merge "it" (now)?', messages: [], step: '1', run: { command: 'ls', cwd: '/w', state: 'failed', code: 2, send: {} } }
  assert.equal(queueLine(replyPrompt(t, 'Yes\nplease')), 'Reply to U5: Yes\nplease')
  assert.equal(queueLine(claimMessage(t, 'm').content[0].text), 'Resolve U5 · Merge "it" (now)?')
  const ran = (run) => queueLine(runMessage({ ...t, run: { ...t.run, ...run } }, 'm').content[0].text)
  assert.equal(ran({}), 'You ran the command of U5: it failed with exit code 2 · Merge "it" (now)?')
  assert.equal(ran({ state: 'stopped' }), 'You ran the command of U5: it was stopped by you before it ended · Merge "it" (now)?')
  assert.deepEqual(['My reply to you', '<system-reminder>\nx\n</system-reminder>'].map(queueLine), [null, null])
  const text = replyPrompt(t, 'Yes')
  assert.deepEqual([queueRule.match(text, 0).end, queueRule.match(text, 3), queueRule.match('hello', 0)], [text.length, undefined, undefined])
})
