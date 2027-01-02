// HQ, the left sidebar's page: the updates and the open ideas of every board,
// by project. An import-free module (client/build.mjs inlines it); the host's
// half is lib/hq.js, and the cards and counts come from makeUpdates.
export const HQ_CSS = [
  '.dshc-hq{container:dshc-hq/inline-size;padding:24px 16px}.dshc-hqin{max-width:1028px;margin:0 auto}.dshc-hqin h1{margin:0 12px 4px;font-size:20px;line-height:28px;font-weight:600}',
  '.dshc-hqbar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;margin:0 0 12px;padding:8px 12px}',
  '.dshc-hqbar .dshc-vsw button{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 12px;font-size:13px}.dshc-hqbar .dshc-n,.dshc-pjh .dshc-n,.dshc-bline>.dshc-n{margin:0}',
  '.dshc-pi{display:inline-flex;flex:none;width:14px;height:14px}.dshc-pi svg{width:14px;height:14px}',
  '.dshc-hqgrid{display:grid;grid-template-columns:224px minmax(0,1fr);gap:0 24px;padding:0 12px 24px 4px}.dshc-hqmain{display:flex;flex-direction:column;gap:28px;min-width:0}',
  // The projects: a name and two fixed columns of numbers, under the icons that say what they count.
  '.dshc-pl{display:flex;flex-direction:column;gap:2px;align-self:start;position:sticky;top:60px;max-height:calc(100vh - 72px);overflow-y:auto}',
  '.dshc-pl button{display:flex;flex:none;align-items:center;gap:8px;width:100%;height:32px;padding:0 8px;border:0;border-radius:var(--dsw-radius-md,8px);background:none;font:inherit;font-size:13px;color:var(--dshc-p);text-align:left;cursor:pointer}',
  '.dshc-pl button:hover{background:var(--dshc-l1)}.dshc-pl button[aria-current]{background:var(--dshc-l2);font-weight:500}.dshc-pl .dshc-trunc,.dshc-pmi .dshc-trunc{flex:1}',
  '.dshc-plh{display:flex;justify-content:flex-end;padding:0 8px 2px}',
  '.dshc-pair{display:inline-flex;flex:none;gap:8px}.dshc-pc{display:inline-flex;align-items:center;justify-content:flex-end;gap:4px;width:24px;font-size:12px;line-height:16px;font-weight:400;font-variant-numeric:tabular-nums;color:var(--dshc-s)}.dshc-pc[data-ask]{color:var(--dshc-warn);font-weight:500}',
  '.dshc-plm{display:none;margin-bottom:16px}.dshc-plb{display:flex;align-items:center;gap:10px;max-width:100%;height:36px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l3,var(--dshc-border));border-radius:var(--dsw-radius-md,8px);background:none;font:inherit;font-size:13px;font-weight:500;color:var(--dshc-p);cursor:pointer}.dshc-plb>svg{flex:none}.dshc-plb .dshc-pc{width:auto}',
  '.dshc-pmi{display:flex;align-items:center;gap:12px;width:min(244px,70vw)}',
  '.dshc-pj{display:flex;flex-direction:column;gap:20px}.dshc-pjh{display:flex;align-items:center;gap:8px;margin:0;padding-bottom:8px;border-bottom:1px solid var(--dshc-border);font-size:15px;line-height:22px;font-weight:600}.dshc-pjh svg{flex:none}.dshc-pjh .dshc-n{font-size:13px}',
  '.dshc-pj .dshc-bgroup+.dshc-bgroup{margin-top:0}',
  // A board's line: its name, its count, and as many of its conversations as fit.
  '.dshc-bline{display:flex;align-items:baseline;gap:6px;min-width:0;line-height:20px}.dshc-bname{flex:0 1 auto;min-width:0;max-width:60%;margin:0;font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dshc-bline>.dshc-n{font-size:12px}',
  '.dshc-alldone{display:inline-flex;flex:none;align-items:baseline;gap:4px;margin-left:4px;font-size:12px;line-height:16px;color:var(--dshc-s)}.dshc-alldone svg{align-self:center;color:var(--dshc-ok-mark)}',
  '.dshc-cvs{position:relative;display:flex;flex:1;align-items:baseline;gap:12px;min-width:0;margin-left:10px;font-size:12px;line-height:16px;white-space:nowrap}.dshc-cvm{position:absolute;visibility:hidden;display:flex;gap:12px;width:0;height:0;overflow:hidden}.dshc-cv{flex:none;max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  '.dshc-cvmore{padding:0 6px;border:0;border-radius:6px;background:var(--dshc-l2);font:inherit;color:var(--dshc-s);cursor:pointer}.dshc-cvlist{max-width:340px}',
  '.dshc-ideas{list-style:none;margin:0;padding:0;border:.5px solid var(--dsw-alias-border-l3,var(--dshc-border));border-radius:var(--dsw-radius-md,8px);overflow:hidden}.dshc-idea{padding:8px 8px 8px 12px}.dshc-idea+.dshc-idea{border-top:1px solid var(--dshc-border)}',
  '.dshc-ideat{padding-right:4px;font-size:13px;line-height:20px;white-space:pre-wrap;overflow-wrap:anywhere}.dshc-idean{margin-top:4px;padding-inline-start:8px;border-inline-start:2px solid var(--dshc-border);font-size:12px;line-height:18px;color:var(--dshc-s);overflow-wrap:anywhere}',
  '.dshc-ideaf{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 8px;margin-top:4px;font-size:12px;line-height:16px;color:var(--dshc-s)}.dshc-ideaa{display:flex;gap:6px;margin-left:auto}.dshc-quiet{border-color:transparent;color:var(--dshc-s)}',
  '.dshc-idea[data-dropped] .dshc-ideat{color:var(--dshc-s);text-decoration:line-through;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dshc-idea .dshc-uperr{padding:4px 0 0}',
  // A session that waits for an approval: orange, as an update that needs the user.
  '.dshc-waits{display:flex;flex-direction:column;gap:8px}.dshc-wait{display:flex;align-items:center;gap:8px;width:100%;min-height:36px;padding:6px 12px;border:1px solid var(--dshc-warn-mark);border-radius:var(--dsw-radius-md,8px);background:none;font:inherit;font-size:13px;line-height:20px;color:var(--dshc-p);text-align:left;cursor:pointer}.dshc-wait:hover{background:var(--dshc-l1)}.dshc-wait svg{flex:none;color:var(--dshc-warn-mark)}.dshc-wait b{font-weight:500}.dshc-wait>span:nth-of-type(2){flex:1;min-width:0;overflow-wrap:anywhere}.dshc-wait .dshc-go{color:var(--dshc-s);font-size:12px}',
  '.dshc-unl{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:8px;font-size:14px;line-height:22px}',
  '.dshc-rf-note{margin-top:6px;font-size:var(--dsh-content-font-size-secondary,13px);line-height:20px;color:var(--dsw-alias-label-secondary)}',
  '.dshc-rf-more{display:flex;align-items:center;gap:4px;margin:8px 0 0 -3px;padding:0;border:0;background:none;font:inherit;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);cursor:pointer}',
  '.dshc-rf-dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 12px;margin:6px 0 0;font-size:12px;line-height:18px}.dshc-rf-dl dt{color:var(--dsw-alias-label-secondary)}.dshc-rf-dl dd{margin:0}',
  '@media (max-height:480px){.dshc-pl{top:12px;max-height:calc(100vh - 24px)}}',
  '@container dshc-hq (max-width:720px){.dshc-hqgrid{display:block;padding:0 12px 24px}.dshc-pl{display:none}.dshc-plm{display:block}}',
].join('\n')

/** The opening message of a session started with Refine in HQ (refinePrompt in lib/hq.js); null for any other text. */
export function parseRefine(text) {
  const m = /^Refine idea (i\d+) from the Inbox of the board "([^\n]*)" with the cockpit-refine skill:\n\n([^]*)\n\nContext:\n((?:- [^\n]*\n?)+)$/.exec(text)
  if (!m) return null
  const note = /^([^]*)\n\nNote: ([^\n]*)$/.exec(m[3])
  // DSH turns the mention of a session into its plain name once the agent has the copy.
  const plain = (l) => l.replace(/@\[((?:\\.|[^\]\\])*)\]\(dsh-session:[^)]*\)/g, (_, name) => '@' + name.replace(/\\(.)/g, '$1'))
  return { id: m[1], board: m[2], text: note ? note[1] : m[3], ...(note ? { note: note[2] } : {}), rows: m[4].trim().split('\n').map((l) => /^- ([^:]*): (.*)$/.exec(plain(l))).filter(Boolean).map((r) => [r[1], r[2]]) }
}

const NONE = ''
/**
 * What the page draws: one entry per project, in the host's order, each with its boards in that order.
 * An older host sends no hq: then every update is in one unnamed project, and there are no ideas.
 */
export function hqModel(data, { threadWaits, isAsk }) {
  const hq = data.hq || { projects: [{ id: NONE, name: 'No project' }], boards: [], threads: {}, waiting: [] }
  const boards = new Map(hq.boards.map((b) => [b.key, b]))
  const groups = new Map(hq.projects.map((p) => [p.id, { ...p, boards: new Map(), waiting: [], resolved: [] }]))
  const group = (id) => { if (!groups.has(id)) groups.set(id, { id, name: id || 'No project', boards: new Map(), waiting: [], resolved: [] }); return groups.get(id) }
  const board = (p, key) => { if (!p.boards.has(key)) p.boards.set(key, { key, items: [], sessions: [], ...boards.get(key), threads: [] }); return p.boards.get(key) }
  for (const b of hq.boards) board(group(b.project ?? NONE), b.key)
  for (const t of data.threads) {
    const p = group((boards.has(t.board) ? boards.get(t.board).project : (hq.threads || {})[t.id]) ?? NONE)
    if (t.state === 'open') board(p, t.board).threads.push(t)
    else p.resolved.push(t)
  }
  for (const w of hq.waiting) group(w.project ?? NONE).waiting.push(w)
  const projects = [...groups.values()].map((p) => {
    // The updates without a board come last.
    const list = [...p.boards.values()].sort((a, b) => (a.key === undefined) - (b.key === undefined))
    const threads = list.flatMap((b) => b.threads)
    return { ...p, boards: list,
      up: threads.filter(threadWaits).length + p.waiting.length,
      asks: threads.filter(isAsk).length + p.waiting.length,
      ideas: list.reduce((n, b) => n + b.items.filter((i) => i.dropped === undefined).length, 0),
      shown: Boolean(threads.length || p.waiting.length || list.some((b) => b.items.length)) }
  })
  return { projects, all: projects.reduce((s, p) => ({ up: s.up + p.up, asks: s.asks + p.asks, ideas: s.ideas + p.ideas }), { up: 0, asks: 0, ideas: 0 }) }
}

export const ideaAge = (iso, now) => {
  const d = Math.floor((now - Date.parse(iso)) / 864e5)
  return !(d >= 0) ? (d < 0 ? 'today' : '') : d < 1 ? 'today' : d < 2 ? 'yesterday' : d < 14 ? d + ' days ago' : d < 60 ? Math.floor(d / 7) + ' weeks ago' : Math.floor(d / 30) + ' months ago'
}

const CHOICE = 'dsh-cockpit.hq.project'
function readChoice() { try { const c = JSON.parse(localStorage.getItem(CHOICE)); return c && typeof c.id === 'string' ? c : null } catch { return null } }
function keepChoice(c) { try { if (c) localStorage.setItem(CHOICE, JSON.stringify(c)); else localStorage.removeItem(CHOICE) } catch {} }

export function makeHq(React, { primitives, chevIcon, warnIcon, trayIcon, ui, rules }) {
  const h = React.createElement
  const { useUpdates, Toggle, Thread, UpdateCount } = ui
  const { boardConversations, orderThreads } = rules
  const host = (name) => (primitives() || {})[name]
  const icon = (name, size = 16) => { const I = host(name); return I ? h(I, { size }) : null }
  const mail = () => h('span', { className: 'dshc-pi', 'aria-hidden': true }, icon('IconMailUnreadOutlineRegular', 14))
  const tray = () => h('span', { className: 'dshc-pi', 'aria-hidden': true }, trayIcon())
  const count = (n, one) => n + ' ' + one + (n === 1 ? '' : 's')
  const upWords = (c) => count(c.up, 'update') + ', ' + (c.asks ? c.asks + (c.asks === 1 ? ' needs you' : ' need you') : 'only news')
  const inWords = (c) => count(c.ideas, 'idea') + ' in the inbox'
  const short = (n) => (n > 99 ? '99+' : n)

  /** A project's two numbers, in fixed columns; nothing stands for zero. */
  function Pair({ c, icons }) {
    const one = (n, words, ask, i) => h('span', { className: 'dshc-pc', 'data-ask': ask ? '' : undefined, ...(n ? { role: 'img', title: words, 'aria-label': ' ' + words } : {}) }, n ? [icons ? h('span', { key: 'i', className: 'dshc-pi' }, i) : null, short(n)] : null)
    return h('span', { className: 'dshc-pair' }, one(c.up, upWords(c), c.asks, mail()), one(c.ideas, inWords(c), false, tray()))
  }
  const Heads = () => h('span', { className: 'dshc-pair' }, h('span', { className: 'dshc-pc', title: 'Updates' }, mail()), h('span', { className: 'dshc-pc', title: 'Ideas in the inbox' }, tray()))

  /** A board's conversations, latest first: as many as fit on its line, the rest in a menu. */
  function Links({ ids, titles, openSession }) {
    const box = React.useRef(null)
    const [n, setN] = React.useState(ids.length)
    const [open, setOpen] = React.useState(false)
    const names = ids.map((id) => titles[id] || 'Untitled session')
    React.useLayoutEffect(() => {
      const el = box.current
      if (!el || typeof ResizeObserver === 'undefined') return undefined
      const fit = () => {
        const widths = [...el.querySelectorAll('[data-measure]')].map((x) => x.getBoundingClientRect().width)
        let used = 0, k = 0
        while (k < widths.length) {
          const next = used + (k ? 12 : 0) + widths[k]
          // Room for "+12" unless this is the last one.
          if (next + (k + 1 < widths.length ? 46 : 0) > el.clientWidth) break
          used = next
          k += 1
        }
        setN(k)
      }
      fit()
      const observer = new ResizeObserver(fit)
      observer.observe(el)
      return () => observer.disconnect()
    }, [names.join('\n')])
    const link = (id, i, measure) => h('button', { key: (measure ? 'm' : '') + id, type: 'button', className: 'dshc-uplink dshc-cv', title: names[i], ...(measure ? { 'data-measure': '', tabIndex: -1 } : { 'data-conversation': id, onClick: () => openSession(id) }) }, names[i])
    const Menu = host('Menu')
    const rest = ids.length - n
    const more = count(rest, n ? 'more conversation' : 'conversation')
    return h('span', { className: 'dshc-cvs', ref: box }, h('span', { className: 'dshc-cvm', 'aria-hidden': true }, ids.map((id, i) => link(id, i, true))),
      ids.slice(0, n).map((id, i) => link(id, i)),
      rest > 0 && Menu ? h(Menu, { open, onClose: () => setOpen(false), onSelect: (id) => { setOpen(false); openSession(id) }, align: 'end', compact: true, maxVisibleRows: 10, listClassName: 'dshc-cvlist',
        items: ids.slice(n).map((id, i) => ({ id, label: names[n + i] })),
        anchor: h('button', { type: 'button', className: 'dshc-cvmore', 'aria-haspopup': 'menu', 'aria-expanded': open, title: more, 'aria-label': more, onClick: () => setOpen(!open) }, n ? '+' + rest : more) }) : null)
  }

  function BoardLine({ b, sessions, titles, openSession, counted, done }) {
    return h('div', { className: 'dshc-bline' }, h('h3', { className: 'dshc-bname', title: b.key }, b.key ?? 'No board'), counted,
      done && b.total > 0 && b.done === b.total ? h('span', { className: 'dshc-alldone', title: 'Every step of this board is done, so nobody may open it again' }, icon('IconCheckCircleOutlineRegular', 12), b.total === 1 ? 'Its step is done' : 'All ' + b.total + ' steps done') : null,
      b.key === undefined ? null : h(Links, { ids: boardConversations(b.sessions, sessions), titles, openSession }))
  }

  /** One open idea; a dropped one stays a moment with Undo. */
  function Idea({ i, board, now, act, refine, canRefine }) {
    const [busy, setBusy] = React.useState('')
    const [error, setError] = React.useState('')
    const run = async (what, fn) => {
      setBusy(what)
      setError('')
      try { await fn() } catch (e) { setError(e.message) }
      setBusy('')
    }
    const button = (label, quiet, onClick, title) => h('button', { type: 'button', className: 'dshc-btn' + (quiet ? ' dshc-quiet' : ''), disabled: Boolean(busy), onClick, title }, label)
    const dropped = i.dropped !== undefined
    return h('li', { className: 'dshc-idea', 'data-idea': board + ' ' + i.id, 'data-dropped': dropped ? '' : undefined },
      h('div', { className: 'dshc-ideat', dir: 'auto' }, i.text),
      i.note && !dropped ? h('div', { className: 'dshc-idean', dir: 'auto' }, i.note) : null,
      h('div', { className: 'dshc-ideaf' }, h('span', null, [i.id, dropped ? 'dropped' : ideaAge(i.addedAt, now)].filter(Boolean).join(' · ')),
        h('span', { className: 'dshc-ideaa' }, dropped ? button('Undo', false, () => run('undo', () => act({ action: 'undrop', board, item: i.id })))
          : [h(React.Fragment, { key: 'd' }, button('Drop', true, () => run('drop', () => act({ action: 'drop', board, item: i.id })), 'It will not be done. It stays on the board as dropped.')),
            canRefine ? h(React.Fragment, { key: 'r' }, button(i.refining ? 'Open refining session' : busy === 'refine' ? 'Starting…' : 'Refine in new session', false, () => run('refine', () => refine(board, i.id)), i.refining ? 'A session is already turning this idea into steps with you' : 'Open a new session in this project that turns the idea into steps with you')) : null])),
      error ? h('p', { className: 'dshc-uperr', role: 'alert' }, error) : null)
  }

  /** "<session> is waiting for your approval", from DSH's own pending requests. */
  function Wait({ w, titles, openSession }) {
    return h('button', { type: 'button', className: 'dshc-wait', 'data-waiting-session': w.sessionId, onClick: () => openSession(w.sessionId) }, h('span', { className: 'dshc-pi' }, warnIcon()),
      h('span', null, h('b', null, titles[w.sessionId] || 'Untitled session'), ' is waiting for your ' + w.kind), h('span', { className: 'dshc-go' }, 'Open ›'))
  }

  const TITLE = 'Turn on unattended for all sessions?'
  function AllDialog({ open, own, close, confirm }) {
    const Modal = host('Modal'), Button = host('Button')
    if (!Modal || !Button) return null
    return h(Modal, { open, onClose: close, title: TITLE, closeLabel: 'Close',
      footer: h(React.Fragment, null, h(Button, { variant: 'outline', onClick: close }, 'Cancel'), h(Button, { variant: 'primary', 'data-modal-autofocus': '', onClick: confirm }, 'Turn on for all')) },
    h('ul', { className: 'dshc-unl' },
      h('li', null, 'In every session, new ones too, agents put news and questions in Updates and do not stop to wait for you.'),
      h('li', null, 'What you ask in a chat is still answered in that chat.'),
      h('li', null, 'Approvals do not change: they still wait for you in their session. HQ lists the sessions that wait.'),
      h('li', null, 'When you turn this off, sessions go back to how they were.' + (own ? ' The ' + (own === 1 ? 'one' : own) + ' you switched on ' + (own === 1 ? 'by itself stays' : 'one by one stay') + ' on.' : ''))))
  }

  function HqPage({ now, titles, sessions, openSession }) {
    const { data, error, act } = useUpdates('')
    const [tab, setTab] = React.useState('updates')
    const [chosen, setChosen] = React.useState(readChoice)
    const [showDone, setShowDone] = React.useState(false)
    const [asking, setAsking] = React.useState(false)
    const [picking, setPicking] = React.useState(false)
    if (!data) return h('div', { className: 'dshc-hq', 'data-updates-page': '' }, h('div', { className: 'dshc-hqin' }, h('h1', null, 'HQ'), h('p', { className: 'dshc-msg', role: error ? 'alert' : undefined }, error ? 'HQ unavailable: ' + error : 'Loading…')))
    const { projects, all } = hqModel(data, rules)
    const choose = (c) => { setChosen(c); keepChoice(c); setPicking(false) }
    // A chosen project with nothing left keeps its row, so the choice can be seen and changed.
    const known = chosen && (projects.find((p) => p.id === chosen.id) || { ...chosen, up: 0, asks: 0, ideas: 0, boards: [], waiting: [], resolved: [] })
    const rows = projects.filter((p) => p.shown || (known && p.id === known.id))
    if (known && !rows.some((p) => p.id === known.id)) rows.push(known)
    const shown = known ? [known] : rows
    const named = Boolean(data.hq)
    const entries = [{ name: 'Show all', ...all }, ...(named ? rows : [])]
    const key = (e) => (e.id === undefined ? 'all' : 'p' + e.id)
    const current = known ? key(known) : 'all'
    const pick = (e) => choose(e.id === undefined ? null : { id: e.id, name: e.name })
    const own = ((data.hq || {}).unattended || []).filter((id) => sessions[id]).length
    const turn = (on) => act({ action: 'unattended', all: true, on })
    const Menu = host('Menu')
    const resolved = shown.flatMap((p) => p.resolved)
    const waits = tab === 'updates' ? shown.flatMap((p) => p.waiting) : []
    const thread = (t) => h(Thread, { key: t.id, t, now, act, sessionTitle: t.sessionId in titles ? titles[t.sessionId] || 'Untitled session' : 'Session no longer listed', openSession: t.sessionId in titles ? () => openSession(t.sessionId) : undefined })
    const refine = async (board, item) => {
      const b = data.hq.boards.find((x) => x.key === board)
      const made = await act({ action: 'refine', board, item, conversations: boardConversations(b.sessions, sessions).slice(0, 12) })
      if (made && made.sessionId) openSession(made.sessionId)
    }
    const tabButton = (value, i, label, n, words, ask) => h('button', { type: 'button', 'aria-pressed': tab === value, 'data-hq-tab': value, onClick: () => setTab(value) }, i, label, n ? h('span', { className: ask ? 'dshc-n' : 'dshc-n dshc-nq', role: 'img', title: words, 'aria-label': ' ' + words }, n) : null)
    const body = shown.map((p) => {
      const boards = p.boards.filter((b) => (tab === 'updates' ? b.threads.length : b.items.length))
      if (!boards.length) return null
      return h('section', { key: 'p' + p.id, className: 'dshc-pj', 'data-project': p.name, 'aria-label': p.name },
        known || !named ? null : h('h2', { className: 'dshc-pjh', title: p.id }, icon('IconFolderOpenOutlineRegular'), h('span', { className: 'dshc-trunc' }, p.name),
          tab === 'updates' ? h(UpdateCount, { threads: boards.flatMap((b) => b.threads), waiting: p.waiting.length }) : p.ideas ? h('span', { className: 'dshc-n dshc-nq', title: inWords(p) }, p.ideas) : null),
        boards.map((b) => h('section', { key: 'b' + (b.key ?? ''), className: 'dshc-bgroup', 'data-board': b.key ?? '', 'aria-label': b.key ?? 'No board' },
          h(BoardLine, { b, sessions, titles, openSession, done: tab === 'inbox', counted: tab === 'updates' ? h(UpdateCount, { threads: b.threads }) : h('span', { className: 'dshc-n dshc-nq' }, b.items.filter((i) => i.dropped === undefined).length || '') }),
          tab === 'updates' ? orderThreads(b.threads).map(thread)
            : h('ul', { className: 'dshc-ideas' }, b.items.map((i) => h(Idea, { key: i.id, i, board: b.key, now, act, refine, canRefine: data.hq.canRefine }))))))
    }).filter(Boolean)
    return h('div', { className: 'dshc-hq', 'data-updates-page': '' }, h('div', { className: 'dshc-hqin' },
      h('h1', null, 'HQ'),
      h('div', { className: 'dshc-hqbar dshc-sticky' },
        h('span', { className: 'dshc-vsw', role: 'group', 'aria-label': 'HQ' }, tabButton('updates', mail(), 'Updates', all.up, upWords(all), all.asks), tabButton('inbox', tray(), 'Inbox', all.ideas, inWords(all))),
        h(Toggle, { label: 'All sessions unattended', checked: Boolean(data.unattendedAll), title: data.unattendedAll ? 'On: the agents\' news and questions come here' : 'For when you are not following the chats: every agent puts news and questions here',
          onChange: (on) => (on && host('Modal') && host('Button') ? setAsking(true) : turn(on)) })),
      error ? h('p', { className: 'dshc-msg dshc-err', role: 'alert' }, error) : null,
      h('div', { className: 'dshc-hqgrid' },
        h('nav', { className: 'dshc-pl', 'aria-label': 'Projects' }, h('div', { className: 'dshc-plh' }, h(Heads)),
          entries.map((e) => h('button', { key: key(e), type: 'button', 'aria-current': key(e) === current ? 'true' : undefined, 'data-pick': e.name, onClick: () => pick(e) }, h('span', { className: 'dshc-trunc', title: e.id || e.name }, e.name), h(Pair, { c: e })))),
        Menu ? h('div', { className: 'dshc-plm' }, h(Menu, { open: picking, onClose: () => setPicking(false), selectedId: current, align: 'start', selection: 'fill', maxVisibleRows: 12, onSelect: (id) => { const e = entries.find((x) => key(x) === id); if (e) pick(e) },
          items: [{ id: 'heads', disabled: true, label: h('span', { className: 'dshc-pmi', 'data-dsh-cockpit-card': '' }, h('span', { className: 'dshc-trunc' }, 'Projects'), h(Heads)) },
            ...entries.map((e) => ({ id: key(e), label: h('span', { className: 'dshc-pmi', 'data-dsh-cockpit-card': '' }, h('span', { className: 'dshc-trunc' }, e.name), h(Pair, { c: e })) }))],
          anchor: h('button', { type: 'button', className: 'dshc-plb', 'aria-haspopup': 'menu', 'aria-expanded': picking, onClick: () => setPicking(!picking) }, h('span', { className: 'dshc-trunc' }, known ? known.name : 'Show all'), h(Pair, { c: known || all, icons: true }), icon('IconChevronDownOutlineRegular', 14)) })) : null,
        h('div', { className: 'dshc-hqmain' },
          waits.length ? h('div', { className: 'dshc-waits' }, waits.map((w) => h(Wait, { key: w.sessionId + w.kind, w, titles, openSession }))) : null,
          body.length ? body : waits.length ? null : h('p', { className: 'dshc-agnote' }, tab === 'updates' ? 'Nothing needs you.' : named ? 'No open ideas.' : 'Restart DSH to see the ideas of every board here.'),
          tab === 'updates' && resolved.length ? h('button', { type: 'button', className: 'dshc-done-h', 'aria-expanded': showDone, onClick: () => setShowDone(!showDone) }, chevIcon(showDone), 'Resolved ' + resolved.length) : null,
          tab === 'updates' && showDone ? resolved.map(thread) : null)),
      h(AllDialog, { open: asking, own, close: () => setAsking(false), confirm: () => { setAsking(false); turn(true) } })))
  }

  /** The opening card of a session started with Refine: the idea, and behind it what else the agent got. */
  function RefineCard({ data, openInbox }) {
    const [open, setOpen] = React.useState(false)
    const Bubble = host('UserMessageBubble') || 'div'
    const at = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', hour12: false }).format(data.time)
    return h('div', { className: 'dshc-reply', 'data-refine': data.id, role: 'group', 'aria-label': 'Refine idea ' + data.id },
      h('div', { className: 'dshc-reply-w' }, h(Bubble, { className: 'dshc-reply-b' },
        h('button', { type: 'button', className: 'dshc-reply-h', title: 'Open the Inbox', onClick: openInbox }, 'Refine idea ' + data.id + ' · ' + data.board),
        h('div', { className: 'dshc-reply-t', dir: 'auto' }, data.text),
        data.note ? h('div', { className: 'dshc-rf-note', dir: 'auto' }, data.note) : null,
        h('button', { type: 'button', className: 'dshc-rf-more', 'aria-expanded': open, onClick: () => setOpen(!open) }, chevIcon(open), 'What the agent also gets'),
        open ? h('dl', { className: 'dshc-rf-dl' }, data.rows.flatMap(([k, v]) => [h('dt', { key: k }, k), h('dd', { key: k + 'v' }, v)])) : null)),
      h('span', { className: 'dshc-reply-at' }, at))
  }

  /** The sidebar entry's count: what is on the user's list, in every session. */
  function HqBadge() {
    const { data } = useUpdates('')
    return data ? h(UpdateCount, { threads: data.threads, waiting: ((data.hq || {}).waiting || []).length, 'data-updates-badge': '', 'data-dsh-cockpit-card': '' }) : null
  }
  return { HqPage, HqBadge, RefineCard }
}
