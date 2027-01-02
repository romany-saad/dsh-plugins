// The way of the user's answer to the agent and back: it hands the message to
// the session, and when the agent's turn that took it ends with the thread
// neither resolved nor replied in, the thread returns to the user's list.
import { randomUUID } from 'node:crypto'
import { replyWords } from './updates.js'

/** Why the session did not take a message, for the user. */
export function unreachableText(error) {
  if (error?.code === 'session/archived') return 'This conversation is archived, so its agent cannot be reached.'
  if (error?.code === 'session/not-found') return 'This conversation no longer exists, so its agent cannot be reached.'
  return 'The agent could not be reached: ' + (error?.message ?? error)
}

/** The user's turn in a thread goes to its agent; when it cannot, the thread stays theirs and says why (the returned text). */
export function createHand({ asks, deliver }) {
  return async (id, write, content) => {
    const messageId = randomUUID()
    const opened = await asks.reopen(id, () => write(messageId))
    const { thread } = opened
    try {
      await deliver(thread, content(thread, messageId), messageId)
    } catch (error) {
      const why = unreachableText(error)
      await asks.undeliver(opened, messageId, why)
      return why
    }
  }
}

/** A prompt's request id is the rpcId on its source; a message of ours has the id itself. */
const keyOf = (message) => message?.source?.rpcId ?? message?.id
/** Where a message waits in the agent's inbox: { message, next: true for its next turn, false for its next step }. */
function waiting(agent, key) {
  const turn = agent?.inbox?.nextTurn?.find((m) => keyOf(m) === key)
  const step = turn ? undefined : agent?.inbox?.nextStep?.find((m) => keyOf(m) === key)
  return turn || step ? { message: turn ?? step, next: Boolean(turn) } : undefined
}

/**
 * What the user does on an update goes into DSH's own queue: an idle agent starts on it at once, a working one takes it
 * as its next turn, and it is listed above the message box. DSH's inbox is the truth; the thread follows its events.
 *
 * send({ sessionId, messageId, text }) or, for a message that is not the user's own words,
 * send({ sessionId, messageId, message }) resolves once the session has it. agentOf(id) is a loaded session's agent,
 * and resolve(id) loads it. Listens on ctx for agent and session events (dsh-agent's runtime-types.d.ts).
 */
export function createRelay(ctx, { updates, send, agentOf = () => undefined, resolve = async (id) => agentOf(id), warn = () => {} }) {
  const sending = new Set() // written in the thread, not yet in the session
  const sent = new Set() // delivered messages
  const turnOf = new Map() // message id -> the turn that took it
  const quiet = (work, what) => { Promise.resolve(work).catch((error) => warn(what + ': ' + (error?.message ?? error))) }
  const giveBack = (ids) => {
    if (!ids.length) return
    for (const id of ids) { sent.delete(id); turnOf.delete(id) }
    quiet(updates.giveBack(ids), 'an unanswered update was not returned')
  }
  const pending = (agent, key) => key !== undefined && Boolean(agent?.session?.id) && updates.pendingOf(agent.session.id).includes(key)
  /** From the queue into the turn that runs, or that this starts. */
  const into = (agent, { message }) => { if (agent.inbox.remove(message.id)) agent.steer(message) }

  ctx.on('agent/inbox/claimed', ({ agent, message, turn }) => {
    const id = keyOf(message)
    if (!pending(agent, id)) return
    // The user's other messages in this thread come along: apart, the first could not be settled and the second would be stale.
    const others = updates.besides(id)
    quiet(updates.take(id), 'an update was not marked as taken')
    turnOf.set(id, turn)
    queueMicrotask(() => { for (const other of others) { const found = waiting(agent, other); if (found?.next) into(agent, found) } })
  })
  // Edited in the queue, or moved: the message comes back under the same id.
  ctx.on('agent/inbox/inserted', ({ agent, message }) => {
    const id = keyOf(message)
    if (message?.source?.kind !== 'user' || !sent.has(id) || !pending(agent, id)) return
    const words = replyWords((message.content ?? []).map((part) => part.text ?? '').join('\n'))
    if (words && words !== updates.messageText(id)) quiet(updates.edited(id, words), 'a change in the queue was not taken over')
  })
  ctx.on('agent/inbox/discarded', ({ agent, message }) => {
    const id = keyOf(message)
    if (!pending(agent, id)) return
    queueMicrotask(() => {
      if (waiting(agent, id) || turnOf.has(id)) return
      sent.delete(id)
      quiet(updates.unsend(id), 'an update taken from the queue was not returned')
    })
  })
  ctx.on('session/event', (session, event) => {
    if (event?.type !== 'turn/end' || !session?.id) return
    // Not a message this turn never took: that one is for the next turn.
    const ended = updates.pendingOf(session.id).filter((id) => turnOf.get(id) <= event.data.turn)
    // Stopped before its first step: DSH puts what the turn had taken back in the queue.
    const back = ended.filter((id) => waiting(agentOf(session.id), id))
    for (const id of back) { turnOf.delete(id); quiet(updates.untake(id), 'an update was not marked as queued') }
    giveBack(ended.filter((id) => !back.includes(id)))
  })
  // An idle agent works on nothing: what it was sent is in its queue still, or lost. A message
  // sent while a stop was under way starts a new turn in this same tick.
  ctx.on('agent/status', ({ agent, status }) => {
    if (status !== 'idle' || !agent?.session?.id) return
    queueMicrotask(() => { if (agent.status === 'idle') giveBack(updates.pendingOf(agent.session.id).filter((id) => sent.has(id) && !waiting(agent, id))) })
  })
  // A session loaded again brings its queue along; what is not in it was lost with the last process.
  ctx.on('agent/created', ({ agent }) => {
    if (!agent?.inbox || !agent.session?.id) return
    const ids = updates.pendingOf(agent.session.id).filter((id) => !sending.has(id))
    for (const id of ids) if (waiting(agent, id)) sent.add(id)
    giveBack(ids.filter((id) => !waiting(agent, id)))
  })

  const deliver = async (thread, content, messageId) => {
    sending.add(messageId)
    try {
      await send({ sessionId: thread.sessionId, messageId, ...(typeof content === 'string' ? { text: content } : { message: content }) })
      sent.add(messageId)
    } finally {
      sending.delete(messageId)
    }
  }
  return Object.assign(deliver, {
    /** 'working' or 'stopped' (what its agent does) while an answer in the thread waits in the queue; else undefined. */
    queued(thread) {
      if (!updates.isUnread(thread)) return undefined
      const ids = [...(thread.pending.also ?? []), thread.pending.id]
      if (ids.some((id) => sending.has(id))) return undefined
      const agent = agentOf(thread.sessionId)
      if (!agent) return 'stopped'
      const found = ids.map((id) => waiting(agent, id)).filter(Boolean)
      if (agent.status !== 'running') return found.length ? 'stopped' : undefined
      return found.some((f) => f.next) ? 'working' : undefined
    },
    /** Send now: into the running turn, or start one. False when it is not in the queue any more. */
    async sendNow(thread) {
      const agent = await resolve(thread.sessionId)
      const ids = updates.pendingOf(thread.sessionId).filter((id) => id === thread.pending?.id || thread.pending?.also?.includes(id))
      const found = ids.map((id) => waiting(agent, id)).filter((f) => f && (f.next || agent.status !== 'running'))
      for (const f of found) into(agent, f)
      return found.length > 0
    },
  })
}
