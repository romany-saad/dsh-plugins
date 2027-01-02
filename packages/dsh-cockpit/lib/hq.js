// HQ's view of every board: the projects, the open ideas, the sessions that
// wait for an approval, and Refine in a new session. A project is the main
// repository of the folder a board's session works in, or that folder itself.
import { randomUUID } from 'node:crypto'
import { readFile, readdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { inboxOf, orderInboxItem } from './inbox.js'
import { BoardError, loadBoardFile } from './store.js'

/** How long a dropped idea stays in HQ with its Undo. */
export const UNDO_MS = 15000
const WAITS = { 'approval/request': 'approval', 'user-questions/request': 'answer' }

/**
 * The main repository of a folder, worktrees included, else the folder. Read from
 * the files git keeps, so it also works for a deleted worktree inside its repository.
 */
export async function projectOf(cwd) {
  const start = resolve(cwd)
  for (let dir = start; ; dir = dirname(dir)) {
    // A home folder kept in git is not the project of everything below it.
    if (dir === homedir() && dir !== start) return start
    const git = join(dir, '.git')
    const found = await stat(git).catch(() => undefined)
    if (found?.isDirectory()) return dir
    if (found) {
      const at = /^gitdir:\s*(.+)$/m.exec(await readFile(git, 'utf8').catch(() => ''))
      const main = at && /^(.*)[\\/]worktrees[\\/][^\\/]+$/.exec(resolve(dir, at[1].trim()))
      if (!main) return dir
      return basename(main[1]) === '.git' ? dirname(main[1]) : main[1]
    }
    if (dirname(dir) === dir) return start
  }
}

/** Short names for folders: the last part, and as many more as tell two apart. */
export function projectNames(paths) {
  const tail = (path, n) => path.split(sep).filter(Boolean).slice(-n).join('/') || path
  return new Map(paths.map((path) => {
    let n = 1
    while (n < 20 && paths.some((other) => other !== path && tail(other, n) === tail(path, n))) n += 1
    return [path, tail(path, n)]
  }))
}

/** DSH's mention of another session (dsh-session-reference): it attaches a copy of that conversation. */
export const sessionMention = (sessionId, label) => '@[' + label.replace(/\s+/g, ' ').replace(/[\\\]]/g, (c) => '\\' + c) + '](dsh-session:' + Buffer.from(JSON.stringify(sessionId)).toString('base64url') + ')'

/** What the new session's agent gets. The chat draws it as a card (parseRefine in client/src/hq.js). */
export function refinePrompt({ key, done, total, item, from }) {
  return 'Refine idea ' + item.id + ' from the Inbox of the board "' + key + '" with the cockpit-refine skill:\n\n' + item.text.trim() +
    (item.note ? '\n\nNote: ' + item.note.replace(/\s+/g, ' ').trim() : '') + '\n\nContext:\n' + [
    'Board: ' + key + (total ? ', ' + done + ' of ' + total + (total === 1 ? ' step' : ' steps') + ' done' : ', no steps yet') + '. It is already open in this session',
    from ? 'Conversation: ' + from.mention + ', ' + (from.noted ? 'where the idea was noted' : 'the last one on this board') + '. A copy is attached: look there for why the idea came up'
      : 'Conversation: none is left to read, so ask me when the reason for the idea is not clear',
    'Task: load the cockpit-refine skill and turn ' + item.id + ' into steps on this board with me. Ask me before you add them',
  ].map((l) => '- ' + l).join('\n')
}

export function refineTitle(text) {
  const line = text.replace(/\s+/g, ' ').trim()
  if (line.length <= 50) return 'Refine: ' + line
  const cut = line.slice(0, 50)
  return 'Refine: ' + (cut.lastIndexOf(' ') > 25 ? cut.slice(0, cut.lastIndexOf(' ')) : cut) + '…'
}

const leaves = (tasks) => { const parents = new Set(tasks.map((t) => t.parent)); return tasks.filter((t) => !parents.has(t.item)) }

/**
 * @param {object} options
 * @param {ReturnType<typeof import('./store.js').createStore>} options.store
 * @param {ReturnType<typeof import('./updates.js').createUpdates>} options.updates
 * @param {(id: string) => Promise<{ cwd?: string, parent?: string } | undefined>} options.session a stored session's folder, undefined when it is gone
 * @param {(id: string) => Promise<boolean>} options.alive whether the user can still open this session: not deleted, not archived
 * @param {() => { event: string, agentId: string }[]} [options.pending] what waits for the user in DSH itself
 * @param {object} [options.sessions] starts a session: { canStart(), create(path), rename(id, title), prompt(id, text), reference(id): title, or undefined when it cannot be read }
 */
export function createHq({ store, updates, session, alive, pending = () => [], sessions, warn = () => {}, clock = Date.now }) {
  const files = new Map() // file name -> what HQ shows of that board, until the file changes
  const homes = new Map() // session id -> its project and, for a subagent, its parent
  const names = new Map() // folder -> its project

  async function read() {
    const dir = join(store.dataDir, 'boards')
    const list = (await readdir(dir).catch(() => [])).filter((n) => n.endsWith('.json') && !n.startsWith('.'))
    for (const name of files.keys()) if (!list.includes(name)) files.delete(name)
    await Promise.all(list.map(async (name) => {
      const at = await stat(join(dir, name)).catch(() => undefined)
      const stamp = at && at.ino + ':' + at.mtimeMs + ':' + at.size
      const had = files.get(name)
      if (!at || had?.stamp === stamp) return
      const entry = { stamp, project: had?.project }
      files.set(name, entry)
      try {
        const board = await loadBoardFile(join(dir, name))
        const steps = leaves(board.tasks)
        const items = inboxOf(board).filter((i) => typeof i.text === 'string')
        Object.assign(entry, {
          key: board.key,
          by: board.updatedBy,
          project: typeof board.project === 'string' ? board.project : entry.project,
          done: steps.filter((t) => t.status === 'done').length,
          total: steps.filter((t) => t.status !== 'dropped').length,
          at: items.reduce((max, i) => (i.addedAt > max ? i.addedAt : max), ''),
          items: items.filter((i) => i.state === 'open' || (i.state === 'dropped' && !i.clearedAt)).map(({ id, text, note, state, addedAt, updatedAt }) => ({ id, text, note, addedAt, dropped: state === 'dropped' ? updatedAt ?? '' : undefined })),
        })
      } catch (error) {
        warn('HQ leaves out the board file ' + name + ': ' + (error?.code ?? 'it cannot be read'))
      }
    }))
    return [...files.values()].filter((b) => typeof b.key === 'string')
  }

  /** Where a session works; undefined when it is gone. Throws while DSH cannot say. */
  async function look(id) {
    if (homes.has(id)) return homes.get(id)
    const found = await session(id)
    // A session that is gone does not come back.
    if (!found) { homes.set(id, {}); return {} }
    if (found.cwd && !names.has(found.cwd)) names.set(found.cwd, await projectOf(found.cwd))
    const value = { project: found.cwd && names.get(found.cwd), parent: found.parent }
    homes.set(id, value)
    return value
  }
  const home = (id) => look(id).catch(() => undefined)

  /** A board's project, kept in its file the first time, so that it stays when the session's folder goes. */
  let saving = Promise.resolve()
  async function place(board, ids) {
    if (board.project) return
    // Nothing new to look at since the last time nobody knew.
    const asked = ids.join()
    if (board.asked === asked) return
    for (const id of ids) {
      const project = (await look(id).catch(() => ({ later: true })))
      if (project?.later) return
      if (!project?.project) continue
      board.project = project.project
      saving = saving.then(() => store.change(board.key, (current) => ({ board: current && { ...current, project: board.project }, write: Boolean(current) && current.project === undefined })))
        .catch((error) => warn('the project of a board was not saved: ' + (error?.code ?? error)))
      return
    }
    board.asked = asked
  }

  const waiting = async (bindings, placed) => {
    const out = new Map()
    for (const { event, agentId } of pending()) {
      if (!WAITS[event]) continue
      let id = agentId
      for (let n = 0; n < 9 && (await home(id))?.parent; n += 1) id = (await home(id)).parent
      out.set(id + WAITS[event], { sessionId: id, kind: WAITS[event], project: placed.get(bindings.get(id)) ?? (await home(id))?.project })
    }
    return [...out.values()]
  }

  /** The session HQ started for this idea, while it can still be opened. */
  async function refining(key, item) {
    const bindings = await store.readBindings()
    for (const [id, idea] of [...await store.readRefines()].reverse()) if (idea === item && bindings.get(id) === key && await alive(id)) return id
  }

  const running = new Map()

  async function start({ board: key, item: id, conversations = [] }) {
    if (!sessions?.canStart()) throw new BoardError('invalid_input', 'This DSH cannot start a session from HQ.')
    const board = await store.read(key)
    const item = inboxOf(board).find((i) => i.id === id)
    if (!item) throw new BoardError('item_unknown', 'This idea is no longer on the board.')
    if (item.state !== 'open') throw new BoardError('invalid_input', 'This idea is already ' + item.state + '.')
    const open = await refining(key, id)
    if (open) return { sessionId: open }
    const project = board.project ?? (await view([])).boards.find((b) => b.key === key)?.project
    if (!project) throw new BoardError('invalid_input', 'The project of this board is not known, as none of its conversations is left. Refine the idea from the Board tab of any session.')
    if (!(await stat(project).catch(() => undefined))?.isDirectory()) throw new BoardError('invalid_input', 'The folder ' + project + ' no longer exists, so no session can start there.')
    // The conversation the idea was noted in, else the board's last one; one that only refined another idea says the least.
    const made = await store.readRefines()
    const others = conversations.filter((c) => typeof c === 'string' && c !== item.sessionId)
    let from
    for (const c of [item.sessionId, ...others.filter((c) => !made.has(c)), ...others.filter((c) => made.has(c))].filter(Boolean).slice(0, 5)) {
      const title = await sessions.reference(c).catch(() => undefined)
      if (title === undefined) continue
      from = { mention: sessionMention(c, title), noted: c === item.sessionId }
      break
    }
    const steps = leaves(board.tasks)
    const text = refinePrompt({ key, item, from, done: steps.filter((t) => t.status === 'done').length, total: steps.filter((t) => t.status !== 'dropped').length })
    const sessionId = await sessions.create(project)
    // Until it has its message the session is blank, and DSH does not list it.
    try {
      await store.writeBinding(sessionId, key, { refine: id })
      await sessions.prompt(sessionId, text)
    } catch (error) {
      await store.removeBinding(sessionId).catch(() => {})
      throw error
    }
    await sessions.rename(sessionId, refineTitle(item.text)).catch((error) => warn('the new session was not named: ' + (error?.message ?? error)))
    return { sessionId }
  }

  async function view(threads) {
    const bindings = await store.readBindings()
    const boards = await read()
    const ids = new Map(boards.map((b) => [b.key, []]))
    for (const [id, key] of bindings) ids.get(key)?.push(id)
    const written = updates.written()
    const at = new Map() // what the agents wrote last, by board or, without one, by session
    for (const w of written) {
      const key = w.board ?? bindings.get(w.sessionId)
      if (key !== undefined) ids.get(key)?.push(w.sessionId)
      const where = ids.has(key) ? 'b' + key : 's' + w.sessionId
      if (!(at.get(where) >= w.at)) at.set(where, w.at)
    }
    await Promise.all(boards.map((b) => place(b, [...new Set([...ids.get(b.key), b.by].filter(Boolean))])))
    const placed = new Map(boards.map((b) => [b.key, b.project]))
    const latest = new Map()
    const moved = (project, time) => { if (!(latest.get(project) >= time)) latest.set(project, time) }
    const shown = new Set(threads.map((t) => t.board))
    const now = clock()
    const out = []
    for (const b of boards) {
      const time = [b.at, at.get('b' + b.key) ?? ''].sort()[1]
      moved(b.project, time)
      const items = b.items.filter((i) => i.dropped === undefined || now - Date.parse(i.dropped) < UNDO_MS).sort((x, y) => String(y.addedAt ?? '').localeCompare(String(x.addedAt ?? '')))
      for (const i of items) i.refining = i.dropped === undefined && Boolean(await refining(b.key, i.id).catch(() => undefined))
      if (items.length || shown.has(b.key)) out.push({ key: b.key, project: b.project, at: time, done: b.done, total: b.total, items, sessions: [...new Set(ids.get(b.key))] })
    }
    for (const w of written) if (at.has('s' + w.sessionId)) moved((await home(w.sessionId))?.project, at.get('s' + w.sessionId))
    const waits = await waiting(bindings, placed)
    for (const w of waits) moved(w.project, '')
    const names = projectNames([...latest.keys()].filter(Boolean))
    return {
      projects: [...latest].map(([id, time]) => ({ id: id ?? '', name: names.get(id) ?? 'No project', at: time })).sort((a, b) => b.at.localeCompare(a.at) || a.name.localeCompare(b.name)),
      boards: out.sort((a, b) => b.at.localeCompare(a.at)),
      threads: Object.fromEntries(await Promise.all(threads.filter((t) => !placed.has(t.board)).map(async (t) => [t.id, (await home(t.sessionId))?.project ?? '']))),
      waiting: waits,
      canRefine: Boolean(sessions?.canStart()),
    }
  }

  return {
    view,

    /** Drop an idea, as the board_inbox tool does, or take that back. */
    async drop(key, id, dropped) {
      await store.change(key, (current) => {
        const item = inboxOf(current).find((i) => i.id === id)
        if (!item) throw new BoardError('item_unknown', 'This idea is no longer on the board.')
        if (item.state !== (dropped ? 'open' : 'dropped')) return { board: current, write: false }
        const next = { ...item, state: dropped ? 'dropped' : 'open', updatedAt: store.now() }
        delete next.clearedAt
        return { board: { ...current, inbox: current.inbox.map((i) => (i?.id === id ? orderInboxItem(next) : i)) }, write: true }
      })
    },

    /** Refine an idea in a new session, or return the one that already does. A second click while the first works gets the same session. */
    refine(a) {
      const which = JSON.stringify([a.board, a.item])
      if (!running.has(which)) running.set(which, start(a).finally(() => running.delete(which)))
      return running.get(which)
    },
    settled: () => saving,
  }
}

/** DSH's own services behind refine(): each is looked up when it is used, as they come and go. */
export function dshSessions({ controller, workspaces, query, references }) {
  return {
    canStart: () => Boolean(controller()?.create && controller().prompt),
    async create(path) {
      const workspace = await workspaces()?.resolveByPath?.(path).catch(() => undefined)
      return (await controller().create(workspace ? { workspaceId: workspace.id } : { cwd: path })).sessionId
    },
    prompt: (sessionId, text) => controller().prompt({ requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text }] }, new AbortController().signal),
    rename: (sessionId, title) => controller().rename({ sessionId, title }),
    // Read first: a conversation that cannot be read would fail the new session's first turn.
    async reference(sessionId) {
      if (!references() || !query()) return undefined
      await query().readSurface(sessionId)
      return (await query().readTitle(sessionId).catch(() => undefined))?.title ?? 'Untitled session'
    },
  }
}
