// The Updates half of the Board tab: threads the agent writes for a user who
// is not following the chat, with quick replies, and the Unattended switch.
// An import-free module (client/build.mjs inlines it); React and the host's
// components come in through makeUpdates.
export const UPDATES_CSS = [
  '.dshc-top{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 12px;border-bottom:1px solid var(--dshc-border)}',
  '.dshc-switch{display:inline-flex;align-items:center;gap:8px;font-size:12px;line-height:16px;color:var(--dshc-s);white-space:nowrap}',
  '.dshc-switch[data-on]{color:var(--dshc-p);font-weight:500}',
  '.dshc-n{margin-left:5px;color:var(--dshc-warn);font-weight:500}',
  '.dshc-uptools{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;padding:8px 12px 0}',
  '.dshc-page{max-width:760px;margin:0 auto;padding:24px 16px}',
  '.dshc-page h1{margin:0 12px 12px;font-size:20px;line-height:28px;font-weight:600}',
  '.dshc-global{display:flex;align-items:center;justify-content:space-between;gap:16px;margin:0 12px 8px;padding:12px;border:.5px solid var(--dsw-alias-border-l3,var(--dshc-border));border-radius:var(--dsw-radius-md,8px)}',
  '.dshc-global strong{display:block;font-weight:500}.dshc-global span{color:var(--dshc-s);font-size:12px;line-height:16px}',
  '.dshc-bgroup{display:flex;flex-direction:column;gap:8px}.dshc-bgroup+.dshc-bgroup{margin-top:12px}',
  '.dshc-bh{display:flex;align-items:baseline;gap:6px;margin:0;font-size:13px;line-height:20px;font-weight:600;overflow-wrap:anywhere}.dshc-bh span{font-size:12px;font-weight:400;color:var(--dshc-s)}',
  '.dshc-bs{display:flex;flex-wrap:wrap;gap:2px 12px;margin-top:-6px;font-size:12px;line-height:16px}.dshc-bs:empty{display:none}',
  '.dshc-ups{display:flex;flex-direction:column;gap:8px;padding:8px 12px 12px}',
  '.dshc-up{border:.5px solid var(--dsw-alias-border-l3,var(--dshc-border));border-radius:var(--dsw-radius-md,8px);overflow:hidden}',
  '.dshc-up[data-waiting]{border-color:var(--dshc-warn-mark)}',
  '.dshc-uphd{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 8px;align-items:start;padding:8px 8px 8px 10px;background:var(--dshc-l1);border-bottom:1px solid var(--dshc-border)}',
  '.dshc-upt{font-weight:500;overflow-wrap:anywhere}',
  '.dshc-upid{color:var(--dshc-s);font-weight:400;margin-right:6px}',
  '.dshc-upmeta{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:0 6px;font-size:12px;line-height:16px;color:var(--dshc-s)}',
  '.dshc-uplink{padding:0;border:0;background:none;font:inherit;color:var(--dshc-s);text-decoration:underline;cursor:pointer;text-align:left}',
  '.dshc-upms{display:flex;flex-direction:column;gap:10px;padding:10px}',
  '.dshc-upm{--dsh-content-font-size:13px;--dsh-content-font-size-secondary:12px;overflow-wrap:anywhere;font-size:13px;line-height:20px}.dshc-uptext{white-space:pre-wrap}',
  '.dshc-upm[data-from=user]{align-self:flex-end;max-width:85%;padding:6px 10px;border-radius:var(--dsw-radius-md,8px);background:var(--dshc-l2)}',
  '.dshc-upm *{font-size:13px;line-height:20px}.dshc-upm code,.dshc-upm code *{font-size:12px}',
  '[data-updates-strip] .dshc-go{height:auto;line-height:16px;padding:0 6px}',
  '.dshc-upold{align-self:flex-start}',
  '.dshc-upq{display:flex;flex-wrap:wrap;gap:6px;padding:0 10px 10px}',
  '.dshc-upq .dshc-btn{height:auto;min-height:26px;padding:4px 10px;white-space:normal;text-align:left;line-height:16px}',
  '.dshc-upq .dshc-btn[data-suggested]{border-color:var(--dshc-info)}',
  '.dshc-upq small{font-size:11px;font-weight:400;color:var(--dshc-s)}',
  '.dshc-upf{display:flex;align-items:flex-end;gap:6px;padding:0 10px 10px}',
  '.dshc-upf textarea{flex:1 1 auto;min-width:0;min-height:28px;max-height:160px;resize:none;field-sizing:content;padding:4px 8px;border-radius:var(--dsw-radius-sm,6px);border:.5px solid var(--dsw-alias-border-l3,var(--dshc-border));background:var(--dshc-l0);color:var(--dshc-p);font:inherit;font-size:13px;line-height:18px}',
  '.dshc-upf .dshc-btn{height:28px}',
  '.dshc-btn:disabled{opacity:.5;cursor:default}',
  '.dshc-uperr{margin:0;padding:0 10px 10px;font-size:12px;line-height:16px;color:var(--dshc-err)}',
  '.dshc-reply{display:flex;flex-direction:column;align-items:flex-end;gap:6px}',
  '.dshc-reply-w{max-width:min(calc(var(--dsh-chat-content-width,748px)*.702),82%);min-width:0}',
  '.dshc-reply-b{overflow-wrap:anywhere;text-align:left}',
  '.dshc-reply-h{display:block;padding:0 0 4px;border:0;background:none;font:inherit;font-size:var(--dsh-content-font-size-secondary,13px);line-height:20px;color:var(--dsw-alias-label-secondary);text-align:left;cursor:pointer}',
  '.dshc-reply-h:hover{text-decoration:underline}',
  '.dshc-reply-t{white-space:pre-wrap}',
  '.dshc-reply-at{padding-right:4px;font-size:13px;line-height:24px;color:var(--dsw-alias-label-tertiary)}',
  '.dshc-sig{display:flex;justify-content:flex-end}',
  '.dshc-sig button{display:inline-flex;align-items:center;gap:6px;max-width:82%;padding:3px 10px;border:.5px solid var(--dsw-alias-border-l3);border-radius:999px;corner-shape:round;background:none;font:inherit;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);cursor:pointer}',
  '.dshc-sig button:hover{background:var(--dsw-alias-interactive-bg-hover)}',
  '.dshc-sig svg{flex:none;color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 80%,var(--dsw-alias-label-primary))}.dshc-sig[data-action=reopened] svg{color:inherit}',
  '.dshc-sig span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  '.dshc-done-h{display:flex;align-items:center;gap:4px;padding:4px 0;border:0;background:none;font:inherit;font-size:12px;font-weight:500;color:var(--dshc-s);cursor:pointer}',
].join('\n')

const MARKDOWN_LABELS = { code: { copyLabel: 'Copy', copiedLabel: 'Copied' } }

/** A reply sent from Updates, read back from the message the agent got (replyPrompt in lib/updates.js); null for any other text. */
export function parseReply(text) {
  const m = /^My reply to update (U\d+) \("([^\n]*)"\):\n\n([^]*)\n\n\(Answer in that thread with board_updates, not in this chat\.\)$/.exec(text)
  return m ? { id: m[1], title: m[2], text: m[3] } : null
}
const replyOf = (event) => (event.type === 'user/message' && event.surfaceOp === 'append' && event.data.source?.kind === 'user' && event.data.content?.length === 1 && event.data.content[0].type === 'text'
  ? parseReply(event.data.content[0].text) : null)
/** Claims those messages in the chat, as DSH's own question replies are claimed, so they draw as a card. */
export const REPLY_NODE = 'cockpit-update-reply'
export const replyDefinition = {
  kind: REPLY_NODE,
  target: 'chat',
  match: (event) => (replyOf(event) ? { id: String(event.data.id), role: 'start', exclusive: true } : null),
  start: (_context, { event }) => ({ seq: event.seq, time: event.time, ...replyOf(event) }),
  update: (context) => context.state,
  buildViewNode: (context) => {
    if (context.state === undefined) return null
    const { seq, ...data } = context.state
    const location = context.start?.location ?? { kind: 'unresolved' }
    return { key: context.key, kind: REPLY_NODE, id: context.id, target: 'chat', anchorSeq: seq, location,
      groupTree: location.kind === 'step' && location.step.step === 1 ? 'exchange' : 'input', visibility: 'visible', data }
  },
}

/** The signal of a resolved or reopened thread (signalMessage in lib/updates.js), drawn as one line in the chat. */
export const SIGNAL_NODE = 'cockpit-update-signal'
export const signalDefinition = {
  ...replyDefinition,
  kind: SIGNAL_NODE,
  match: (event) => (event.type === 'user/message' && event.surfaceOp === 'append' && event.data.source?.kind === SIGNAL_NODE ? { id: String(event.data.id), role: 'start', exclusive: true } : null),
  start: (_context, { event }) => ({ seq: event.seq, time: event.time, id: event.data.source.update, title: event.data.source.title, action: event.data.source.action }),
  buildViewNode: (context) => {
    const node = replyDefinition.buildViewNode(context)
    return node && { ...node, kind: SIGNAL_NODE }
  },
}

/** The agent wrote last in an open thread. */
export const threadWaits = (t) => t.state === 'open' && t.messages.length > 0 && t.messages[t.messages.length - 1].from === 'agent'
export const openThreads = (data, sessionId) => (data && data.threads ? data.threads.filter((t) => t.state === 'open' && (sessionId === undefined || t.sessionId === sessionId)) : [])
/** This session's threads first, then the ones waiting for the user, then the newest. */
export function orderThreads(threads, sessionId) {
  const rank = (t) => (t.sessionId === sessionId ? 0 : 2) + (threadWaits(t) ? 0 : 1)
  return [...threads].sort((a, b) => rank(a) - rank(b) || b.updatedAt.localeCompare(a.updatedAt))
}

/** Threads by the board they come from, in the given order; the ones without a board last. */
export function groupByBoard(threads) {
  const groups = new Map()
  for (const t of threads) groups.set(t.board, [...(groups.get(t.board) || []), t])
  const loose = groups.get(undefined)
  groups.delete(undefined)
  return [...[...groups].map(([board, list]) => ({ board, threads: list })), ...(loose ? [{ board: undefined, threads: loose }] : [])]
}

/** The conversations of a board: the ones DSH lists, without subagents, last updated first. */
export const boardConversations = (ids, sessions) => (ids || []).filter((id) => sessions[id] && sessions[id].origin !== 'subagent').sort((a, b) => (sessions[b].updatedAt || 0) - (sessions[a].updatedAt || 0))

export function makeUpdates(React, { primitives, whenText, chevIcon, url, pollMs }) {
  const h = React.createElement
  // One poll per session shown, shared by the tab and the strip above the message box.
  const feeds = new Map()
  function feed(sessionId) {
    let f = feeds.get(sessionId)
    if (f) return f
    f = { state: {}, subs: new Set(), run: 0 }
    const publish = (state) => { f.state = state; for (const fn of f.subs) fn(state) }
    const load = async () => {
      const run = ++f.run
      clearTimeout(f.timer)
      if (!(typeof document !== 'undefined' && document.hidden)) {
        try {
          const res = await fetch(url + '?sessionId=' + encodeURIComponent(sessionId), { cache: 'no-store' })
          const body = await res.json()
          if (run !== f.run) return
          publish(res.ok ? { data: body, error: body.error } : { data: f.state.data, error: body.error })
        } catch (error) {
          if (run !== f.run) return
          publish({ data: f.state.data, error: String(error.message || error) })
        }
      }
      if (f.subs.size && run === f.run) f.timer = setTimeout(load, pollMs)
    }
    f.act = async (body) => {
      const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId, ...body }) })
      const answer = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(answer.error || 'HTTP ' + res.status)
      // Drop an answer already on its way: it may be older than this change.
      f.run += 1
      publish({ data: answer })
      f.timer = setTimeout(load, pollMs)
    }
    f.load = load
    feeds.set(sessionId, f)
    return f
  }
  function useUpdates(sessionId) {
    const f = feed(sessionId)
    const [, draw] = React.useState(0)
    React.useEffect(() => {
      const fn = () => draw((n) => n + 1)
      f.subs.add(fn)
      if (f.subs.size === 1) f.load()
      else fn()
      return () => { f.subs.delete(fn); if (!f.subs.size) { f.run += 1; clearTimeout(f.timer) } }
    }, [sessionId])
    return { ...f.state, act: f.act }
  }

  function Toggle({ label, checked, disabled, title, onChange, bare }) {
    const [error, setError] = React.useState('')
    const change = (on) => { setError(''); Promise.resolve(onChange(on)).catch((e) => setError(e.message)) }
    const Switch = primitives() && primitives().Switch
    return h('label', { className: 'dshc-switch', 'data-on': checked ? '' : undefined, title: error || title },
      bare ? null : label, error ? h('span', { className: 'dshc-err', role: 'alert' }, 'not saved') : null,
      Switch ? h(Switch, { checked, label, disabled, onChange: change })
        : h('input', { type: 'checkbox', role: 'switch', checked, disabled, 'aria-label': label, onChange: (e) => change(e.target.checked) }))
  }

  /** Tasks | Updates, and this session's Unattended switch. */
  function TopBar({ tab, setTab, data, sessionId, act }) {
    const n = openThreads(data, sessionId).length
    const all = Boolean(data && data.unattendedAll)
    const pick = (value, label) => h('button', { type: 'button', 'aria-pressed': tab === value, 'data-board-tab': value, onClick: () => setTab(value) }, label)
    return h('div', { className: 'dshc-top' },
      h('span', { className: 'dshc-vsw', role: 'group', 'aria-label': 'Board tabs' }, pick('tasks', 'Tasks'),
        pick('updates', ['Updates', n ? h('span', { key: 'n', className: 'dshc-n', 'data-open-updates': n }, n) : null])),
      h(Toggle, { label: 'Unattended', checked: all || Boolean(data && data.unattended), disabled: !data || all,
        title: all ? 'On for all sessions: turn that off in HQ' : 'Nobody is reading this chat: the agent writes to Updates instead',
        onChange: (on) => act({ action: 'unattended', on }) }))
  }

  function Thread({ t, now, act, sessionTitle, openSession }) {
    const [draft, setDraft] = React.useState('')
    const [busy, setBusy] = React.useState(false)
    const [error, setError] = React.useState('')
    const [older, setOlder] = React.useState(false)
    const run = async (body, done) => {
      setBusy(true)
      setError('')
      try { await act({ id: t.id, ...body }); if (done) done() } catch (e) { setError(e.message) }
      setBusy(false)
    }
    const send = () => { if (draft.trim() && !busy) run({ action: 'reply', text: draft }, () => setDraft('')) }
    const open = t.state === 'open'
    const cut = !older && t.messages.length > 4 ? t.messages.length - 3 : 0
    return h('article', { className: 'dshc-up', 'data-update': t.id, 'data-state': t.state, 'data-waiting': threadWaits(t) ? '' : undefined, 'aria-label': t.id + ' ' + t.title },
      h('header', { className: 'dshc-uphd' },
        h('span', { className: 'dshc-upt' }, h('span', { className: 'dshc-mono dshc-upid' }, t.id), t.title),
        h('button', { type: 'button', className: 'dshc-btn', disabled: busy, onClick: () => run({ action: open ? 'resolve' : 'reopen' }) }, open ? 'Resolve' : 'Reopen'),
        h('span', { className: 'dshc-upmeta' },
          sessionTitle && !openSession ? h('span', null, sessionTitle) : null,
          sessionTitle && openSession ? h('button', { type: 'button', className: 'dshc-uplink', title: 'Open this session', onClick: openSession }, sessionTitle) : null,
          h('span', null, whenText(t.updatedAt, now)),
          open ? (threadWaits(t) ? null : h('span', null, 'Your reply was sent')) : h('span', null, 'Resolved by ' + (t.resolvedBy === 'user' ? 'you' : 'the agent') + (t.reason ? ': ' + t.reason : '')))),
      h('div', { className: 'dshc-upms' },
        cut ? h('button', { type: 'button', className: 'dshc-uplink dshc-upold', onClick: () => setOlder(true) }, 'Show ' + cut + ' earlier') : null,
        t.messages.slice(cut).map((m, i) => h('div', { key: cut + i, className: 'dshc-upm', 'data-from': m.from, title: whenText(m.at, now) }, m.from === 'agent' && primitives() && primitives().MarkdownText
          ? h(primitives().MarkdownText, { text: m.text, labels: MARKDOWN_LABELS }) : h('span', { className: 'dshc-uptext' }, m.text)))),
      open && threadWaits(t) && t.replies ? h('div', { className: 'dshc-upq' }, t.replies.map((r) => h('button', { key: r, type: 'button', className: 'dshc-btn', disabled: busy, 'data-suggested': r === t.suggested ? '' : undefined, onClick: () => run({ action: 'reply', text: r }) },
        r, r === t.suggested ? h('small', null, 'suggested') : null))) : null,
      h('div', { className: 'dshc-upf' },
        h('textarea', { rows: 1, value: draft, placeholder: 'Reply…', 'aria-label': 'Reply to ' + t.id, onChange: (e) => setDraft(e.target.value),
          onKeyDown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !(e.nativeEvent && e.nativeEvent.isComposing)) { e.preventDefault(); send() } } }),
        h('button', { type: 'button', className: 'dshc-btn', disabled: busy || !draft.trim(), onClick: send }, 'Send')),
      error ? h('p', { className: 'dshc-uperr', role: 'alert' }, error) : null)
  }

  /** The threads of one session, or of every session (no sessionId), the open ones first. */
  function UpdatesView({ data, error, act, sessionId, now, titles, sessions, openSession, openPage }) {
    const [showDone, setShowDone] = React.useState(false)
    if (!data) return h('p', { className: 'dshc-msg', role: error ? 'alert' : undefined }, error ? 'Updates unavailable: ' + error : 'Loading updates…')
    const mine = data.threads.filter((t) => sessionId === undefined || t.sessionId === sessionId)
    const open = orderThreads(mine.filter((t) => t.state === 'open'), sessionId)
    const done = mine.filter((t) => t.state !== 'open')
    const card = (t) => h(Thread, { key: t.id, t, now, act, sessionTitle: sessionId !== undefined ? undefined : t.sessionId in titles ? titles[t.sessionId] || 'Untitled session' : 'Session no longer listed',
      openSession: sessionId === undefined && t.sessionId in titles ? () => openSession(t.sessionId) : undefined })
    // HQ groups by board; one session's list needs none.
    const cards = (list) => (sessionId === undefined && data.boardSessions
      ? groupByBoard(list).map((g) => h('section', { key: 'b:' + (g.board ?? ''), className: 'dshc-bgroup', 'data-board': g.board ?? '', 'aria-label': g.board ?? 'No board' },
        h('h2', { className: 'dshc-bh' }, g.board ?? 'No board', h('span', null, g.threads.length)),
        g.board === undefined ? null : h('div', { className: 'dshc-bs' }, boardConversations(data.boardSessions[g.board], sessions).map((id) => h('button', { key: id, type: 'button', className: 'dshc-uplink', 'data-conversation': id, title: 'Open this conversation, last updated ' + whenText(new Date(sessions[id].updatedAt).toISOString(), now), onClick: () => openSession(id) }, titles[id] || 'Untitled session'))),
        g.threads.map(card)))
      : list.map(card))
    return h('div', { 'data-updates': '' },
      openPage ? h('div', { className: 'dshc-uptools' }, h('button', { type: 'button', className: 'dshc-uplink', 'data-all-updates': '', onClick: openPage }, 'All sessions in HQ ›')) : null,
      error ? h('p', { className: 'dshc-msg dshc-err', role: 'alert' }, error) : null,
      h('div', { className: 'dshc-ups' },
        open.length ? cards(open) : h('p', { className: 'dshc-agnote' }, 'No open updates.'),
        done.length ? h('button', { type: 'button', className: 'dshc-done-h', 'aria-expanded': showDone, onClick: () => setShowDone(!showDone) }, chevIcon(showDone), 'Resolved ' + done.length) : null,
        showDone ? cards(done) : null))
  }

  /** The page behind the sidebar's HQ entry: the switch for all sessions, and every session's threads. */
  function UpdatesPage({ now, titles, sessions, openSession }) {
    const { data, error, act } = useUpdates('')
    return h('div', { className: 'dshc-page', 'data-updates-page': '' },
      h('h1', null, 'HQ'),
      data ? h('section', { className: 'dshc-global', 'aria-label': 'Unattended' },
        h('div', null, h('strong', null, 'All sessions unattended'),
          h('span', null, data.unattendedAll ? 'On: every session writes its updates here instead of in its chat.' : 'Off: each session follows the switch on its own Board tab.')),
        h(Toggle, { bare: true, label: 'All sessions unattended', checked: data.unattendedAll, onChange: (on) => act({ action: 'unattended', all: true, on }) })) : null,
      h(UpdatesView, { data, error, act, now, titles, sessions, openSession }))
  }

  /** The sidebar entry's count: threads waiting for the user, in every session. */
  function UpdatesBadge() {
    const { data } = useUpdates('')
    const n = data ? data.threads.filter(threadWaits).length : 0
    return n ? h('span', { 'data-updates-badge': n, 'aria-label': n + ' waiting for you' }, n) : null
  }

  /** Your reply to an update, in the chat: which update, then only what you wrote. */
  function ReplyCard({ data, openUpdates }) {
    const Bubble = (primitives() && primitives().UserMessageBubble) || 'div'
    const at = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', hour12: false }).format(data.time)
    return h('div', { className: 'dshc-reply', 'data-update-reply': data.id, role: 'group', 'aria-label': 'Your reply to ' + data.id },
      h('div', { className: 'dshc-reply-w' }, h(Bubble, { className: 'dshc-reply-b' },
        h('button', { type: 'button', className: 'dshc-reply-h', title: 'Open Updates', onClick: openUpdates }, 'Reply to ' + data.id + ' · ' + data.title),
        h('div', { className: 'dshc-reply-t' }, data.text))),
      h('span', { className: 'dshc-reply-at' }, at))
  }

  /** "✓ You resolved U5 · title", in the chat where the agent got it. */
  function SignalLine({ data, openUpdates }) {
    const Icon = primitives() && primitives()[data.action === 'reopened' ? 'IconRefreshOutlineRegular' : 'IconCheckCircleOutlineRegular']
    return h('div', { className: 'dshc-sig', 'data-update-signal': data.id, 'data-action': data.action },
      h('button', { type: 'button', title: 'Open Updates', onClick: openUpdates }, Icon ? h(Icon, { size: 14 }) : null, h('span', null, 'You ' + data.action + ' ' + data.id + ' · ' + data.title)))
  }

  /** One line above the message box while the session is unattended or has open updates. */
  function UpdatesStrip({ data, sessionId, open }) {
    if (!data) return null
    const n = openThreads(data, sessionId).length
    const on = data.unattended || data.unattendedAll
    if (!on && !n) return null
    const words = [on ? 'Unattended: answers go to Updates' : '', n ? n + ' open update' + (n === 1 ? '' : 's') : ''].filter(Boolean).join(' · ')
    return h('div', { 'data-dsh-cockpit-dock': '', 'data-updates-strip': '' },
      h('div', { className: 'dshc-strip', role: 'button', tabIndex: 0, 'aria-label': words + ' · Updates', onClick: open, onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open() } } },
        h('span', { className: 'dshc-focus dshc-trunc' }, words), h('span', { className: 'dshc-go' }, 'Updates ›')))
  }
  return { useUpdates, TopBar, UpdatesView, UpdatesPage, UpdatesBadge, UpdatesStrip, ReplyCard, SignalLine }
}
