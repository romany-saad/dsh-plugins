// An ask and the board step that waits on it: posting one marks the step as
// waiting on the user, and closing one takes it off and keeps what the user
// decided on the step. The two live in two files; the thread is written while
// the board's own change is held, and put back when the board cannot be written.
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

  return {
    /** Whether this step has an open ask, which is what lets it wait on the user. */
    asked: (key, step) => updates.openAsk(key, step) !== undefined,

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
        const set = {}
        const decisions = [...(Array.isArray(task.decisions) ? task.decisions : []).filter((d) => d?.update !== id), ...decisionsOf(thread)]
        if (decisions.length || task.decisions) set.decisions = decisions
        const waits = !isClosed(task.status) && waitsOnUser(task)
        if (!updates.openAsk(before.board, before.step) && (waits || status !== undefined)) {
          set.status = status ?? 'next'
          if (waitsOnUser(task)) set.waitingOn = undefined
        }
        return Object.keys(set).length ? set : undefined
      }, async () => { if (thread) await updates.restore(before) })
      return { thread, ...(step ? { step } : {}) }
    },
  }
}
