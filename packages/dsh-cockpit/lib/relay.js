// The way of the user's answer to the agent and back: it hands the message to
// the session, and when the agent's turn that took it ends with the thread
// neither resolved nor replied in, the thread returns to the user's list.
import { randomUUID } from 'node:crypto'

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

/**
 * send({ sessionId, messageId, text }) or, for a message that is not the user's own words,
 * send({ sessionId, messageId, message }) resolves once the session has it.
 * Listens on ctx for agent and session events (dsh-agent's runtime-types.d.ts).
 */
export function createRelay(ctx, { updates, send, warn = () => {} }) {
  const sent = new Set() // delivered messages
  const turnOf = new Map() // message id -> the turn that took it
  const giveBack = (ids) => {
    if (!ids.length) return
    for (const id of ids) { sent.delete(id); turnOf.delete(id) }
    updates.giveBack(ids).catch((error) => warn('an unanswered update was not returned: ' + (error?.message ?? error)))
  }
  // A prompt's request id is the rpcId on its source; a message of ours has the id itself.
  ctx.on('agent/inbox/claimed', ({ agent, message, turn }) => {
    const id = message?.source?.rpcId ?? message?.id
    if (!agent?.session?.id || !updates.pendingOf(agent.session.id).includes(id)) return
    updates.take(id)
    turnOf.set(id, turn)
  })
  ctx.on('session/event', (session, event) => {
    if (event?.type !== 'turn/end' || !session?.id) return
    // Not a message this turn never took: that one is for the next turn.
    giveBack(updates.pendingOf(session.id).filter((id) => turnOf.get(id) <= event.data.turn))
  })
  // An idle agent works on nothing: this covers a message left unread in its inbox, or cleared
  // from it. A message sent while a stop was under way starts a new turn in this same tick.
  ctx.on('agent/status', ({ agent, status }) => {
    if (status !== 'idle' || !agent?.session?.id) return
    queueMicrotask(() => { if (agent.status === 'idle') giveBack(updates.pendingOf(agent.session.id).filter((id) => sent.has(id))) })
  })
  return async (thread, content, messageId) => {
    await send({ sessionId: thread.sessionId, messageId, ...(typeof content === 'string' ? { text: content } : { message: content }) })
    sent.add(messageId)
  }
}
