// The routes the Cockpit tab uses (design sections 5 and 8). They are
// exact Fetch routes on the host connection (ctx.connection.fetch), which
// answers 403 to any Peer that is not the owner before a route runs, and sits
// behind the launch-token cookie and the Host/Origin checks. The raw web
// server has none of that, so nothing here registers on it. GET and HEAD
// only, but for the user's own actions in Updates.
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { listBoards } from '../reader.js'
import { driftConfigured, linkOptions } from './config.js'
import { createHand, unreachableText } from './relay.js'
import { BoardError, boardFile, createStore, parseBoard } from './store.js'
import { boardTree } from './tree.js'
import { claimMessage, replyPrompt, waitsForUser } from './updates.js'

/** The Updates tab: GET reads the threads and the switch; POST is the user's own action. */
export const UPDATES_ROUTE = '/api/dsh-cockpit/updates'

export const ROUTES = {
  boards: '/api/dsh-cockpit/boards', // { boards: string[] }
  board: '/api/dsh-cockpit/board', //   ?key=K: the board file's bytes
  view: '/api/dsh-cockpit/view', //     ?sessionId=S: what the Cockpit tab shows
}

export const METHODS = ['GET', 'HEAD']

const HEADERS = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
const json = (value, status = 200) => Response.json(value, { status, headers: HEADERS })

const param = (request, name) => new URL(request.url).searchParams.get(name) || undefined

/**
 * The text of the board with this key; undefined when there is none. The file
 * is boards/<encodeURIComponent(key)>.json. listBoards lists a name that is not
 * percent-encoded (a fallback hub's "100%.json") as it is, so such a key is
 * also looked up by that exact name, among the names in boards/ only.
 */
async function boardText(dataDir, key) {
  const read = async (file) => {
    try {
      return await readFile(file, 'utf8')
    } catch (error) {
      if (error.code === 'ENOENT') return undefined
      throw error
    }
  }
  const text = await read(boardFile(dataDir, key))
  if (text !== undefined || encodeURIComponent(key) === key) return text
  let names
  try {
    names = await readdir(join(dataDir, 'boards'))
  } catch (error) {
    if (error.code === 'ENOENT') return undefined
    throw error
  }
  return names.includes(key + '.json') ? read(join(dataDir, 'boards', key + '.json')) : undefined
}

/**
 * What the view says about a board it cannot show: a BoardError's message
 * names the key and the problem; a filesystem error only its code, since its
 * message holds absolute paths; anything else, such as a task that is not an
 * object, its message.
 */
function viewError(key, error) {
  if (error instanceof BoardError) return error.message
  if (typeof error?.code === 'string') return `${key}: cannot read the board (${error.code})`
  return `${key}: cannot draw the board (${error?.message ?? error})`
}

/**
 * The three handlers over one data directory ($DSH_HOME/data/dsh-cockpit),
 * by path. They only read: no handler writes a file.
 * @param {string} dataDir
 * @param {{ drift?: boolean, links?: { issue?: string, pr?: string } }} [options]
 *   drift: whether a drift command is configured; links: the profile's link
 *   patterns (linkOptions), which the tab passes to boardRows
 * @returns {Record<string, (request: Request) => Promise<Response>>}
 */
export function createRouteHandlers(dataDir, { drift = false, links = {}, inboxSend = false } = {}) {
  const store = createStore({ dataDir })
  return {
    [ROUTES.boards]: async () => json({ boards: await listBoards(dataDir) }),

    // The file as stored, so a reader gets the record itself.
    [ROUTES.board]: async (request) => {
      const key = param(request, 'key')
      if (key === undefined) return json({ error: 'key is required' }, 400)
      const text = await boardText(dataDir, key)
      if (text === undefined) return json({ error: 'no such board' }, 404)
      return new Response(text, { headers: { ...HEADERS, 'content-type': 'application/json; charset=utf-8' } })
    },

    // The session's bound board with its tree, flags and problems, and the
    // link patterns the tab draws its links with; else the
    // board list. A bound board that is missing, or that cannot be read or
    // drawn, is reported in the answer, so the tab can say so.
    [ROUTES.view]: async (request) => {
      const sessionId = param(request, 'sessionId')
      if (sessionId === undefined) return json({ error: 'sessionId is required' }, 400)
      const key = await store.readBinding(sessionId)
      if (key === undefined) return json({ key: null, boards: await listBoards(dataDir) })
      let board, drawn
      try {
        const text = await boardText(dataDir, key)
        if (text === undefined) return json({ key, error: 'no such board', boards: await listBoards(dataDir) })
        board = parseBoard(text, key)
        drawn = boardTree(board)
      } catch (error) {
        return json({ key, error: viewError(key, error) })
      }
      const { tree, flags, problems } = drawn
      return json({ key, board, tree, flags, problems, driftConfigured: drift, links, inboxSend })
    },
  }
}

/** The Updates route: the threads and the switch, and the user's reply, resolve, reopen and close. */
export function createUpdatesHandler({ updates, asks, deliver, hq, runs, bindings = async () => new Map(), signal = async () => {} }) {
  // A thread written before its session opened a board takes the one it has now.
  const view = async (sessionId) => {
    const v = updates.view(sessionId)
    const now = await bindings()
    const threads = await Promise.all(v.threads.map(async (t) => ({ ...(runs ? await runs.show(t) : t), board: t.board ?? now.get(t.sessionId), queued: deliver?.queued?.(t) })))
    // The sessions of each board shown: the ones that have it open, and the ones that wrote on it.
    const boardSessions = {}
    for (const { board } of threads) {
      if (board && !boardSessions[board]) boardSessions[board] = [...new Set([...[...now].filter(([, key]) => key === board).map(([id]) => id), ...threads.filter((t) => t.board === board).map((t) => t.sessionId)])]
    }
    // handover: open threads say themselves whether they are with the agent (an older host's do not).
    // HQ asks without a session: the projects, the ideas and the sessions that wait for the user.
    return { ...v, handover: true, boardSessions, threads, ...(hq && !sessionId ? { hq: { ...await hq.view(threads), unattended: updates.unattendedSessions() } } : {}) }
  }
  const hand = createHand({ asks, deliver })
  return async (request) => {
    if (request.method !== 'POST') {
      const output = runs && param(request, 'output')
      if (output) return json({ output: await runs.output(output) })
      return json(await view(param(request, 'sessionId')))
    }
    let a
    try {
      a = await request.json()
      let failed
      if (a.action === 'reply') failed = await hand(a.id, (messageId) => updates.userReply(a.id, a.text, messageId), (t) => replyPrompt(t, a.text))
      else if (a.action === 'sendNow') {
        const t = updates.get(a.id)
        // Just taken, or sent from another page: the card shows it.
        if (deliver?.queued?.(t)) {
          try {
            await deliver.sendNow(t)
          } catch (error) {
            // Its conversation is gone or archived, and the queue with it.
            await updates.giveBack([...(t.pending.also ?? []), t.pending.id])
            failed = unreachableText(error)
          }
        }
      } else if (a.action === 'resolve' && !updates.get(a.id).fyi) {
        // A second click, from another page, changes nothing.
        if (waitsForUser(updates.get(a.id))) failed = await hand(a.id, (messageId) => updates.userClaim(a.id, messageId), claimMessage)
      } else if (a.action === 'resolve') await signal((await updates.userResolve(a.id, true)).sessionId)
      else if (a.action === 'reopen') await signal((await asks.reopen(a.id, () => updates.userResolve(a.id, false))).thread.sessionId)
      else if (a.action === 'close') await asks.close(a.id, () => updates.userClose(a.id))
      else if (a.action === 'unattended') await updates.setUnattended(a)
      else if (runs && a.action === 'run') await runs.start(a)
      else if (runs && a.action === 'stop') runs.stop(a.id, a.run)
      else if (hq && (a.action === 'drop' || a.action === 'undrop')) await hq.drop(a.board, a.item, a.action === 'drop')
      else if (hq && a.action === 'refine') return json(await hq.refine(a))
      else return json({ error: 'unknown action' }, 400)
      return failed ? json({ error: failed, view: await view(a.sessionId) }, 502) : json(await view(a.sessionId))
    } catch (error) {
      if (error instanceof BoardError || error instanceof SyntaxError) return json({ error: error.message }, 400)
      // DSH's own refusal, such as no model chosen yet, is for the user.
      if (a?.action === 'refine') return json({ error: 'The session could not start: ' + (error?.message ?? error) }, 502)
      throw error
    }
  }
}

/**
 * Register the routes on the host connection: call it with the context of
 * ctx.inject(['connection'], …), so they go when that context or the
 * connection does. HEAD answers GET's status and headers without the body.
 * An unexpected error is a 500 that names only its code, not the paths in
 * its message.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {{ dataDir: string, config: ReturnType<typeof import('./config.js').resolveConfig> }} options
 */
export function registerRoutes(ctx, { dataDir, config, store = createStore({ dataDir }), updates, asks, hq, runs, deliver, signal }) {
  if (updates) {
    const handle = createUpdatesHandler({ updates, asks, hq, runs, deliver, signal, bindings: () => store.readBindings() })
    ctx.connection.fetch.register({
      path: UPDATES_ROUTE,
      methods: ['GET', 'POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        try {
          return await handle(request)
        } catch (error) {
          return json({ error: 'updates failed: ' + (error?.code ?? 'error') }, 500)
        }
      },
    })
  }
  const handlers = createRouteHandlers(dataDir, { drift: driftConfigured(config), links: linkOptions(config).links, inboxSend: config.inbox.sendOnClick })
  for (const [path, handle] of Object.entries(handlers)) {
    ctx.connection.fetch.register({
      path,
      methods: METHODS,
      requestBody: 'buffered',
      fetch: async (request) => {
        let response
        try {
          response = await handle(request)
        } catch (error) {
          response = json({ error: 'read failed: ' + (error?.code ?? 'error') }, 500)
        }
        if (request.method !== 'HEAD') return response
        await response.body?.cancel()
        return new Response(null, { status: response.status, headers: response.headers })
      },
    })
  }
}
