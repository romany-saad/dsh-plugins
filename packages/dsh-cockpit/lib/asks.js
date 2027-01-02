// An ask and the board step that waits on it: posting one marks the step as
// waiting on the user, closing one takes it off and keeps what the user
// decided on the step, and opening a settled one again undoes that. The two
// live in two files; the thread is written while the board's own change is
// held, and put back when the board cannot be written.
import { waitsOnUser } from './rows.js'
import { BoardError } from './store.js'
import { isClosed, orderTask } from './task.js'
import { decisionsOf } from './updates.js'

export function createAsks({ updates, store, onBoardChange = () => {} }) {
  /** Change one step and its thread together: fn(task, board) returns the step's changes, or undefined. */
  async function change(key, step, by, fn, undo) {
    try {
      const { board, task } = await store.change(key, async (current) => {
        const task = current?.tasks.find((t) => t.item === step)
        const set = await fn(task)
        if (!task || !set) return { board: current, write: false, task }
        const next = orderTask({ ...task, ...set, updatedAt: store.now() })
        return { board: { ...current, tasks: current.tasks.map((t) => (t === task ? next : t)) }, write: true, task: next }
      }, { by })
      if (by && board) onBoardChange(by, board)
      return task
    } catch (error) {
      await undo()
      throw error
    }
  }

  const decisionsIn = (task) => (Array.isArray(task.decisions) ? task.decisions : [])
  const withDecisions = (task, list) => (list.length || task.decisions ? { decisions: list.length ? list : undefined } : {})

  return {
    /** Whether this step has an open ask, which is what lets it wait on the user. */
    asked: (key, step) => updates.openAsk(key, step) !== undefined,
    /** Whether any thread, open or settled, names this step: its id is not for another one. */
    named: updates.named,

    async post(sessionId, args) {
      const key = await store.readBinding(sessionId)
      if (args.step === undefined) return { thread: await updates.post(sessionId, { ...args, board: key }) }
      if (key === undefined) throw new BoardError('not_bound', 'step names a step of the board, and no board is open in this session: call board_open first, or leave out step.')
      let thread
      const step = await change(key, args.step, sessionId, async (task) => {
        if (!task) throw new BoardError('item_unknown', `No task ${JSON.stringify(args.step)} on board ${key}; add it with board_add first, then post the ask.`)
        if (isClosed(task.status)) throw new BoardError('invalid_input', `Step ${args.step} is ${task.status}, so nothing in it waits: name an open step, or leave out step.`)
        thread = await updates.post(sessionId, { ...args, board: key })
        return { status: 'waiting', waitingOn: 'user' }
      }, async () => { if (thread) await updates.remove(thread.id) })
      return { thread, step }
    },

    /**
     * Close a thread with close(), then settle its step: the user's words stay on it as
     * decisions (keep picks which; those of an earlier settling of this thread are replaced), and it stops
     * waiting, unless another ask of it is still open.
     */
    async close(id, close, { status, keep, by } = {}) {
      const before = updates.get(id)
      if (before.step === undefined) {
        if (status !== undefined) throw new BoardError('invalid_input', id + ' is not linked to a step, so it takes no status.')
        if (keep !== undefined) throw new BoardError('invalid_input', id + ' is not linked to a step, so there is nothing to keep: leave out keep.')
        return { thread: await close() }
      }
      let thread
      const step = await change(before.board, before.step, by, async (task) => {
        thread = await close()
        if (!task) return undefined
        const set = withDecisions(task, [...decisionsIn(task).filter((d) => d?.update !== id), ...decisionsOf(thread)])
        const waits = !isClosed(task.status) && waitsOnUser(task)
        if (!updates.openAsk(before.board, before.step) && (waits || status !== undefined)) {
          set.status = status ?? 'next'
          if (waitsOnUser(task)) set.waitingOn = undefined
        }
        return Object.keys(set).length ? set : undefined
      }, async () => { if (thread) await updates.restore(before) })
      return { thread, ...(step ? { step } : {}) }
    },

    /**
     * Write in a thread with write(), which can open a settled one again: its step then waits on
     * the user as for a new ask, unless it is done or dropped, and what the user decided in this
     * thread comes off it until the thread is settled again. Returns what undeliver() needs too.
     */
    async reopen(id, write, { by } = {}) {
      let before = updates.get(id)
      if (before.step === undefined) return { before, thread: await write() }
      let thread, was
      try {
        const step = await change(before.board, before.step, by, async (task) => {
          before = updates.get(id)
          thread = await write()
          if (!task || thread.state !== 'open') return undefined
          // An open thread has nothing on its step, unless an older version opened it again.
          const rest = decisionsIn(task).filter((d) => d?.update !== id)
          if (before.state === 'open' && rest.length === decisionsIn(task).length) return undefined
          was = task
          return { ...withDecisions(task, rest), ...(isClosed(task.status) ? {} : { status: 'waiting', waitingOn: 'user' }) }
        }, async () => { if (thread) await updates.restore(before) })
        return { before, thread, was, ...(was ? { step } : {}) }
      } catch (error) {
        // A board that cannot be read does not stop the exchange in a thread that is open anyway.
        if (error.code !== 'board_unreadable' || updates.get(id).state !== 'open') throw error
        return { before, thread: await write() }
      }
    },

    /** The session did not take the user's message: the thread and its step as they were before reopen(). */
    async undeliver({ before, was }, messageId, why) {
      if (!was || before.state === 'open') return updates.undeliver(before, messageId, why)
      await change(before.board, before.step, undefined, async (task) => {
        const back = await updates.undeliver(before, messageId, why)
        if (!task || back.state === 'open') return undefined
        const mine = decisionsIn(was).filter((d) => d?.update === before.id)
        const set = withDecisions(task, [...decisionsIn(task).filter((d) => d?.update !== before.id), ...mine])
        // Another session may have moved the step on meanwhile.
        if (!isClosed(task.status) && waitsOnUser(task) && !updates.openAsk(before.board, before.step)) Object.assign(set, { status: was.status, waitingOn: was.waitingOn })
        return set
      }, () => updates.undeliver(before, messageId, why))
    },
  }
}
