// HQ: every board by project, its ideas, Refine in a new session, and the
// sessions that wait for an approval.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ideaAge, parseRefine } from '../client/src/hq.js'
import { createHq, dshSessions, projectNames, projectOf, refinePrompt, refineTitle, sessionMention, UNDO_MS } from '../lib/hq.js'
import { createUpdatesHandler } from '../lib/route.js'
import { createStore } from '../lib/store.js'
import { createBoardTools } from '../lib/tools.js'
import { createUpdates, createUpdatesTool } from '../lib/updates.js'
import { createAsks } from '../lib/asks.js'
import { draw } from './draw.mjs'
import { exec, tempHome } from './helpers.mjs'

/** HQ over real files, with a stand-in for DSH's sessions. folders: session id -> where it works. */
async function rig({ dataDir, folders = {} } = {}) {
  dataDir ??= await tempHome()
  const root = join(dataDir, 'work')
  const store = createStore({ dataDir })
  let time = Date.UTC(2026, 0, 1)
  const updates = createUpdates({ dataDir, now: () => new Date(time).toISOString() })
  const asks = createAsks({ updates, store })
  const r = { dataDir, root, store, updates, folders, pending: [], made: [], sent: [], names: [], unreadable: new Set(), archived: new Set(), titles: {}, clock: Date.now(), at: (t) => { time = t } }
  r.tools = createBoardTools({ store, asked: asks.asked, named: asks.named, decided: updates.decided })
  r.tool = createUpdatesTool(updates, asks)
  r.sessions = {
    canStart: () => true,
    create: async (path) => { const id = 'new' + (r.made.length + 1); r.made.push(path); folders[id] = path; return id },
    prompt: async (id, text) => { r.sent.push([id, text, await store.readBinding(id)]) },
    rename: async (id, title) => { r.names.push([id, title]) },
    reference: async (id) => (id in folders && !r.unreadable.has(id) ? r.titles[id] ?? 'Session ' + id : undefined),
  }
  const session = async (id) => { if (r.broken) throw new Error('not ready'); const f = folders[id]; return f && (typeof f === 'string' ? { cwd: f } : f) }
  r.open = () => { r.hq = createHq({ store, updates, session, alive: async (id) => id in folders && !r.archived.has(id), pending: () => r.pending, sessions: r.sessions, clock: () => r.clock }) }
  r.open()
  const handler = (req) => createUpdatesHandler({ updates, asks, hq: r.hq, bindings: () => store.readBindings() })(req)
  r.view = async (q = '') => (await handler(new Request('http://x/api/dsh-cockpit/updates' + q))).json()
  r.click = async (body) => { const res = await handler(new Request('http://x/', { method: 'POST', body: JSON.stringify({ sessionId: '', ...body }) })); return { status: res.status, body: await res.json() } }
  r.board = async (session, key, ...ideas) => { await r.tools.board_open({ key }, exec(session)); for (const text of ideas) await r.tools.board_inbox({ action: 'add', ...(typeof text === 'string' ? { text } : text) }, exec(session)) }
  return r
}
const repo = async (dir) => { await mkdir(join(dir, '.git'), { recursive: true }); return dir }
async function worktree(main, dir) {
  await mkdir(join(main, '.git', 'worktrees', 'w'), { recursive: true })
  await mkdir(join(dir, 'src'), { recursive: true })
  await writeFile(join(dir, '.git'), 'gitdir: ' + join(main, '.git', 'worktrees', 'w') + '\n')
  return dir
}

// ---- Projects ----

test('a project is the main repository, for a worktree too, or the folder itself', async () => {
  const root = await tempHome()
  const main = await repo(join(root, 'shop'))
  await mkdir(join(main, 'src'), { recursive: true })
  const apart = await worktree(main, join(root, 'elsewhere', 'shop-w'))
  assert.deepEqual([await projectOf(main), await projectOf(join(main, 'src')), await projectOf(apart), await projectOf(join(apart, 'src'))], [main, main, main, main])
  await worktree(main, join(main, '.worktrees', 'a'))
  assert.equal(await projectOf(join(main, '.worktrees', 'a')), main)
  await rm(join(main, '.worktrees'), { recursive: true })
  assert.equal(await projectOf(join(main, '.worktrees', 'a')), main, 'a deleted worktree inside the repository')
  await mkdir(join(root, 'plain'), { recursive: true })
  assert.equal(await projectOf(join(root, 'plain')), join(root, 'plain'))
  // A submodule is a repository of its own.
  await mkdir(join(main, 'lib'), { recursive: true })
  await writeFile(join(main, 'lib', '.git'), 'gitdir: ../.git/modules/lib\n')
  assert.equal(await projectOf(join(main, 'lib')), join(main, 'lib'))
})

test('two folders with one short name are told apart', () => {
  assert.deepEqual([...projectNames(['/a/shop', '/b/shop', '/b/docs']).values()], ['a/shop', 'b/shop', 'docs'])
  assert.deepEqual([...projectNames(['/x/a/shop', '/y/a/shop']).values()], ['x/a/shop', 'y/a/shop'])
})

test('a board keeps its project: saved once, without a new revision, and there after its worktree and session are gone', async () => {
  const r = await rig()
  const main = await repo(join(r.root, 'shop'))
  r.folders.a = await worktree(main, join(r.root, 'w'))
  await r.board('a', 'x', 'An idea')
  const before = await r.store.read('x')
  assert.deepEqual((await r.view()).hq.projects.map((p) => [p.id, p.name]), [[main, 'shop']])
  await r.hq.settled()
  const after = await r.store.read('x')
  assert.deepEqual([after.project, after.revision, after.updatedAt, after.updatedBy], [main, before.revision, before.updatedAt, before.updatedBy])
  await rm(r.folders.a, { recursive: true })
  delete r.folders.a
  await rm(join(r.dataDir, 'sessions'), { recursive: true })
  r.open()
  assert.equal((await r.view()).hq.boards[0].project, main)
})

test('a board nobody can place stays listed; it is placed once DSH can say where its session works', async () => {
  const r = await rig()
  await r.board('a', 'x', 'An idea')
  r.broken = true
  assert.deepEqual((await r.view()).hq.projects.map((p) => p.name), ['No project'])
  r.broken = false
  r.folders.a = await repo(join(r.root, 'shop'))
  assert.deepEqual((await r.view()).hq.projects.map((p) => p.name), ['shop'])
  assert.match((await r.click({ action: 'refine', board: 'nope', item: 'i1' })).body.error, /no longer on the board/)
})

test('projects and boards: what an agent wrote or an idea added last comes first; answers and board changes move nothing', async () => {
  const r = await rig()
  const day = (n) => Date.UTC(2100, 0, n)
  for (const [s, p] of [['a', 'one'], ['b', 'one'], ['c', 'two']]) r.folders[s] = await repo(join(r.root, p))
  await r.board('a', 'x', 'Idea')
  await r.board('b', 'y', 'Idea')
  await r.board('c', 'z', 'Idea')
  const post = (s, at) => { r.at(day(at)); return r.tool({ action: 'post', title: 'T', text: 'x' }, exec(s)) }
  await post('a', 1)
  await post('b', 2)
  await post('c', 3)
  const order = async () => { const { hq } = await r.view(); return [hq.projects.map((p) => p.name).join(), hq.boards.map((b) => b.key).join()] }
  assert.deepEqual(await order(), ['two,one', 'z,y,x'])
  r.at(day(9))
  await r.updates.userReply('U1', 'Yes', 'm1')
  await r.tools.board_add({ what: 'A step' }, exec('a'))
  await r.tools.board_inbox({ action: 'update', id: 'i1', note: 'n' }, exec('a'))
  assert.deepEqual(await order(), ['two,one', 'z,y,x'])
  await post('a', 10)
  assert.deepEqual(await order(), ['one,two', 'x,z,y'])
})

test('a board file is read again only when it changed, and a broken one is left out', async () => {
  const r = await rig()
  r.folders.a = await repo(join(r.root, 'shop'))
  await r.board('a', 'x', 'First')
  await r.view()
  await r.hq.settled()
  const { utimes } = await import('node:fs/promises')
  const file = r.store.file('x')
  await utimes(file, 1e9, 1e9)
  await r.view()
  const keys = async () => (await r.view()).hq.boards.map((b) => b.key + ':' + b.items.length).join()
  // The same size and time: not read.
  await writeFile(file, (await readFile(file, 'utf8')).replace('"First"', '"Other"'))
  await utimes(file, 1e9, 1e9)
  assert.equal((await r.view()).hq.boards[0].items[0].text, 'First')
  await r.tools.board_inbox({ action: 'add', text: 'Second' }, exec('a'))
  assert.equal(await keys(), 'x:2')
  await writeFile(file, 'not json')
  assert.equal(await keys(), '')
  await rm(file)
  assert.equal(await keys(), '')
})

// ---- Ideas ----

test('an idea keeps the session it was noted in; done steps are counted without their parents', async () => {
  const r = await rig()
  r.folders.a = await repo(join(r.root, 'shop'))
  await r.board('a', 'x', { text: 'Remember filters', note: 'While testing' })
  assert.equal((await r.store.read('x')).inbox[0].sessionId, 'a')
  await r.tools.board_add({ what: 'Parent', status: 'now' }, exec('a'))
  for (const status of ['done', 'done', 'dropped']) await r.tools.board_add({ what: 'x', status, parent: '1' }, exec('a'))
  const [b] = (await r.view()).hq.boards
  assert.deepEqual([b.done, b.total, b.items[0].text, b.items[0].note, b.sessions], [2, 2, 'Remember filters', 'While testing', ['a']])
  assert.equal((await r.view('?sessionId=a')).hq, undefined, 'a session\'s own tab does not read every board')
})

test('Drop and Undo change the board as the tool does; a dropped idea leaves HQ after a moment', async () => {
  const r = await rig()
  r.folders.a = await repo(join(r.root, 'shop'))
  await r.board('a', 'x', 'One', 'Two')
  const { body } = await r.click({ action: 'drop', board: 'x', item: 'i1' })
  const item = (v, id = 'i1') => v.hq.boards[0].items.find((i) => i.id === id)
  assert.ok(item(body).dropped)
  assert.equal(item(body, 'i2').dropped, undefined)
  assert.equal((await r.store.read('x')).inbox[0].state, 'dropped')
  await r.click({ action: 'undrop', board: 'x', item: 'i1' })
  assert.equal((await r.store.read('x')).inbox[0].state, 'open')
  await r.click({ action: 'drop', board: 'x', item: 'i1' })
  r.clock = Date.now() + UNDO_MS + 1000
  assert.equal(item(await r.view()), undefined)
  assert.equal((await r.click({ action: 'drop', board: 'x', item: 'i9' })).status, 400)
  await r.tools.board_add({ what: 'Two', refines: ['i2'] }, exec('a'))
  await r.click({ action: 'drop', board: 'x', item: 'i2' })
  assert.equal((await r.store.read('x')).inbox[1].state, 'refined', 'refined meanwhile: it stays so')
})

// ---- Refine in new session ----

test('refine: one session in the project, bound before its message, named, with the idea and the conversation it came from', async () => {
  const r = await rig()
  const shop = r.folders.a = await repo(join(r.root, 'shop'))
  r.folders.b = shop
  r.titles.a = 'Search ] filters'
  await r.board('a', 'x', { text: 'Remember the last filters\n\nbut not the price', note: 'While testing' })
  await r.board('b', 'x')
  const [one, two] = await Promise.all([1, 2].map(() => r.click({ action: 'refine', board: 'x', item: 'i1', conversations: ['b', 'a'] })))
  assert.deepEqual([one.body, two.body, r.made], [{ sessionId: 'new1' }, { sessionId: 'new1' }, [shop]], 'a double click makes one')
  const [[id, text, bound]] = r.sent
  assert.deepEqual([id, bound, r.names], ['new1', 'x', [['new1', 'Refine: Remember the last filters but not the price']]])
  assert.ok(text.includes(sessionMention('a', 'Search ] filters') + ', where the idea was noted'))
  const card = parseRefine(text)
  assert.deepEqual([card.id, card.board, card.text, card.note], ['i1', 'x', 'Remember the last filters\n\nbut not the price', 'While testing'])
  assert.deepEqual(card.rows.map((x) => x[0]), ['Board', 'Conversation', 'Task'])
  assert.match(card.rows[1][1], /^@Search \] filters, where/)
  assert.match(card.rows[2][1], /cockpit-refine/)
  // DSH writes the plain name once it has attached the copy.
  assert.equal(parseRefine(text.replace(/@\[.*?\]\(dsh-session:[^)]*\)/, '@Search')).rows[1][1].startsWith('@Search, where'), true)
  assert.equal(parseRefine('Refine idea i1 please'), null)
})

test('refine: an old idea takes the board\'s latest conversation, before one that only refined; an unreadable one is passed over', async () => {
  const r = await rig()
  for (const s of ['a', 'b', 'c']) r.folders[s] = await repo(join(r.root, 'shop'))
  await r.board('a', 'x', 'One', 'Two', 'Three')
  await r.store.change('x', (b) => ({ board: { ...b, inbox: b.inbox.map(({ sessionId, ...i }) => i) }, write: true }))
  const from = async (item, conversations) => { await r.click({ action: 'refine', board: 'x', item, conversations }); return parseRefine(r.sent.at(-1)[1]).rows[1][1] }
  assert.match(await from('i1', ['b', 'a']), /^@Session b, the last one on this board/)
  assert.match(await from('i2', ['new1', 'b', 'a']), /^@Session b/, 'not the session that refined the first idea')
  r.unreadable.add('b')
  assert.match(await from('i3', ['new1', 'b', 'a']), /^@Session a/)
  for (const s of ['a', 'new1', 'new2', 'new3']) delete r.folders[s]
  assert.match(await from('i3', ['new1', 'b', 'a']), /none is left to read/)
  assert.doesNotMatch(r.sent.at(-1)[1], /dsh-session/)
})

test('an idea that a session already refines leads to that session, until it is archived, deleted or taken to another board', async () => {
  const r = await rig()
  r.folders.a = await repo(join(r.root, 'shop'))
  await r.board('a', 'x', 'One', 'Two')
  const refine = async (item = 'i1') => (await r.click({ action: 'refine', board: 'x', item })).body.sessionId
  const shown = async () => Object.fromEntries((await r.view()).hq.boards[0].items.map((i) => [i.id, i.refining]))
  assert.deepEqual(await shown(), { i1: false, i2: false })
  assert.equal(await refine(), 'new1')
  assert.deepEqual(await shown(), { i1: true, i2: false })
  assert.equal(await refine(), 'new1')
  assert.equal(await refine('i2'), 'new2', 'another idea of the board gets its own')
  await r.tools.board_open({ key: 'x' }, exec('new1'))
  assert.equal(await refine(), 'new1', 'the agent opens the board it already has')
  r.open()
  assert.equal(await refine(), 'new1', 'after a restart')
  r.archived.add('new1')
  assert.deepEqual(await shown(), { i1: false, i2: true })
  assert.equal(await refine(), 'new3')
  delete r.folders.new3
  assert.equal(await refine(), 'new4')
  await r.tools.board_open({ key: 'y' }, exec('new4'))
  assert.equal(await refine(), 'new5')
  await r.tools.board_add({ what: 'One', refines: ['i1'] }, exec('a'))
  assert.deepEqual(await shown(), { i2: true }, 'a step now')
})

test('refine that fails half way leaves no binding and says why; so does a folder that is gone', async () => {
  const r = await rig()
  const shop = r.folders.a = await repo(join(r.root, 'shop'))
  await r.board('a', 'x', 'One')
  await r.view()
  await r.hq.settled()
  const { prompt } = r.sessions
  r.sessions.prompt = async () => { throw new Error('no model is selected') }
  const failed = await r.click({ action: 'refine', board: 'x', item: 'i1' })
  assert.deepEqual([failed.status, failed.body.error], [502, 'The session could not start: no model is selected'])
  assert.equal(await r.store.readBinding('new1'), undefined)
  r.sessions.prompt = prompt
  r.sessions.rename = async () => { throw new Error('x') }
  assert.equal((await r.click({ action: 'refine', board: 'x', item: 'i1' })).body.sessionId, 'new2', 'a missing name is no failure')
  r.archived.add('new2')
  await rm(shop, { recursive: true })
  const gone = await r.click({ action: 'refine', board: 'x', item: 'i1' })
  assert.equal(gone.status, 400)
  assert.match(gone.body.error, /shop no longer exists/)
  assert.equal(r.made.length, 2)
  await r.click({ action: 'drop', board: 'x', item: 'i1' })
  assert.match((await r.click({ action: 'refine', board: 'x', item: 'i1' })).body.error, /already dropped/)
})

test('the session goes into its workspace where there is one; DSH\'s services are looked up when used', async () => {
  const made = []
  let controller, query
  const s = dshSessions({ controller: () => controller, workspaces: () => ({ resolveByPath: async (p) => (p === '/shop' ? { id: 'w1' } : undefined) }), query: () => query, references: () => ({}) })
  assert.equal(s.canStart(), false)
  controller = { create: async (a) => { made.push(a); return { sessionId: 's' } }, prompt: async () => {} }
  assert.equal(s.canStart(), true)
  await s.create('/shop')
  await s.create('/other')
  assert.deepEqual(made, [{ workspaceId: 'w1' }, { cwd: '/other' }])
  assert.equal(await s.reference('a'), undefined)
  query = { readSurface: async (id) => { if (id === 'bad') throw new Error('gone') }, readTitle: async () => ({ title: 'T' }) }
  assert.equal(await s.reference('a'), 'T')
  await assert.rejects(s.reference('bad'))
})

test('titles and prompts in any language stay whole', () => {
  assert.equal(refineTitle('Short one'), 'Refine: Short one')
  assert.equal(refineTitle('Remember the last filters I used for each category, at least here'), 'Refine: Remember the last filters I used for each…')
  const item = { id: 'i2', text: 'إظهار الوقت\n\nContext:\n- mine', note: 'a\nb' }
  const card = parseRefine(refinePrompt({ key: 'a "b"', item, done: 0, total: 0 }))
  assert.deepEqual([card.board, card.text, card.note, card.rows[0][1]], ['a "b"', item.text, 'a b', 'a "b", no steps yet. It is already open in this session'])
})

// ---- Waiting for the user ----

test('a session that waits for an approval or an answer is listed once, a subagent\'s under its parent, in the project of its board', async () => {
  const r = await rig()
  r.folders.a = await repo(join(r.root, 'shop'))
  r.folders.b = await repo(join(r.root, 'docs'))
  r.folders.kid = { cwd: r.folders.b, parent: 'b' }
  await r.board('a', 'x', 'One')
  assert.deepEqual((await r.view()).hq.waiting, [])
  r.pending = [{ event: 'approval/request', agentId: 'a' }, { event: 'approval/request', agentId: 'a' }, { event: 'user-questions/request', agentId: 'kid' }, { event: 'other', agentId: 'a' }]
  const { hq } = await r.view()
  assert.deepEqual(hq.waiting.map((w) => [w.sessionId, w.kind, w.project.split('/').at(-1)]), [['a', 'approval', 'shop'], ['b', 'answer', 'docs']])
  assert.deepEqual(hq.projects.map((p) => p.name), ['shop', 'docs'])
})

// ---- The page ----

const thread = (id, more) => ({ id, sessionId: 'a', title: 'T' + id, state: 'open', updatedAt: '2026-01-01', messages: [{ from: 'agent', text: 'x' }], ...more })
const page = () => ({
  handover: true, unattendedAll: false, boardSessions: {},
  threads: [thread('U1', { board: 'x' }), thread('U2', { board: 'y', fyi: true }), thread('U3', { board: 'x', state: 'resolved' }), thread('U4', { sessionId: 'b' })],
  hq: {
    projects: [{ id: '/w/shop', name: 'shop' }, { id: '/w/docs', name: 'docs' }, { id: '/w/old', name: 'old' }],
    boards: [{ key: 'x', project: '/w/shop', done: 2, total: 2, sessions: ['a', 'b', 'gone'], items: [{ id: 'i1', text: 'One', note: 'n', addedAt: '1970-01-01' }, { id: 'i2', text: 'Two', dropped: '2026' }] }, { key: 'y', project: '/w/docs', done: 0, total: 1, sessions: [], items: [] }],
    threads: { U4: '/w/docs' }, waiting: [{ sessionId: 'b', kind: 'approval', project: '/w/docs' }], unattended: ['a', 'b', 'gone'], canRefine: true,
  },
})
const sessions = { a: { updatedAt: 1 }, b: { updatedAt: 2 } }
const titles = { a: 'Session A', b: 'Session B' }
const see = (data, state, host) => draw(data, 'HqPage', { sessions, titles }, { state, host })
const rows = (d) => d.out.filter((n) => 'data-pick' in n.props).map((n) => [n.props['data-pick'], ...n.children.flat().slice(1).map((c) => d.textOf(c))])

test('the page: projects with their two numbers, empty ones left out; waiting sessions on top, counted as needing you', () => {
  const d = see(page())
  assert.deepEqual(rows(d), [['Show all', '41'], ['shop', '11'], ['docs', '3']])
  assert.match(d.text, /^HQUpdates4Inbox1/)
  const asks = d.out.filter((n) => n.props.className === 'dshc-pc' && n.props.title && 'data-ask' in n.props && n.props['data-ask'] === '').map((n) => n.props.title)
  assert.deepEqual(asks, ['4 updates, 3 need you', '1 update, 1 needs you', '3 updates, 2 need you'])
  assert.match(d.text, /Session B is waiting for your approvalOpen ›shop/)
  assert.deepEqual(d.out.filter((n) => 'data-board' in n.props).map((n) => n.props['data-board']), ['x', 'y', ''], 'an update without a board comes last in its project')
  assert.match(d.text, /Resolved 1/)
  assert.equal(draw(page(), 'HqBadge').text, '4')
  const many = page()
  many.threads = Array.from({ length: 120 }, (_, i) => thread('U' + i, { board: 'x' }))
  many.hq.waiting = []
  assert.deepEqual(rows(see(many))[1], ['shop', '99+1'])
})

test('the choice holds for both tabs, also for a project that is empty or gone', () => {
  const one = see(page(), { null: { id: '/w/docs', name: 'docs' } })
  assert.deepEqual(one.out.filter((n) => 'data-board' in n.props).map((n) => n.props['data-board']), ['y', ''])
  assert.ok(!one.out.some((n) => n.props.className === 'dshc-pjh'), 'no heading: the list says it')
  assert.equal(one.out.find((n) => n.props['aria-current'] === 'true').props['data-pick'], 'docs')
  const other = see(page(), { null: { id: '/w/shop', name: 'shop' } })
  assert.doesNotMatch(other.text, /is waiting for/)
  const inbox = { '"updates"': 'inbox' }
  assert.match(see(page(), { ...inbox, null: { id: '/w/docs', name: 'docs' } }).text, /No open ideas\.$/)
  const gone = see(page(), { null: { id: '/w/zzz', name: 'zzz' } })
  assert.match(gone.text, /Nothing needs you\.$/)
  assert.equal(rows(gone).at(-1)[0], 'zzz')
})

test('the Inbox tab: words, note, age, Drop with Undo, Refine, done boards, and only the sessions that exist', () => {
  const inbox = { '"updates"': 'inbox' }
  const d = see(page(), inbox)
  const buttons = (id) => { const li = d.out.find((n) => n.props['data-idea'] === 'x ' + id); return [d.textOf(li)] }
  assert.match(buttons('i1')[0], /^Oneni1 · .*DropRefine in new session$/)
  assert.match(buttons('i2')[0], /^Twoi2 · droppedUndo$/)
  assert.match(d.text, /x1All 2 steps done/)
  assert.deepEqual(d.out.filter((n) => 'data-conversation' in n.props).map((n) => n.props['data-conversation']), ['b', 'a'], 'latest first')
  const busy = page()
  busy.hq.boards[0].items[0].refining = true
  assert.match(see(busy, inbox).text, /DropOpen refining session/)
  const no = page()
  no.hq.canRefine = false
  assert.doesNotMatch(see(no, inbox).text, /Refine/)
  const day = 864e5
  assert.deepEqual([0, 1, 5, 20, 90].map((n) => ideaAge(new Date(0).toISOString(), n * day)), ['today', 'yesterday', '5 days ago', '2 weeks ago', '3 months ago'])
  assert.equal(ideaAge(undefined, 0), '')
})

test('turning all sessions unattended on asks first, and counts only sessions that exist', () => {
  const said = []
  const host = { Switch: ({ checked, onChange }) => ({ type: 'switch', props: { checked, onChange }, children: [] }), Modal: ({ open, title, children, footer }) => (open ? { type: 'dialog', props: { title }, children: [children, footer] } : null), Button: ({ children, onClick }) => ({ type: 'button', props: { onClick }, children }) }
  const closed = draw(page(), 'HqPage', { sessions, titles, act: async (a) => { said.push(a) } }, { host })
  closed.out.find((n) => n.type === 'switch').props.onChange(true)
  assert.deepEqual(said, [], 'the dialog decides')
  const on = draw({ ...page(), unattendedAll: true }, 'HqPage', { sessions, titles, act: async (a) => { said.push(a) } }, { host })
  on.out.find((n) => n.type === 'switch').props.onChange(false)
  assert.deepEqual(said, [{ action: 'unattended', all: true, on: false }], 'off needs no question')
  const shown = draw(page(), 'HqPage', { sessions, titles }, { host, state: { false: true } })
  const dialog = shown.out.find((n) => n.type === 'dialog')
  assert.equal(dialog.props.title, 'Turn on unattended for all sessions?')
  assert.match(shown.textOf(dialog), /The 2 you switched on one by one stay on\.CancelTurn on for all$/)
})

test('an older host: the updates show in one list, without projects or ideas', () => {
  const { hq, ...old } = page()
  const d = see(old)
  assert.deepEqual(rows(d).map((x) => x[0]), ['Show all'])
  assert.equal(d.out.filter((n) => 'data-update' in n.props).length, 3)
  assert.match(see(old, { '"updates"': 'inbox' }).text, /Restart DSH/)
})
