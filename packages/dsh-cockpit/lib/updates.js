// Updates: threads the agent writes for a user who is not following the chat,
// and the Unattended switch. One JSON file beside the boards, held in memory
// so the per-turn prompt context can read it synchronously. No DSH imports.
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BoardError, writeJsonAtomic } from './store.js'

export const UPDATES_FORMAT = 'dsh-cockpit.updates'
export const MAX_REPLIES = 3
/** The most threads the per-turn context names in each list. */
export const CONTEXT_THREADS = 10
/** The most resolved threads the tab gets; every open one is always sent. */
export const RESOLVED_SHOWN = 50

const last = (list) => list[list.length - 1]
/** The agent wrote last in an open thread, so it is the user's turn. */
export const waitsForUser = (t) => t.state === 'open' && last(t.messages)?.from === 'agent'
/** Only a reply or the user's own resolve shows that the user read a thread. */
export const userKnows = (t) => t.resolvedBy === 'user' || t.messages.some((m) => m.from === 'user')

const text = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new BoardError('invalid_input', name + ' must be a non-empty string.')
  return value.trim()
}
function quickReplies(replies, suggested) {
  if (replies === undefined) {
    if (suggested !== undefined) throw new BoardError('invalid_input', 'suggested must be one of replies.')
    return {}
  }
  if (!Array.isArray(replies) || replies.length > MAX_REPLIES) throw new BoardError('invalid_input', 'replies must be a list of at most ' + MAX_REPLIES + ' short answers.')
  const list = [...new Set(replies.map((r) => text(r, 'Each reply')))]
  if (suggested !== undefined && !list.includes(String(suggested).trim())) throw new BoardError('invalid_input', 'suggested must be one of replies.')
  return { ...(list.length ? { replies: list } : {}), ...(suggested !== undefined ? { suggested: suggested.trim() } : {}) }
}

export function createUpdates({ dataDir, now = () => new Date().toISOString() }) {
  const file = join(dataDir, 'updates.json')
  let state = { format: UPDATES_FORMAT, version: 1, seq: 0, unattended: { all: false, sessions: [] }, threads: [] }
  let broken
  try {
    const read = JSON.parse(readFileSync(file, 'utf8'))
    if (read?.format !== UPDATES_FORMAT || read.version !== 1 || !Array.isArray(read.threads)) throw new Error('not a version 1 ' + UPDATES_FORMAT + ' file')
    state = read
  } catch (error) {
    // A file that cannot be read is never overwritten.
    if (error.code !== 'ENOENT') broken = error.message
  }
  let tail = Promise.resolve()
  /** Changes run one at a time; memory moves only after the file is written. */
  function change(fn) {
    const run = tail.then(async () => {
      if (broken) throw new BoardError('board_unreadable', 'The updates file cannot be read: ' + broken)
      const next = structuredClone(state)
      const result = fn(next)
      await writeJsonAtomic(file, next)
      state = next
      return structuredClone(result)
    })
    tail = run.then(() => {}, () => {})
    return run
  }
  const find = (s, id, sessionId) => {
    const t = s.threads.find((x) => x.id === id)
    if (!t) throw new BoardError('item_unknown', 'No update ' + JSON.stringify(id) + '.')
    if (sessionId !== undefined && t.sessionId !== sessionId) throw new BoardError('invalid_input', id + ' belongs to another session; only that session writes in it.')
    return t
  }
  const reopen = (t) => { t.state = 'open'; delete t.resolvedBy; delete t.reason }
  const close = (t, by, reason) => {
    t.state = 'resolved'
    t.resolvedBy = by
    if (reason) t.reason = reason
    else delete t.reason
  }

  const isUnattended = (sessionId) => state.unattended.all || state.unattended.sessions.includes(sessionId)
  return {
    file,
    isUnattended,
    get: (id) => structuredClone(find(state, id)),
    ofSession: (sessionId) => state.threads.filter((t) => t.sessionId === sessionId),
    view(sessionId) {
      const byTime = [...state.threads].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      return {
        threads: [...byTime.filter((t) => t.state === 'open'), ...byTime.filter((t) => t.state !== 'open').slice(0, RESOLVED_SHOWN)],
        unattended: state.unattended.sessions.includes(sessionId),
        unattendedAll: state.unattended.all,
        ...(broken ? { error: 'The updates file cannot be read: ' + broken } : {}),
      }
    },
    post: (sessionId, a) => change((s) => {
      const at = now()
      const t = { id: 'U' + (s.seq + 1), sessionId, title: text(a.title, 'title'), state: 'open', createdAt: at, updatedAt: at,
        messages: [{ from: 'agent', text: text(a.text, 'text'), at }], ...(a.board ? { board: a.board } : {}), ...quickReplies(a.replies, a.suggested) }
      s.seq += 1
      s.threads.push(t)
      return t
    }),
    agentReply: (sessionId, a) => change((s) => {
      const t = find(s, a.id, sessionId)
      const quick = quickReplies(a.replies, a.suggested)
      const at = now()
      t.messages.push({ from: 'agent', text: text(a.text, 'text'), at })
      delete t.replies
      delete t.suggested
      Object.assign(t, quick)
      reopen(t)
      if (a.title !== undefined) t.title = text(a.title, 'title')
      if (a.resolve === true) close(t, 'agent', a.reason?.trim())
      t.updatedAt = at
      return t
    }),
    agentResolve: (sessionId, a) => change((s) => {
      const t = find(s, a.id, sessionId)
      close(t, 'agent', text(a.reason, 'reason'))
      t.updatedAt = now()
      return t
    }),
    userReply: (id, value, messageId) => change((s) => {
      const t = find(s, id)
      const at = now()
      t.messages.push({ from: 'user', text: text(value, 'text'), at, messageId })
      reopen(t)
      t.updatedAt = at
      return t
    }),
    /** Take back a reply that could not be delivered to the session. */
    undoReply: (id, messageId) => change((s) => {
      const t = find(s, id)
      t.messages = t.messages.filter((m) => m.messageId !== messageId)
      return t
    }),
    userResolve: (id, resolved) => change((s) => {
      const t = find(s, id)
      // The signal the agent gets; undoing a resolve it has not seen yet leaves nothing to tell.
      if (t.signal) delete t.signal
      else t.signal = resolved ? (waitsForUser(t) && t.replies ? 'dismissed' : 'resolved') : 'reopened'
      if (resolved) close(t, 'user')
      else reopen(t)
      t.updatedAt = now()
      return t
    }),
    hasSignals: (sessionId) => state.threads.some((t) => t.sessionId === sessionId && t.signal),
    /** The session's signals not sent yet, as messages; each is handed out once. */
    takeSignals: (sessionId) => change((s) => s.threads.filter((t) => t.sessionId === sessionId && t.signal).map((t) => {
      const message = signalMessage(t)
      delete t.signal
      return message
    })),
    setUnattended: ({ sessionId, all, on }) => change((s) => {
      if (typeof on !== 'boolean') throw new BoardError('invalid_input', 'on must be true or false.')
      if (all === true) s.unattended.all = on
      else {
        const id = text(sessionId, 'sessionId')
        s.unattended.sessions = s.unattended.sessions.filter((x) => x !== id)
        if (on) s.unattended.sessions.push(id)
      }
      return s.unattended
    }),
  }
}

/** What the agent receives when the user answers in a thread. */
export const replyPrompt = (t, value) => 'My reply to update ' + t.id + ' ("' + t.title + '"):\n\n' + value.trim() +
  '\n\n(Answer in that thread with board_updates, not in this chat.)'

export const UNATTENDED = 'UNATTENDED MODE IS ON for this session: nobody is reading this chat. ' +
  'Put everything the user needs to know in an update (board_updates), including answers to messages the user writes in this chat. ' +
  'Write no explanations, summaries or questions as chat text; end the turn with at most one short line naming the updates you wrote, such as "Posted U12." ' +
  'Do not stop to wait for the user and do not use a question popup: ask in an update with quick replies, then go on. ' +
  'If your suggested answer is easy to undo, go ahead with it and say so in the thread. If it is hard to undo, leave that piece and do other work that does not depend on it. ' +
  'The mode stays on until the user turns it off; a message from the user does not end it.'

const SIGNALS = {
  resolved: 'They have seen it and need nothing more there.',
  dismissed: 'They closed it without answering its question: go with your suggestion if it is easy to undo, otherwise leave that piece. Do not ask it again.',
  reopened: 'It is not finished for them. If the thread does not say why, ask there what is missing.',
}
/**
 * What the agent gets when the user resolves or reopens a thread. A
 * system-reminder, because it can be joined to the user's next message, and
 * hooks that read that message (one that wants a whole message, say) leave
 * reminders out.
 */
export function signalMessage(t) {
  const action = t.signal === 'reopened' ? 'reopened' : 'resolved'
  const title = t.title.replace(/[<>]/g, '')
  const text = '<system-reminder>\nSignal: the user ' + action + ' update ' + t.id + ' ("' + title + '"). ' + SIGNALS[t.signal] + ' Do not reply to this signal.\n</system-reminder>'
  return { id: randomUUID(), role: 'user', content: [{ type: 'text', text }],
    source: { kind: 'cockpit-update-signal', form: 'notice', summary: ('You ' + action + ' ' + t.id + ' · ' + title).slice(0, 120), update: t.id, title, action } }
}

/** The per-turn context: the mode, and what the user has and has not seen. */
export function updatesContext(updates, sessionId) {
  const lines = []
  if (updates.isUnattended(sessionId)) lines.push(UNATTENDED)
  const threads = updates.ofSession(sessionId)
  const list = (title, found, say) => {
    if (!found.length) return
    lines.push(title)
    for (const t of found.slice(-CONTEXT_THREADS)) lines.push('- ' + t.id + ' "' + t.title + '"' + say(t))
    if (found.length > CONTEXT_THREADS) lines.push('- and ' + (found.length - CONTEXT_THREADS) + ' older')
  }
  list('Open updates of this session:', threads.filter((t) => t.state === 'open'), (t) => (waitsForUser(t)
    ? (userKnows(t) ? ': waiting for the user; do not ask again' : ': the user has not answered and may not have read it; do not ask again')
    : ': the user wrote last; answer in the thread'))
  list('Resolved by you alone, so the user may not know about them:', threads.filter((t) => t.state === 'resolved' && !userKnows(t)), () => '')
  list('Closed by the user, no answer needed:', threads.filter((t) => t.resolvedBy === 'user').slice(-3), () => '')
  return lines.join('\n')
}

/** The lasting rules, in the system prompt. */
export const UPDATES = 'Updates are threads the user reads on the Board tab, often hours later and without having followed this session. Write them with board_updates; each has an id such as U12, which you and the user use to refer to it. ' +
  'Post one for a finished result, a decision the user must make or should know about, a blocker, or a surprise. Routine progress goes on the board steps, not in updates. ' +
  'Write each for someone who has not seen this chat, earlier updates or your work: say what it is about, what happened and why it matters, in plain words, without names you coined. ' +
  'Start with the result or the question, and keep it under about 120 words; offer the details instead of listing them. Ask one question per thread. One topic is one thread: put new developments and answers in the thread it belongs to. When the user replies in a thread, answer there. Offer quick replies when the answer is a choice, with the one you suggest marked. ' +
  'Assume the user knows only what they replied to or resolved themselves. Anything else, explain again when it matters, and never write as if the user had seen it. Ask a question once. ' +
  'When the user resolves or reopens a thread, you get a signal that says so, starting with "Signal: the user resolved update". It does not wake you: it comes with your next step or turn. Resolved means they have seen it and need nothing more; resolved without answering your question means go with your suggestion if it is easy to undo, otherwise leave that piece. Act on it, do not reply to it. ' +
  'Resolve a thread when it needs nothing more from the user, with a one-line reason. Do not resolve a result or decision the user has not reacted to only to tidy up. ' +
  'When unattended mode is off, answer in the chat as usual and use updates for threads already open. A subagent does not write updates: it reports to its parent.'

export const UPDATES_SPEC = {
  description: 'Threads for the user on the Board tab, for when nobody reads the chat. Works with or without an open board. Actions:\n' +
    '- post: title and text; opens a thread and returns its id. Optional replies (quick answers the user clicks) and suggested.\n' +
    '- reply: id and text; writes in one of this session\'s threads, and reopens it if it was resolved. Optional title, replies, suggested; resolve: true closes it with this message.\n' +
    '- resolve: id and reason (one line).\n' +
    '- read: id for one thread in full, or none for all of this session\'s threads.\n' +
    'Text from the user in a thread is the user\'s message.',
  parameters: {
    action: { type: 'string', enum: ['post', 'reply', 'resolve', 'read'], required: true, description: 'What to do; see the description.' },
    id: { type: 'string', description: 'The thread, such as U12; not for post.' },
    title: { type: 'string', description: 'What the update is about, in one plain line. For a decision, the question itself.' },
    text: { type: 'string', description: 'The message, in plain words for a reader with no context. Short paragraphs; simple Markdown is fine.' },
    replies: { type: 'array', items: { type: 'string' }, description: 'Up to ' + MAX_REPLIES + ' short answers the user can click.' },
    suggested: { type: 'string', description: 'The one of replies you suggest, word for word.' },
    resolve: { type: 'boolean', description: 'With reply: also resolve the thread.' },
    reason: { type: 'string', description: 'Why the thread is resolved, in one line.' },
  },
}

/** The board_updates tool body. boardOf(sessionId) is the key of the board the session has open, kept on a new thread. */
export function createUpdatesTool(updates, boardOf = async () => undefined) {
  return async (args = {}, exec = {}) => {
    try {
      const session = exec?.agent?.session
      if (!session?.id) throw new BoardError('invalid_input', 'Updates need a session.')
      if (session.header?.origin === 'subagent') throw new BoardError('invalid_input', 'A subagent does not write updates: report to the agent that gave you the task.')
      const sid = session.id
      if (args.action === 'post') return { ok: true, thread: await updates.post(sid, { ...args, board: await boardOf(sid) }) }
      if (args.action === 'reply') return { ok: true, thread: await updates.agentReply(sid, args) }
      if (args.action === 'resolve') return { ok: true, thread: await updates.agentResolve(sid, args) }
      if (args.action === 'read') return { ok: true, threads: args.id === undefined ? updates.ofSession(sid) : [updates.get(args.id)] }
      throw new BoardError('invalid_input', 'action must be post, reply, resolve or read.')
    } catch (error) {
      if (error instanceof BoardError) return { ok: false, code: error.code, message: error.message }
      if (typeof error?.code === 'string') return { ok: false, code: 'write_failed', message: error.message }
      throw error
    }
  }
}
