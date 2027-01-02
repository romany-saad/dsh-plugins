import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveConfig } from '../lib/config.js'
import { createStore } from '../lib/store.js'
import { createBoardTools } from '../lib/tools.js'

export const t = (item, status, what, more = {}) => ({ item, status, what, ...more })

export async function tempHome() {
  return mkdtemp(join(tmpdir(), 'cockpit-test-'))
}

/**
 * A store under a fresh DSH_HOME, with a clock that ticks one second per
 * call, and the tool bodies over it. exec(sessionId) is a tool call's
 * execution as the agent loop passes it.
 */
export async function setup({ home, config = {}, env } = {}) {
  home ??= await tempHome()
  const dataDir = join(home, 'data', 'dsh-cockpit')
  let tick = 0
  const store = createStore({ dataDir, now: () => new Date(Date.UTC(2026, 9, 25, 7, 0, tick++)).toISOString() })
  const { drift } = resolveConfig(config)
  const tools = createBoardTools({ store, drift, dshHome: home, ...(env ? { env } : {}) })
  return { home, dataDir, store, tools, exec }
}

/** Every change of the updates so far is written: changes run in order, so an empty one comes last. Turns of the event loop around it let listeners start theirs. */
export async function written(updates) {
  for (let n = 0; n < 2; n += 1) {
    await new Promise((done) => setImmediate(done))
    await updates.giveBack([])
  }
}

/** Waits for the thing itself. The limit is only there to end a broken test: a busy machine must not reach it. */
export async function until(fn, what = 'it did not happen') {
  for (const end = Date.now() + 120000; Date.now() < end;) {
    const value = await fn()
    if (value) return value
    await new Promise((done) => setTimeout(done, 10))
  }
  throw new Error(what)
}

export const exec = (sessionId = 'sess-1') => ({ agent: { session: { id: sessionId } }, signal: new AbortController().signal })

/** A new board as board_open creates it. */
export const newBoard = (key, at, more = {}) => ({ format: 'dsh-cockpit.board', version: 1, key, ...more, revision: 0, createdAt: at, updatedAt: at, tasks: [] })
