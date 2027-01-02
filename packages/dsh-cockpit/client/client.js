// Built by client/build.mjs from client/src, lib/rows.js and lib/present.js; do not edit.
window.__ModuleLoader__.load({ id: "@rs-dsh/dsh-cockpit", factory: (shellRequire) => {
var module = { exports: {} }; var exports = module.exports; var __packageId = "@rs-dsh/dsh-cockpit";
var __local = {
"../../lib/rows.js": (() => {
// What each board row says: one model shared by the tree text (lib/tree.js),
// the reader and the Board tab (client/build.mjs inlines this file into
// client/client.js). Pure, with no imports, so it can be inlined.

const text = (v) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
const same = (a, b) => a.replace(/\s+/g, ' ').toLowerCase() === b.replace(/\s+/g, ' ').toLowerCase()
/** done or dropped: closed tasks block nothing (lib/task.js isClosed; repeated so this file stays import-free). */
const closed = (status) => status === 'done' || status === 'dropped'

/** Items whose parent chain leads back to themselves. */
function parentLoops(tasks) {
  const byItem = new Map(tasks.map((t) => [t.item, t]))
  const inLoop = new Set()
  for (const t of tasks) {
    const seen = new Set()
    let p = t.parent
    while (p !== undefined && byItem.has(p) && !seen.has(p)) {
      if (p === t.item) { inLoop.add(t.item); break }
      seen.add(p)
      p = byItem.get(p).parent
    }
  }
  return inLoop
}

/** How a task is named in flags and problems: its issue, else its item. */
const refOf = (task) => text(task.issue) ?? String(task.item)

/**
 * Where each task is drawn: Map item -> parent item, or undefined at the top.
 * A task with a known parent outside a loop sits under it. A task in a parent
 * loop, or with a parent not on the board, sits under the board's root task
 * (the one root task with children, when there is exactly one), else at the
 * top, after the real roots (misplaced lists those). A loop has no ancestor
 * outside it: every task up a looped task's parent chain is in the same loop.
 * @returns {{ parentOf: Map<string, string|undefined>, misplaced: Set<string> }}
 */
function placement(tasks) {
  const byItem = new Map(tasks.map((t) => [t.item, t]))
  const inLoop = parentLoops(tasks)
  const roots = tasks.filter((t) => t.parent === undefined && tasks.some((c) => c.parent === t.item))
  const boardRoot = roots.length === 1 ? roots[0].item : undefined
  const parentOf = new Map()
  const misplaced = new Set()
  for (const t of tasks) {
    if (t.parent === undefined) { parentOf.set(t.item, undefined); continue }
    if (byItem.has(t.parent) && !inLoop.has(t.item)) { parentOf.set(t.item, t.parent); continue }
    parentOf.set(t.item, boardRoot)
    if (boardRoot === undefined) misplaced.add(t.item)
  }
  return { parentOf, misplaced }
}

/**
 * Tasks in tree order: [{ task, depth, guide, children }], placed by
 * placement(); a task whose drawn parent is not drawn (only) is a root. guide
 * is the tree prefix ('├─ ', '│  └─ ', …); children are the drawn child tasks.
 * @param {object[]} tasks
 * @param {{only?: Set<string>}} [options]
 */
function treeOrder(tasks, { only } = {}) {
  const { parentOf, misplaced } = placement(tasks)
  const drawn = tasks.filter((t) => !only || only.has(t.item))
  const under = (t) => { const p = parentOf.get(t.item); return p !== undefined && (!only || only.has(p)) ? p : undefined }
  const children = new Map()
  for (const t of drawn) {
    const p = under(t)
    if (p === undefined) continue
    if (!children.has(p)) children.set(p, [])
    children.get(p).push(t)
  }
  const rows = []
  const visited = new Set()
  const walk = (t, depth, stem, guide) => {
    if (visited.has(t.item)) return
    visited.add(t.item)
    const kids = (children.get(t.item) ?? []).filter((c) => !visited.has(c.item))
    rows.push({ task: t, depth, guide, children: kids })
    kids.forEach((c, i) => {
      const last = i === kids.length - 1
      walk(c, depth + 1, stem + (last ? '   ' : '│  '), stem + (last ? '└─ ' : '├─ '))
    })
  }
  const tops = drawn.filter((t) => under(t) === undefined)
  for (const t of tops) if (!misplaced.has(t.item)) walk(t, 0, '', '')
  for (const t of tops) if (misplaced.has(t.item)) walk(t, 0, '', '')
  return rows
}

/**
 * Flags, never refusals, in board order: unknown_parent, parent_loop (with
 * path, the loop's refs from the task back to it) and unknown_dependency.
 * Tasks that share an issue or a pr are no problem: design and build of one
 * issue, or build and review of one pr, are often steps of their own.
 * @returns {{item: string, code: string, ref: string, path?: string[]}[]}
 */
function boardFlags(tasks) {
  const byItem = new Map(tasks.map((t) => [t.item, t]))
  const inLoop = parentLoops(tasks)
  const flags = []
  for (const t of tasks) {
    if (t.parent !== undefined && !byItem.has(t.parent)) flags.push({ item: t.item, code: 'unknown_parent', ref: t.parent })
    if (inLoop.has(t.item)) {
      const path = [refOf(t)]
      for (let p = t.parent; ; p = byItem.get(p).parent) { path.push(refOf(byItem.get(p))); if (p === t.item) break }
      flags.push({ item: t.item, code: 'parent_loop', ref: t.parent, path })
    }
    for (const d of Array.isArray(t.dependsOn) ? t.dependsOn : []) if (!byItem.has(d)) flags.push({ item: t.item, code: 'unknown_dependency', ref: d })
  }
  return flags
}

/** A row's flag: "parent loop: #885 → #886 → #885", "blocked by 'x' (not on the board)", … */
function flagText(f) {
  if (f.code === 'parent_loop') return 'parent loop: ' + (f.path ?? []).join(' → ')
  if (f.code === 'unknown_parent') return 'parent ' + f.ref + ' not on the board'
  if (f.code === 'unknown_dependency') return "blocked by '" + f.ref + "' (not on the board)"
  return f.code.replace(/_/g, ' ') + ' ' + f.ref
}

/**
 * The board's problems, one per loop and unknown reference:
 * [{ item, items, text }]; item is the row to show, items every row involved.
 * "Parent loop: #885 ↔ #886", "Unknown dependency: 'release notes' on #887".
 * @param {object[]} tasks
 * @param {object[]} [flags] boardFlags(tasks), when the caller has them
 */
function problems(tasks, flags = boardFlags(tasks)) {
  const byItem = new Map(tasks.map((t) => [t.item, t]))
  const out = []
  const looped = new Set()
  for (const f of flags) {
    const on = refOf(byItem.get(f.item))
    if (f.code === 'parent_loop') {
      if (looped.has(f.item)) continue
      const items = [f.item]
      for (let p = f.ref; p !== f.item; p = byItem.get(p).parent) items.push(p)
      items.forEach((i) => looped.add(i))
      const loop = f.path.length === 3 ? f.path[0] + ' ↔ ' + f.path[1] : f.path.join(' → ')
      out.push({ item: f.item, items, text: 'Parent loop: ' + loop })
    } else if (f.code === 'unknown_parent') out.push({ item: f.item, items: [f.item], text: "Unknown parent: '" + f.ref + "' on " + on })
    else if (f.code === 'unknown_dependency') out.push({ item: f.item, items: [f.item], text: "Unknown dependency: '" + f.ref + "' on " + on })
  }
  return out
}

/** waitingOn is "user", ignoring case and space; "owner" is a legacy alias. */
const waitsOnUser = (task) => ['user', 'owner'].includes(text(task.waitingOn)?.toLowerCase())

/** The open tasks (not done, not dropped) whose waitingOn is the user. Nothing else is guessed. */
const needsYou = (tasks) => tasks.filter((t) => !closed(t.status) && waitsOnUser(t))

/** A task's decisions that can be shown (a hand-written file may hold anything). */
const decisionsOn = (task) => (Array.isArray(task?.decisions) ? task.decisions : []).filter((d) => d && typeof d.update === 'string' && typeof d.question === 'string')
/** 'You decided: "No, leave it" (U5: Keep old links?)'; without an answer, the choice was left to the agent. */
const decisionText = (d, who = 'You') => (text(d.answer) ? who + ' decided: "' + d.answer.trim().replace(/\s+/g, ' ') + '"' : who + ' left it to the agent') + ' (' + d.update + ': ' + d.question + ')'

/**
 * The Inbox items a step was refined from, with the user's text: derived from the
 * items' own links, so every item counts, cleared ones too. [{ inbox: 'i3', text }]
 */
const wroteOn = (board, item) => (Array.isArray(board?.inbox) ? board.inbox : []).filter((i) => i && typeof i.id === 'string' && text(i.text) && Array.isArray(i.refinedInto) && i.refinedInto.includes(item)).map((i) => ({ inbox: i.id, text: i.text.trim() }))
/** 'You wrote: "dark mode for the strip" (i3)'. */
const wroteText = (w, who = 'You') => who + ' wrote: "' + w.text.replace(/\s+/g, ' ') + '" (' + w.inbox + ')'

/** nextAction, why and startWhen, present and each text once, in that order. */
function notes(task) {
  const out = []
  for (const [label, value] of [['next', task.nextAction], ['why', task.why], ['start when', task.startWhen]]) {
    const t = text(value)
    if (t && !out.some((n) => same(n.text, t))) out.push({ label, text: t })
  }
  return out
}

/** "model · effort" (sep between); the provider only when the model does not start with it, or it is not claude. */
function modelText(task, sep = ' · ') {
  const provider = text(task.provider)
  const model = text(task.model)
  const showProvider = provider && (!model || !model.startsWith(provider) || provider !== 'claude')
  return [showProvider ? provider : undefined, model, text(task.effort)].filter(Boolean).join(sep)
}

const REPO_REF = /^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)#(\d+)$/
const WEB_URL = /^https?:\/\/\S+$/i

/**
 * A link for an issue or PR reference, or undefined. No tracker is built in
 * (decisions 9 and 20, Q3):
 * - a full http(s) URL links as stored;
 * - anything else links only through links[kind], a URL pattern from the
 *   profile's links config (empty by default, so nothing else links). The
 *   pattern's placeholders: {ref}, the reference as stored; {repo} and
 *   {number}, from "owner/repo#12", or from "#12" with the repo of the
 *   board's parent reference. A pattern whose placeholders cannot all be
 *   filled, or that does not give an http(s) URL, gives no link.
 * Examples: "https://github.com/{repo}/pull/{number}",
 * "https://example.atlassian.net/browse/{ref}".
 * @param {string|undefined} ref
 * @param {'issue'|'pr'} kind
 * @param {{ links?: { issue?: string, pr?: string }, parent?: string }} [options]
 */
function refUrl(ref, kind, { links, parent } = {}) {
  const r = text(ref)
  if (!r) return undefined
  if (WEB_URL.test(r)) return r
  const pattern = text(links?.[kind])
  if (!pattern) return undefined
  const full = REPO_REF.exec(r)
  const short = /^#(\d+)$/.exec(r)
  const parentRepo = REPO_REF.exec(text(parent) ?? '')
  const values = { ref: r }
  if (full) Object.assign(values, { repo: full[1], number: full[2] })
  else if (short && parentRepo) Object.assign(values, { repo: parentRepo[1], number: short[1] })
  let missing = false
  const url = pattern.replace(/\{(\w+)\}/g, (m, name) => {
    if (values[name] === undefined) { missing = true; return m }
    return name === 'ref' ? encodeURIComponent(values[name]) : values[name]
  })
  return !missing && WEB_URL.test(url) ? url : undefined
}

/** "#884 Profile and guard": the issue first, unless what already starts with it as a word. */
function titleText(task) {
  const what = String(task.what ?? '')
  const issue = text(task.issue)
  const leads = issue && (what === issue || (what.startsWith(issue) && /^\s/.test(what.slice(issue.length))))
  return issue && !leads ? issue + ' ' + what : what
}

/** Project a flow and its immediate children into one unit per stage or ordinary child.
 * The first materialized child supplies the stage status and user wait; skipped
 * stages are excluded. Other children remain ordinary work. No board is mutated.
 */
function flowUnits(task, children) {
  if (!Array.isArray(task.flow?.stages)) return undefined
  const skipped = task.flow.skipped && typeof task.flow.skipped === 'object' ? task.flow.skipped : {}
  const ids = new Set(task.flow.stages.filter((s) => s && typeof s.id === 'string').map((s) => s.id))
  const seen = new Set()
  const stages = []
  for (const stage of task.flow.stages) {
    if (!stage || typeof stage.id !== 'string' || seen.has(stage.id) || Object.hasOwn(skipped, stage.id)) continue
    seen.add(stage.id)
    const child = children.find((c) => c.stage === stage.id)
    stages.push({ item: child?.item ?? task.item, stage: stage.id, title: stage.title, status: child?.status ?? stage.status, task: child })
  }
  return stages.concat(children.filter((c) => !ids.has(c.stage)).map((c) => ({ item: c.item, title: titleText(c), status: c.status, task: c })))
}

/**
 * The board's rows in tree order, each with what it shows:
 * - closed: done or dropped; a closed row has no wait line;
 * - line: the one wait phrase of an open row (the first note); others: the rest;
 * - blockedBy: on next and waiting rows, each dependency on the board still open;
 * - ready: a next row whose dependencies are all on the board and closed;
 * - after: its dependencies on the board, by issue, else item;
 * - progress: on a row with children, { done, dropped, total, needsYou } of all
 *   its children on the board, drawn or not (only filters the rows, not the counts);
 * - issueUrl, prUrl: refUrl() of issue and pr, with options.links and the board's parent;
 * - reported: the last drift check's entry for this task ({ status, note? }),
 *   while its status still differs from the task's; drawn "reported: done".
 * @param {{tasks: object[], parent?: string, drift?: object}} board
 * @param {{only?: Set<string>, links?: {issue?: string, pr?: string}}} [options]
 */
function boardRows(board, options = {}) {
  const linkOptions = { links: options.links, parent: board?.parent }
  const tasks = Array.isArray(board?.tasks) ? board.tasks : []
  const byItem = new Map(tasks.map((t) => [t.item, t]))
  const mine = new Set(needsYou(tasks).map((t) => t.item))
  const childrenOf = new Map(treeOrder(tasks).map((r) => [r.task.item, r.children]))
  // A hand-written file may hold anything in drift.items: only entries with a string item count.
  const drifted = new Map((Array.isArray(board?.drift?.items) ? board.drift.items : []).filter((e) => typeof e?.item === 'string').map((e) => [e.item, e]))
  return treeOrder(tasks, { only: options.only }).map(({ task, depth, guide }) => {
    const d = drifted.get(task.item)
    const reported = d && typeof d.status === 'string' && d.status !== task.status
      ? (typeof d.note === 'string' ? { status: d.status, note: d.note } : { status: d.status })
      : undefined
    const children = childrenOf.get(task.item) ?? []
    const units = flowUnits(task, children)
    const counted = units ?? children.map((c) => ({ status: c.status, task: c }))
    const deps = Array.isArray(task.dependsOn) ? task.dependsOn : []
    const isClosed = closed(task.status)
    const all = notes(task)
    const open = !isClosed && all.length ? all[0] : undefined
    const blocked = task.status === 'next' || task.status === 'waiting'
    return {
      item: task.item,
      depth,
      guide,
      status: task.status,
      done: task.status === 'done',
      dropped: task.status === 'dropped',
      closed: isClosed,
      what: task.what,
      title: titleText(task),
      issue: task.issue,
      pr: task.pr,
      line: open?.text,
      lineLabel: open?.label,
      others: open ? all.slice(1) : all,
      needsYou: mine.has(task.item),
      ready: task.status === 'next' && deps.every((d) => byItem.has(d) && closed(byItem.get(d).status)),
      blockedBy: blocked ? deps.filter((d) => byItem.has(d) && !closed(byItem.get(d).status)).map((d) => ({ ref: refOf(byItem.get(d)), status: byItem.get(d).status })) : [],
      // Only dependencies on the board; an unknown one shows in its flag alone.
      after: deps.filter((d) => byItem.has(d)).map((d) => refOf(byItem.get(d))),
      flow: task.flow,
      stage: text(task.stage),
      progress: counted.length
        ? {
            done: counted.filter((c) => c.status === 'done').length,
            dropped: counted.filter((c) => c.status === 'dropped').length,
            total: counted.length,
            needsYou: counted.filter((c) => c.task && mine.has(c.task.item)).length,
          }
        : undefined,
      model: modelText(task),
      issueUrl: refUrl(task.issue, 'issue', linkOptions),
      prUrl: refUrl(task.pr, 'pr', linkOptions),
      readyCommand: text(task.readyCommand),
      waitingOn: text(task.waitingOn),
      startWhen: text(task.startWhen),
      branch: text(task.branch),
      worktree: text(task.worktree),
      decisions: decisionsOn(task),
      wrote: wroteOn(board, task.item),
      reported,
    }
  })
}

/** "reported: done": the tag of a row whose last drift check reported another status (E1). */
const reportedText = (reported) => 'reported: ' + reported.status

/** "4 of 6 done · 1 dropped · 1 needs you": dropped is counted apart from done. */
const progressText = (p) => p.done + ' of ' + p.total + ' done' +
  (p.dropped ? ' · ' + p.dropped + ' dropped' : '') +
  (p.needsYou ? ' · ' + p.needsYou + ' needs you' : '')

/** "blocked by #884 (waiting), #885 (now)". */
const blockedText = (blockedBy) => 'blocked by ' + blockedBy.map((b) => b.ref + ' (' + b.status + ')').join(', ')

// ---- What the Board tab shows (design 6, C · Outline, refined) ----

/** The row's status mark by shape: a check, a ring, an info dot, a grey dot, a dash. */
const STATUS_MARK = { done: 'check', next: 'ring', now: 'dot-now', waiting: 'dot-waiting', dropped: 'dash' }

/**
 * A reference as a title shows it: "#12" when "owner/repo#12" is in the
 * repository of the board's parent reference, "repo#12" when it is in
 * another; anything else as stored. The link and its tooltip keep the full one.
 * @param {string|undefined} ref
 * @param {string} [parent] the board's parent reference
 */
function shortRef(ref, parent) {
  const r = text(ref)
  if (!r) return undefined
  const full = REPO_REF.exec(r)
  if (!full) return r
  const home = REPO_REF.exec(text(parent) ?? '')
  if (home && home[1].toLowerCase() === full[1].toLowerCase()) return '#' + full[2]
  return full[1].slice(full[1].indexOf('/') + 1) + '#' + full[2]
}

/**
 * The title in two parts: the issue (full, and short for display) and the
 * rest of what. what that already leads with its issue, as a word, is not
 * repeated: { issue: '#883', ref: '#883', what: 'effort' }.
 */
function titleParts(task, parent) {
  const what = String(task.what ?? '')
  const issue = text(task.issue)
  if (!issue) return { what }
  const leads = what === issue || (what.startsWith(issue) && /^\s/.test(what.slice(issue.length)))
  return { issue, ref: shortRef(issue, parent), what: leads ? what.slice(issue.length).trim() : what }
}

/** "PR #892" from "#892", "o/r#892" or a URL ending in "/892"; "PR" for anything else. */
function prText(pr) {
  const v = text(pr)
  if (!v) return undefined
  const n = /[#/](\d+)\/?$/.exec(v)
  return n ? 'PR #' + n[1] : 'PR'
}

/** The meta line's label for a note; nextAction shows as written, with no label. */
const NOTE_LABEL = { next: '', why: 'Reason: ', 'start when': 'Start when: ' }
/** The detail grid's key for each note. */
const DETAIL_KEY = { next: 'Next', why: 'Reason', 'start when': 'Start when' }

/**
 * One row's cells in the fixed columns (id · status · title · PR · chevron),
 * from a boardRows() row and its boardFlags():
 * - parent: a top row with children, drawn as the parent row (progress, no status);
 * - mark: STATUS_MARK; wrap: open titles wrap, closed ones truncate;
 * - indent: 16 px steps in the title cell below the parent row; elbow from depth 2;
 * - pr: "PR #892", linked by prUrl when there is one;
 * - line: the one meta line of an open row: "Waiting on CI"
 *   on a row waiting on someone other than the user, else its first note
 *   (nextAction as written, "Start when: …", "Reason: …");
 * - blockedBy, ready, needsYou; problems: each flag's text, in place;
 * - reported: the drift tag ("reported: done") and its note;
 * - detail: [{ key, value, mono }] (the other notes, waiting on, model, branch, worktree);
 * - wrote, decisions: the user's words it came from and what they decided, on an open row; a closed row has them in detail;
 * - command: the ready command;
 * - expandable: detail, a command or a drift note to show.
 * @param {ReturnType<typeof boardRows>[number]} row
 * @param {object[]} [flags]
 */
function rowCells(row, flags = []) {
  const parent = Boolean(row.progress) && row.depth === 0
  const other = row.waitingOn && !waitsOnUser(row) ? row.waitingOn : undefined
  const waitsOn = row.status === 'waiting' && other ? other : undefined
  const open = !row.closed
  const line = open && waitsOn ? 'Waiting on ' + waitsOn
    : open && row.line ? NOTE_LABEL[row.lineLabel] + row.line : undefined
  const notesLeft = row.line && (!line || waitsOn) ? [{ label: row.lineLabel, text: row.line }, ...row.others] : row.others
  const detail = notesLeft.map((n) => ({ key: DETAIL_KEY[n.label] ?? n.label, value: n.text, mono: false }))
  if (other && !waitsOn) detail.push({ key: 'Waiting on', value: other, mono: false })
  if (row.model) detail.push({ key: 'Model', value: row.model, mono: true })
  if (row.branch) detail.push({ key: 'Branch', value: row.branch, mono: true })
  if (row.worktree) detail.push({ key: 'Worktree', value: row.worktree, mono: true })
  if (row.reported?.note) detail.push({ key: 'Reported', value: row.reported.status + ': ' + row.reported.note, mono: false })
  const said = row.decisions.map((d) => decisionText(d))
  const wrote = row.wrote.map((w) => wroteText(w))
  if (row.closed && wrote.length) detail.push({ key: 'From inbox', value: wrote.join(' · '), mono: false })
  if (row.closed && said.length) detail.push({ key: 'Decisions', value: said.join(' · '), mono: false })
  const command = row.readyCommand
  return {
    item: row.item,
    parent,
    status: parent ? undefined : row.status,
    mark: parent ? undefined : STATUS_MARK[row.status] ?? 'dot-waiting',
    wrap: !row.closed,
    indent: parent ? 0 : Math.max(0, row.depth - 1),
    elbow: !parent && row.depth >= 2,
    pr: prText(row.pr),
    prUrl: row.prUrl,
    progress: parent ? row.progress : undefined,
    line,
    wrote: open ? wrote : [],
    decisions: open ? said : [],
    needsYou: row.needsYou,
    blockedBy: row.blockedBy,
    ready: row.ready,
    problems: flags.map((f) => { const t = flagText(f); return t.charAt(0).toUpperCase() + t.slice(1) }),
    reported: row.reported ? { text: reportedText(row.reported), note: row.reported.note } : undefined,
    stage: row.stage,
    flow: row.flow,
    detail,
    command,
    expandable: detail.length > 0 || Boolean(command) || Boolean(row.flow),
  }
}

/** Above this many work tasks the bar is one continuous fill: segments get too thin. */
const SEGMENT_MAX = 24

/** A segment's kind: done, dropped, 'needs you', now, ready (next and every dependency closed), blocked (other next) or waiting. */
const segmentKind = (r) => r.done ? 'done' : r.dropped ? 'dropped' : r.needsYou ? 'needs you' : r.status === 'now' ? 'now'
  : r.status === 'next' ? (r.ready ? 'ready' : 'blocked') : 'waiting'

/** Tasks by item, the first of a repeated item, as the rows draw it. */
function firstByItem(board) {
  const byItem = new Map()
  for (const t of Array.isArray(board?.tasks) ? board.tasks : []) if (!byItem.has(t.item)) byItem.set(t.item, t)
  return byItem
}

/**
 * What blocks a next or waiting row: each open dependency on the board with
 * its status, then each dependency not on the board. ref formats a reference.
 * ["#886 (waiting)", "'release notes' (not on the board)"]
 */
function blockerTexts(row, task, byItem, ref = (r) => r) {
  const deps = Array.isArray(task?.dependsOn) ? task.dependsOn : []
  const waits = row.status === 'next' || row.status === 'waiting'
  const unknown = waits ? deps.filter((d) => !byItem.has(d)).map((d) => "'" + d + "' (not on the board)") : []
  return row.blockedBy.map((b) => ref(b.ref) + ' (' + b.status + ')').concat(unknown)
}

/** The board's one parent row (a top row with children, when there is exactly one), else undefined. */
function boardParent(rows) {
  const roots = rows.filter((r) => r.depth === 0 && r.progress)
  return roots.length === 1 ? roots[0].item : undefined
}

/**
 * The Board tab's sections, in the order it draws them: one per root parent
 * (a top row with children) with its subtree, in tree order, then one
 * "Standalone tasks" section for every root without children:
 * [{ item, title, rows, standalone? }].
 * @param {ReturnType<typeof boardRows>} rows
 */
function boardGroups(rows) {
  const groups = []
  const standalone = []
  let group
  for (const row of rows) {
    if (row.depth === 0) {
      group = row.progress ? { item: row.item, title: row.title, rows: [] } : undefined
      if (group) groups.push(group)
    }
    if (group) group.rows.push(row)
    else standalone.push(row)
  }
  if (standalone.length) groups.push({ item: 'standalone', title: 'Standalone tasks', rows: standalone, standalone: true })
  return groups
}

/** The rows in the order the Board tab's sections draw them (boardGroups). */
const sectionOrder = (rows) => boardGroups(rows).flatMap((g) => g.rows)

/**
 * The rows the strip counts across the whole board: every
 * row without children (its work tasks), so two epics of five tasks read
 * "0 of 10 done", never "0 of 2". In section order, so the bar's segments
 * run as the sections below it do.
 */
const workRows = (rows) => sectionOrder(rows).filter((r) => !r.progress)

/**
 * The parent row's thin bar: one segment per child of that row, in tree
 * order, the same tasks its progress text counts, so the bar and "2 of 8
 * done" always agree. Each is { item, kind, tooltip }; kind is segmentKind()
 * of the child's own status (a child with children of its own is drawn by
 * its status). The tooltip is the title and what the kind means: "#887 Live
 * checks · blocked by #886 (waiting)", "… · now · opus high", "… · waiting ·
 * on CI". continuous: more than SEGMENT_MAX children.
 * With item undefined, the segments are all whole-board work tasks, the
 * rows without children, in section order (boardGroups); the progress strip
 * always uses that.
 * @param {{tasks: object[]}} board
 * @param {ReturnType<typeof boardRows>} rows the board's rows, from boardRows(board)
 * @param {string|undefined} item the parent row's item
 */
function boardSegments(board, rows, item) {
  const byItem = firstByItem(board)
  const children = []
  if (item === undefined) children.push(...workRows(rows))
  else {
    const at = rows.findIndex((r) => r.item === item)
    if (at >= 0) {
      for (let i = at + 1; i < rows.length && rows[i].depth > rows[at].depth; i++) if (rows[i].depth === rows[at].depth + 1) children.push(rows[i])
    }
  }
  // Replace a flow owner's representation with its stages. Materialized stage
  // rows supply their own state, but must not also appear as separate units.
  const byRow = new Map(rows.map((r) => [r.item, r]))
  const directChildren = (owner) => (Array.isArray(board?.tasks) ? board.tasks : []).filter((t) => t.parent === owner.item)
  const flowRows = (owner, includeOrdinary) => {
    const units = flowUnits(owner, directChildren(owner)) ?? []
    return units.filter((u) => includeOrdinary || u.stage !== undefined).map((u) => {
      const materialized = u.task && byRow.get(u.item)
      if (materialized) return u.stage === undefined ? materialized : { ...materialized, stage: u.stage }
      return { item: u.item, stage: u.stage, title: u.title, status: u.status,
        done: u.status === 'done', dropped: u.status === 'dropped',
        needsYou: false, ready: u.status === 'next', blockedBy: [] }
    })
  }
  let projected = children
  if (item !== undefined && byItem.get(item)?.flow) projected = flowRows(byItem.get(item), true)
  else if (item === undefined) {
    const suppressed = new Set()
    for (const task of byItem.values()) if (Array.isArray(task.flow?.stages)) {
      for (const child of directChildren(task)) if (task.flow.stages.some((s) => s?.id === child.stage)) suppressed.add(child.item)
    }
    projected = []
    for (const row of sectionOrder(rows)) {
      const task = byItem.get(row.item)
      if (task && Array.isArray(task.flow?.stages)) projected.push(...flowRows(task, false))
      else if (!row.progress && !suppressed.has(row.item)) projected.push(row)
    }
  }
  const segments = projected.map((r) => {
    const kind = segmentKind(r)
    let said = [kind]
    if (kind === 'now') said = ['now', modelText(byItem.get(r.item) ?? {}, ' ')]
    else if (kind === 'waiting') said = ['waiting', r.waitingOn ? 'on ' + r.waitingOn : '']
    else if (kind === 'blocked') {
      const blockers = blockerTexts(r, byItem.get(r.item), byItem)
      said = [blockers.length ? 'blocked by ' + blockers.join(', ') : 'blocked']
    }
    return { item: r.item, ...(r.stage === undefined ? {} : { stage: r.stage }), kind, tooltip: [r.title, ...said].filter(Boolean).join(' · ') }
  })
  return {
    segments,
    continuous: projected.length > SEGMENT_MAX,
    done: projected.filter((r) => r.done).length,
    dropped: projected.filter((r) => r.dropped).length,
    total: projected.length,
  }
}

/**
 * The header's drift line, from the board's last drift check and its rows:
 * { kind: 'not run' } | { kind: 'failed', error, at } | { kind: 'matches'|'differs', count, at }.
 * count is the rows still tagged "reported: …".
 */
function driftState(drift, rows) {
  if (!drift || typeof drift !== 'object') return { kind: 'not run' }
  const at = typeof drift.checkedAt === 'string' ? drift.checkedAt : undefined
  if (drift.error !== undefined) return { kind: 'failed', error: typeof drift.error === 'string' ? drift.error : JSON.stringify(drift.error), at }
  const count = rows.filter((r) => r.reported).length
  return { kind: count ? 'differs' : 'matches', count, at }
}

/** "not run yet", "failed", "matches", "1 differs", "2 differ". */
function driftWords(state) {
  if (state.kind === 'not run') return 'not run yet'
  if (state.kind === 'failed' || state.kind === 'matches') return state.kind
  return state.count + (state.count === 1 ? ' differs' : ' differ')
}

// ---- The progress strip above the chat input (design 6) ----

/**
 * The strip: whole-board leaf segments and counts, including standalone
 * top-level tasks without double-counting parent containers, and one focus.
 * focus is, in tree order, the first present of: a task
 *   that is blocked, naming each blocker and its status ("#887 blocked by
 *   #886 (waiting)"); the tasks in progress ("in progress: #885 Work
 *   reports", "2 in progress: #885, #886"); else none. A parent row (a
 *   top row with children) is not a candidate: its tasks are.
 * References show short, as the titles do (shortRef).
 * @param {{key?: string, tasks: object[], parent?: string}} board
 * @param {ReturnType<typeof boardRows>} [rows] boardRows(board), when the caller has them
 */
function stripModel(board, rows = boardRows(board)) {
  const byItem = firstByItem(board)
  const home = board?.parent
  const ref = (r) => shortRef(r, home) ?? r
  const bar = boardSegments(board, rows, undefined)
  const base = { key: text(board?.key), bar, done: progressText({ done: bar.done, dropped: bar.dropped, total: bar.total }) }
  // The parent rows (top rows with children) are not candidates: their tasks are.
  const open = rows.filter((r) => !r.closed && !(r.depth === 0 && r.progress))
  for (const r of open) {
    const blockers = blockerTexts(r, byItem.get(r.item), byItem, ref)
    if (blockers.length) return { ...base, item: r.item, focus: ref(refOf(byItem.get(r.item))) + ' blocked by ' + blockers.join(', ') }
  }
  const now = open.filter((r) => r.status === 'now')
  if (now.length === 1) return { ...base, item: now[0].item, focus: 'in progress: ' + shortTitle(byItem.get(now[0].item), home) }
  if (now.length) return { ...base, item: now[0].item, focus: now.length + ' in progress: ' + now.map((r) => ref(refOf(byItem.get(r.item)))).join(', ') }
  return base
}

/** "#885 Work reports": the title with its issue short (titleParts). */
const shortTitle = (task, parent) => { const p = titleParts(task ?? {}, parent); return [p.ref, p.what].filter(Boolean).join(' ') }

/**
 * The strip as one line, its accessible name and the shape the design gives:
 * "sim-883 · 4 of 6 done · #887 blocked by #886 (waiting) · Board ›".
 */
function stripText(m) {
  return [m.key, m.done, m.focus, 'Board ›'].filter(Boolean).join(' · ')
}

/** The strip's tooltip: what it says in full. */
function stripTitle(m) {
  return [m.key, m.done, m.focus].filter(Boolean).join(' · ')
}

/** What the tab shows with no board: the design's title and one line. */
const EMPTY_STATE = {
  title: 'No board in this session',
  line: 'An agent opens a board when it starts work with several steps. The board shows here after that.',
}

return { parentLoops, placement, treeOrder, boardFlags, flagText, problems, waitsOnUser, needsYou, decisionsOn, decisionText, wroteOn, wroteText, notes, modelText, refUrl, titleText, flowUnits, boardRows, reportedText, progressText, blockedText, STATUS_MARK, shortRef, titleParts, prText, rowCells, SEGMENT_MAX, segmentKind, firstByItem, boardParent, boardGroups, sectionOrder, boardSegments, driftState, driftWords, stripModel, stripText, stripTitle, EMPTY_STATE }
})(),
"../../lib/inbox.js": (() => {
// The Inbox (#51): rough items noted for later, on the board but outside its
// task tree. No imports: client/build.mjs inlines this file, so the Board tab,
// the tools and the tree text share these rules.

/** open: not refined yet; refined: turned into board tasks; dropped: will not be done. */
const INBOX_STATES = ['open', 'refined', 'dropped']

/** Every inbox item field, in the order the file stores them. */
const INBOX_FIELDS = ['id', 'text', 'state', 'source', 'sessionId', 'note', 'refinedInto', 'refinedWith', 'addedAt', 'updatedAt', 'clearedAt']

/** The board's inbox; a board without one, or a hand-written one that is not a list, has none. */
const inboxOf = (board) => (Array.isArray(board?.inbox) ? board.inbox.filter((i) => i && typeof i === 'object' && typeof i.id === 'string') : [])

/** The items the tab and the tree text show: every item not cleared. */
const shownInbox = (inbox) => inbox.filter((i) => typeof i.clearedAt !== 'string')

/** The open items, which wait to be refined. */
const openInbox = (inbox) => inbox.filter((i) => i.state === 'open')

/**
 * The next id: i plus one more than the largest number used or recorded in
 * seq (the board's inboxSeq, the last id given), else i1. So an id is never
 * given twice, not even after its item was deleted.
 */
function nextInboxId(inbox, seq = 0) {
  let max = Number.isInteger(seq) && seq > 0 ? seq : 0
  for (const i of inbox) {
    const m = /^i(\d+)$/.exec(i.id)
    if (m) max = Math.max(max, Number(m[1]))
  }
  return 'i' + (max + 1)
}

/** Copy an item with its fields in file order, dropping undefined ones and keeping unknown ones after. */
function orderInboxItem(item) {
  const out = {}
  for (const f of INBOX_FIELDS) if (item[f] !== undefined) out[f] = item[f]
  for (const [k, v] of Object.entries(item)) if (!(k in out) && v !== undefined) out[k] = v
  return out
}

/**
 * The key of the board the first inbox item opens when the session has none:
 * "session-" and the first 8 characters of the session id after its own
 * "session-" prefix; "inbox" without a session.
 */
function defaultBoardKey(sessionId) {
  const id = String(sessionId ?? '').replace(/^session-/, '')
  return id ? 'session-' + id.slice(0, 8) : 'inbox'
}

/** "3 in inbox": the open items; empty when there are none. */
const inboxCount = (inbox) => {
  const n = openInbox(inbox).length
  return n ? n + ' in inbox' : ''
}

/** One line of the tree text: "i3  open     text", then what it became. */
function inboxLine(item, idWidth = 4) {
  const state = String(item.state ?? 'open')
  let line = String(item.id).padEnd(idWidth) + state.padEnd(9) + String(item.text ?? '')
  if (Array.isArray(item.refinedInto) && item.refinedInto.length) line += '   → ' + item.refinedInto.join(', ')
  if (typeof item.refinedWith === 'string' && item.refinedWith) line += ' (with ' + item.refinedWith + ')'
  if (typeof item.note === 'string' && item.note) line += '   note: ' + item.note
  return line
}

/** The tree text's Inbox block, or '' with nothing shown. all: cleared items too. */
function inboxText(inbox, { all = false } = {}) {
  const items = all ? inbox : shownInbox(inbox)
  if (!items.length) return ''
  const width = Math.max(4, ...items.map((i) => String(i.id).length + 2))
  const open = openInbox(items).length
  return 'Inbox (' + open + ' open):\n' + items.map((i) => '  ' + inboxLine(i, width) + (typeof i.clearedAt === 'string' ? '   (cleared)' : '')).join('\n')
}

/** The composer text each Inbox button fills; the agent acts on it when the user sends it. */
const inboxPrompts = {
  add: (text) => 'Add to the inbox: ' + text,
  refine: (ids) => '/cockpit-refine' + (ids && ids.length ? ' ' + ids.join(' ') : ''),
  clear: (ids) => 'Clear inbox item' + (ids.length > 1 ? 's ' : ' ') + ids.join(', ') + '.',
}

return { INBOX_STATES, INBOX_FIELDS, inboxOf, shownInbox, openInbox, nextInboxId, orderInboxItem, defaultBoardKey, inboxCount, inboxLine, inboxText, inboxPrompts }
})(),
"../../lib/present.js": (() => {
// Tool-card titles: one short line per call saying what it did. Pure, with
// no imports: they depend only on the call's args and, for the result, on the
// value's own presentationMeta projection. DSH's web client ignores
// presentCall/presentResult and picks its renderer through tool.call.toolview
// (dsh-tools README, "Host presentation descriptors"), so client/build.mjs
// inlines this file and the chat cards use callTitle and the recorded meta title.

const MAX = 48
const clip = (s) => { const t = String(s).replace(/\s+/g, ' ').trim(); return t.length > MAX ? t.slice(0, MAX - 1) + '…' : t }
const quote = (s) => '"' + clip(s) + '"'
// board_open may create a board, set its parent and write the session binding.
const KIND = { board_open: 'edit', board_read: 'read', board_add: 'edit', board_update: 'edit', board_inbox: 'edit', board_process: 'edit', board_updates: 'edit' }

const itemsText = (item) => (Array.isArray(item) ? item.join(', ') : String(item))

function readFilters(args = {}) {
  const parts = []
  if (args.item !== undefined) parts.push('item ' + args.item)
  if (Array.isArray(args.status) && args.status.length) parts.push(args.status.join(', '))
  if (args.checkDrift === true) parts.push('drift check')
  return parts
}

function addTitle(item, args) {
  const parts = ['add ' + (item ?? 'next') + ' ' + quote(args.what ?? '')]
  parts.push(args.status ?? 'next')
  if (Array.isArray(args.dependsOn) && args.dependsOn.length) parts.push('after ' + args.dependsOn.join(', '))
  if (Array.isArray(args.refines) && args.refines.length) parts.push('from ' + args.refines.join(', '))
  return parts.join(' · ')
}

/** "inbox: add "dark mode…"", "inbox: drop i2", "inbox: clear i1, i2". */
function inboxTitle(args, id) {
  if (args.action === 'add') return 'inbox: add ' + (id ? id + ' ' : '') + quote(args.text ?? '')
  const which = args.id === undefined ? '' : ' ' + itemsText(args.id)
  if (args.action === 'update') return 'inbox: update' + which + (typeof args.text === 'string' ? ' ' + quote(args.text) : args.note === null ? ': clear note' : ': note')
  return 'inbox: ' + String(args.action ?? '') + which
}

/** "update U3: post "Should old links…"", "update U3: reply · resolved". */
function updatesTitle(args, thread) {
  const id = thread?.id ?? args.id
  const head = 'update' + (id ? ' ' + id : 's') + ': ' + String(args.action ?? '')
  const title = thread?.title ?? args.title
  return head + (title ? ' ' + quote(title) : '') + (args.action === 'post' && args.step !== undefined ? ' · for step ' + args.step : '') + (args.action === 'reply' && args.resolve === true ? ' · resolved' : '')
}

function updateTitle(args) {
  const items = itemsText(args.item)
  if (args.remove) return 'remove ' + items
  const set = args.set && typeof args.set === 'object' ? args.set : {}
  const entries = Object.entries(set)
  if (!entries.length) return 'update ' + items + ' (no change)'
  let head = 'update ' + items
  if (typeof set.status === 'string') head += ' → ' + set.status
  const rest = entries.filter(([k, v]) => !(k === 'status' && typeof v === 'string')).map(([k, v]) => {
    if (v === null) return 'clear ' + k
    if (k === 'what') return quote(v)
    if (k === 'dependsOn' && Array.isArray(v)) return 'after ' + (v.length ? v.join(', ') : 'nothing')
    if (typeof v === 'object') return k
    return k + ' ' + clip(v)
  })
  return rest.length ? head + ': ' + rest.join(', ') : head
}

/** The pending card's title, from the args alone. */
function callTitle(name, args = {}) {
  switch (name) {
    case 'board_open': return 'open ' + args.key + (args.parent !== undefined ? ' · parent ' + clip(args.parent) : '')
    case 'board_read': return ['read board', ...readFilters(args)].join(' · ')
    case 'board_add': return addTitle(args.item, args)
    case 'board_update': return updateTitle(args) + (Array.isArray(args.refines) && args.refines.length ? ' · from ' + args.refines.join(', ') : '')
    case 'board_inbox': return inboxTitle(args)
    case 'board_updates': return updatesTitle(args)
    case 'board_process': return args.action === 'adopt' ? 'process: adopt' + (args.revision ? ' rev ' + args.revision : '') : 'process: ' + (args.action ?? 'read')
    default: return name
  }
}

/** The completed card's title, from the args and the result value; undefined keeps the call title. */
function resultTitle(name, args = {}, value) {
  if (!value || value.ok !== true) return undefined
  switch (name) {
    case 'board_open': return 'open ' + value.board.key + (value.created ? ' (new)' : '') + (args.parent !== undefined ? ' · parent ' + clip(args.parent) : '')
    case 'board_read': return ['read ' + value.board.key, ...readFilters(args)].join(' · ')
    case 'board_add': return addTitle(value.task.item, { ...args, status: value.task.status })
    case 'board_inbox': return inboxTitle(args, args.action === 'add' ? value.items?.[0]?.id : undefined) + (value.opened ? ' · opened ' + value.opened.key : '')
    case 'board_updates': return updatesTitle(args, value.thread)
    case 'board_process': return args.action === 'adopt' ? 'process: adopt · ' + value.count + ' items' : 'process: ' + (args.action ?? 'read') + (value.map?.revision ? ' · rev ' + value.map.revision : value.proposal?.next?.revision ? ' · rev ' + value.proposal.next.revision : '')
    default: return undefined
  }
}

/** defineTool fields: presentCall, presentResult and output.presentationMeta. */
function presentation(name) {
  return {
    presentCall: (args) => ({ card: 'generic', title: callTitle(name, args), kind: KIND[name] ?? 'other' }),
    presentResult: (_args, result) => {
      const title = !result?.isError && typeof result?.meta?.title === 'string' ? result.meta.title : undefined
      return title === undefined ? undefined : { card: 'generic', title }
    },
    presentationMeta: (args, value) => {
      const title = resultTitle(name, args, value)
      return title === undefined ? null : { title }
    },
  }
}

return { callTitle, resultTitle, presentation }
})(),
"./command-box.js": (() => {
// CommandBox: a command in monospace with a Copy button fixed at its top right.
// The command wraps at spaces first, then anywhere (white-space: pre-wrap with
// overflow-wrap: anywhere, in a minmax(0, 1fr) grid cell), so it never widens
// the panel. Import-free: client/build.mjs inlines it; React comes from the
// caller, so the copy state machine below is testable without a browser.

/** How long "Copied" (or "Copy failed") shows before the button reads Copy again. */
const COPY_RESET_MS = 1500

/** The button's words in each state. */
const COPY_LABEL = { idle: 'Copy', copied: 'Copied', failed: 'Copy failed' }

/**
 * The copy state machine: idle | copied | failed. 'copied' and 'failed' come
 * from the clipboard write; 'reset' (COPY_RESET_MS later) returns to idle.
 * Anything else keeps the state.
 */
function copyStep(state, event) {
  if (event === 'copied' || event === 'failed') return event
  if (event === 'reset') return 'idle'
  return state
}

/**
 * Copy through a hidden, read-only text field and document.execCommand('copy'): the way a page
 * copies where the clipboard API is missing, as on a plain-HTTP address (the API needs HTTPS or
 * localhost). It must run from the click that asked for it. true when the browser copied.
 */
function copyWithTextField(text, doc) {
  if (!doc || !doc.body || typeof doc.createElement !== 'function' || typeof doc.execCommand !== 'function') return false
  const field = doc.createElement('textarea')
  field.value = text
  field.setAttribute('readonly', '')
  field.setAttribute('aria-hidden', 'true')
  field.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;opacity:0;pointer-events:none'
  const active = doc.activeElement
  doc.body.appendChild(field)
  try {
    field.focus({ preventScroll: true })
    field.select()
    field.setSelectionRange(0, text.length)
    return doc.execCommand('copy') === true
  } catch {
    return false
  } finally {
    field.remove()
    if (active && typeof active.focus === 'function') active.focus({ preventScroll: true })
  }
}

/**
 * Write text to the clipboard: 'copied', or 'failed'. clipboard.writeText first; where there is
 * none, or it refuses, the hidden text field (copyWithTextField), so copying also works over plain HTTP.
 */
async function copyText(text, clipboard, doc = typeof document === 'undefined' ? undefined : document) {
  if (clipboard && typeof clipboard.writeText === 'function') {
    try {
      await clipboard.writeText(text)
      return 'copied'
    } catch {}
  }
  return copyWithTextField(String(text), doc) ? 'copied' : 'failed'
}

/** The copy icon: two overlapping rounded squares. */
function copyIcon(h) {
  return h('svg', { width: 12, height: 12, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinejoin: 'round', 'aria-hidden': true },
    h('rect', { x: 5.5, y: 5.5, width: 8, height: 8, rx: 1.5 }), h('path', { d: 'M10.5 3.5H4a1.5 1.5 0 00-1.5 1.5v6' }))
}

/**
 * The hook and components, built on the caller's React.
 * useCopy(text) -> [state, copy]; copy(event) copies text and stops the click.
 * CopyButton({ text, label, words, icon }) is the button with its live region,
 * announcing Copied or Copy failed without moving focus; words is its idle text.
 * CommandBox({ command, label }) draws the box; label names the button for
 * screen readers ("Copy command for #886").
 */
function makeCommandBox(React, { copyIcon: hostCopyIcon } = {}) {
  const h = React.createElement
  // The host's copy icon when the caller has one, else the drawn one.
  const drawIcon = () => (hostCopyIcon && hostCopyIcon()) || copyIcon(h)
  function useCopy(text) {
    const [state, setState] = React.useState('idle')
    const timer = React.useRef(undefined)
    React.useEffect(() => () => clearTimeout(timer.current), [])
    const copy = (e) => {
      if (e && e.stopPropagation) e.stopPropagation()
      const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined
      copyText(text, clipboard).then((result) => {
        setState((s) => copyStep(s, result))
        clearTimeout(timer.current)
        timer.current = setTimeout(() => setState((s) => copyStep(s, 'reset')), COPY_RESET_MS)
      })
    }
    return [state, copy]
  }
  function CopyButton({ text, label, words = COPY_LABEL.idle, icon = true }) {
    const [state, copy] = useCopy(text)
    return h('span', { className: 'dshc-copy' },
      h('button', { type: 'button', className: 'dshc-btn' + (words ? '' : ' dshc-play'), title: words ? undefined : COPY_LABEL.idle, 'aria-label': state === 'idle' ? label || 'Copy command' : COPY_LABEL[state], 'data-copy-state': state, onClick: copy },
        icon ? drawIcon() : null, (state === 'idle' ? words : COPY_LABEL[state]) || null),
      // Announce the result without moving focus.
      h('span', { role: 'status', className: 'dshc-sr' }, state === 'idle' ? '' : COPY_LABEL[state]))
  }
  function CommandBox({ command, label }) {
    return h('div', { className: 'dshc-cmd', 'data-command-box': '' },
      h('code', null, command),
      h(CopyButton, { text: command, label }))
  }
  return { CommandBox, CopyButton, useCopy }
}

return { COPY_RESET_MS, COPY_LABEL, copyStep, copyWithTextField, copyText, copyIcon, makeCommandBox }
})(),
"./segments.js": (() => {
// The segmented bar's geometry, one model for the Board tab's parent row and
// the progress strip, in whole pixels only. Import-free: client/build.mjs
// inlines it into the browser bundle.

/** The narrowest segment, its height, and the gap between two segments, in px. */
const SEG_MIN = 10
const SEG_HEIGHT = 8
const SEG_GAP = 1
/** Half the height, so the bar's two outer ends are round. A literal 50% would make an elliptical end on a segment wider than it is tall. */
const SEG_RADIUS = SEG_HEIGHT / 2

/** A measured width as whole pixels, rounded down; 0 for no width. */
const wholePx = (width) => (Number.isFinite(width) && width > 0 ? Math.floor(width) : 0)

/** The width n segments need at their narrowest, with the gaps between them. */
const segmentsNeed = (n) => (n > 0 ? n * SEG_MIN + (n - 1) * SEG_GAP : 0)

/** Whether n segments fit in width; when they do not, the bar is one continuous fill. */
const segmentsFit = (width, n) => n > 0 && segmentsNeed(n) <= wholePx(width)

/**
 * Each segment's width in whole pixels, so that with the gaps they fill
 * wholePx(width) exactly: floor((width - gaps) / n) each, and the pixels left
 * over one each to the first segments. undefined when they do not fit.
 */
function segmentWidths(width, n) {
  if (!segmentsFit(width, n)) return undefined
  const room = wholePx(width) - (n - 1) * SEG_GAP
  const base = Math.floor(room / n)
  const extra = room - base * n
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0))
}

/**
 * Segment i of n's border-radius (top-left top-right bottom-right
 * bottom-left): square, except the first segment's left end and the last
 * one's right end; a single segment is round at both.
 */
function segmentRadius(i, n) {
  const r = SEG_RADIUS + 'px'
  const left = i === 0 ? r : '0'
  const right = i === n - 1 ? r : '0'
  return left + ' ' + right + ' ' + right + ' ' + left
}

/** The filled half of a 'now' segment, in whole pixels. */
const halfFill = (width) => Math.floor(wholePx(width) / 2)

/** The done part of the continuous fill, in whole pixels: done of open (not dropped) tasks. */
const fillWidth = (width, done, open) => (open > 0 ? Math.round((wholePx(width) * Math.min(done, open)) / open) : wholePx(width))

/** The order of a stacked bar's runs: settled work first, then what moves, what waits, what is left. */
const RUN_ORDER = ['done', 'now', 'needs you', 'waiting', 'ready', 'blocked', 'dropped']

/**
 * The continuous bar as runs, one per kind present, in RUN_ORDER, each as
 * wide as its share of the segments, so a bar too narrow for its segments
 * still shows the board's state, not only what is done. In whole pixels once
 * measured: with the 1 px gaps they fill wholePx(width) exactly, the leftover
 * by largest remainder, and every run keeps at least 2 px when there is room.
 * Unmeasured (width 0): pct, a percentage, instead.
 * @param {{kind: string}[]} segments
 * @returns {{kind: string, count: number, width?: number, pct?: number}[]}
 */
function stackRuns(segments, width) {
  const counts = new Map()
  for (const s of segments) counts.set(s.kind, (counts.get(s.kind) || 0) + 1)
  const kinds = RUN_ORDER.filter((k) => counts.get(k)).concat([...counts.keys()].filter((k) => !RUN_ORDER.includes(k)))
  const n = segments.length
  const px = wholePx(width)
  if (!n) return []
  if (!px) return kinds.map((kind) => ({ kind, count: counts.get(kind), pct: (counts.get(kind) / n) * 100 }))
  const room = Math.max(0, px - (kinds.length - 1) * SEG_GAP)
  const exact = kinds.map((k) => (room * counts.get(k)) / n)
  const widths = exact.map(Math.floor)
  let left = room - widths.reduce((a, b) => a + b, 0)
  exact.map((x, i) => [x - widths[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).forEach(([, i]) => { if (left > 0) { widths[i]++; left-- } })
  const MIN = 2
  if (room >= MIN * kinds.length) {
    for (let i = 0; i < widths.length; i++) {
      while (widths[i] < MIN) {
        let big = 0
        for (let j = 1; j < widths.length; j++) if (widths[j] > widths[big]) big = j
        widths[big]--
        widths[i]++
      }
    }
  }
  return kinds.map((kind, i) => ({ kind, count: counts.get(kind), width: widths[i] }))
}

return { SEG_MIN, SEG_HEIGHT, SEG_GAP, SEG_RADIUS, wholePx, segmentsNeed, segmentsFit, segmentWidths, segmentRadius, halfFill, fillWidth, RUN_ORDER, stackRuns }
})(),
"./graph.js": (() => {
// The Board tab's graph view: a layered layout of the board's tasks, in whole
// pixels, that fills the width it is given (no sideways scroll in a narrow
// sidebar). Import-free: client/build.mjs inlines it into the browser bundle.
//
// A parent is a box (a container) holding its steps, laid out the same way
// inside it; a step with no children is a node. Within one box (or at the top),
// the steps are put in layers by their dependencies: a step sits below the
// steps it depends on, a dependency inside another box counting as that box.
// A cycle (a hand-edited file) is cut at the number of steps, and a parent loop
// at the step that closes it. In a layer, the nodes fill columns that fit the
// width and wrap onto more rows, each row centred; a box takes the full width.
// Only dependencies are drawn as lines: the boxes show the parents.

const GRAPH_NODE_MIN = 132
const GRAPH_NODE_H = 44
const GRAPH_GAP_X = 12
const GRAPH_GAP_Y = 28
const GRAPH_WRAP_GAP = 12
/** A box's inner padding, and its header's height (its mark, title and count). */
const GRAPH_PAD = 8
const GRAPH_HEAD = 30

const centre = (r) => r.x + Math.floor(r.w / 2)
function curve(x1, y1, x2, y2) {
  const s = y2 >= y1 ? 1 : -1
  const c = Math.max(8, Math.floor(Math.abs(y2 - y1) / 2))
  return 'M' + x1 + ' ' + y1 + ' C' + x1 + ' ' + (y1 + s * c) + ' ' + x2 + ' ' + (y2 - s * c) + ' ' + x2 + ' ' + y2
}
/** A dependency line from box a to box b: bottom to top when b is below, top to bottom when above, else round their right side. */
function route(a, b) {
  if (b.y >= a.y + a.h) return curve(centre(a), a.y + a.h, centre(b), b.y)
  if (a.y >= b.y + b.h) return curve(centre(a), a.y, centre(b), b.y + b.h)
  const side = Math.max(a.x + a.w, b.x + b.w) + 8
  const ya = a.y + Math.floor(Math.min(a.h, GRAPH_NODE_H) / 2)
  const yb = b.y + Math.floor(Math.min(b.h, GRAPH_NODE_H) / 2)
  return 'M' + (a.x + a.w) + ' ' + ya + ' C' + side + ' ' + ya + ' ' + side + ' ' + yb + ' ' + (b.x + b.w) + ' ' + yb
}

/**
 * @param {{item: string, parent?: string, dependsOn?: string[]}[]} nodes in board (tree) order
 * @param {{width?: number}} [options] the room, in px
 * @returns {{nodes: {item: string, x: number, y: number, w: number, h: number, container: boolean}[],
 *   edges: {from: string, to: string, kind: 'depends', d: string}[], width: number, height: number}}
 */
function graphLayout(nodes, { width = 320 } = {}) {
  const index = new Map()
  nodes.forEach((n, i) => { if (n && typeof n.item === 'string' && !index.has(n.item)) index.set(n.item, i) })
  const list = nodes.filter((n, i) => n && index.get(n.item) === i)
  const byItem = new Map(list.map((n) => [n.item, n]))
  const parentOf = new Map()
  for (const n of list) if (typeof n.parent === 'string' && n.parent !== n.item && byItem.has(n.parent)) parentOf.set(n.item, n.parent)
  // A parent loop: the step that closes it goes to the top level.
  for (const n of list) {
    const seen = new Set()
    for (let p = parentOf.get(n.item); p !== undefined; p = parentOf.get(p)) {
      if (p === n.item) { parentOf.delete(n.item); break }
      if (seen.has(p)) break
      seen.add(p)
    }
  }
  const childrenOf = new Map(list.map((n) => [n.item, []]))
  for (const n of list) if (parentOf.has(n.item)) childrenOf.get(parentOf.get(n.item)).push(n.item)
  const deps = new Map(list.map((n) => [n.item, [...new Set((Array.isArray(n.dependsOn) ? n.dependsOn : []).filter((d) => d !== n.item && byItem.has(d)))]]))
  const subtree = (item) => { const out = [item]; for (let i = 0; i < out.length; i++) out.push(...childrenOf.get(out[i])); return out }
  const placed = new Map()

  /** Lay out items (siblings, in board order) in w px from (x0, y0); returns the height used. */
  function block(items, w, x0, y0) {
    const here = new Set(items)
    const lift = (t) => { for (let p = t; p !== undefined; p = parentOf.get(p)) if (here.has(p)) return p }
    const links = []
    for (const i of items) for (const u of subtree(i)) for (const d of deps.get(u)) { const s = lift(d); if (s !== undefined && s !== i) links.push([s, i]) }
    const rank = new Map(items.map((i) => [i, 0]))
    for (let pass = 0; pass < items.length; pass++) {
      let changed = false
      for (const [a, b] of links) { const r = rank.get(a) + 1; if (r > rank.get(b) && r < items.length) { rank.set(b, r); changed = true } }
      if (!changed) break
    }
    const cols = Math.max(1, Math.floor((w + GRAPH_GAP_X) / (GRAPH_NODE_MIN + GRAPH_GAP_X)))
    const nodeW = Math.max(1, Math.floor((w - (cols - 1) * GRAPH_GAP_X) / cols))
    const layers = [...new Set(items.map((i) => rank.get(i)))].sort((a, b) => a - b)
    let y = y0
    layers.forEach((layer, li) => {
      let first = true
      const gap = () => { if (!first) y += GRAPH_WRAP_GAP; first = false }
      let run = []
      const flush = () => {
        for (let s = 0; s < run.length; s += cols) {
          gap()
          const row = run.slice(s, s + cols)
          const offset = Math.floor(((cols - row.length) * (nodeW + GRAPH_GAP_X)) / 2)
          row.forEach((item, k) => placed.set(item, { item, x: x0 + offset + k * (nodeW + GRAPH_GAP_X), y, w: nodeW, h: GRAPH_NODE_H, container: false }))
          y += GRAPH_NODE_H
        }
        run = []
      }
      for (const item of items) {
        if (rank.get(item) !== layer) continue
        if (!childrenOf.get(item).length) { run.push(item); continue }
        flush()
        gap()
        const top = y
        const inner = block(childrenOf.get(item), Math.max(1, w - 2 * GRAPH_PAD), x0 + GRAPH_PAD, top + GRAPH_HEAD)
        const h = GRAPH_HEAD + inner + GRAPH_PAD
        placed.set(item, { item, x: x0, y: top, w, h, container: true })
        y = top + h
      }
      flush()
      if (li < layers.length - 1) y += GRAPH_GAP_Y
    })
    return y - y0
  }

  const w = Math.max(GRAPH_NODE_MIN, Math.floor(Number.isFinite(width) ? width : 320))
  const height = block(list.filter((n) => !parentOf.has(n.item)).map((n) => n.item), w, 0, 0)
  const edges = []
  // A parent's dependency on one of its own steps, at any depth, is implied: the parent is done
  // when its steps are, and its box already holds them. Such lines are not drawn (nor lit on hover).
  const inside = (d, owner) => { const seen = new Set(); for (let p = parentOf.get(d); p !== undefined && !seen.has(p); p = parentOf.get(p)) { if (p === owner) return true; seen.add(p) } return false }
  for (const n of list) for (const d of deps.get(n.item)) if (!inside(d, n.item)) edges.push({ from: d, to: n.item, kind: 'depends', d: route(placed.get(d), placed.get(n.item)) })
  return { nodes: list.map((n) => placed.get(n.item)), edges, width: w, height }
}

/**
 * What stays lit while one node is hovered or focused: the node, the steps it
 * depends on and the steps that depend on it (its 'depends' edges, one step
 * each way), and those edges. Parent edges are not followed. undefined item:
 * nothing is dimmed (undefined).
 * @param {{from: string, to: string, kind: string}[]} edges graphLayout's edges
 * @returns {{items: Set<string>, edges: Set<string>, dependencies: string[], dependants: string[]}|undefined}
 */
function graphFocus(edges, item) {
  if (item === undefined || item === null) return undefined
  const items = new Set([item])
  const lit = new Set()
  const dependencies = []
  const dependants = []
  for (const e of edges) {
    if (e.kind !== 'depends') continue
    if (e.to === item) { items.add(e.from); lit.add(edgeId(e)); dependencies.push(e.from) }
    else if (e.from === item) { items.add(e.to); lit.add(edgeId(e)); dependants.push(e.to) }
  }
  return { items, edges: lit, dependencies, dependants }
}

/** An edge's key: from, to and kind. */
const edgeId = (e) => e.from + '>' + e.to + ':' + e.kind
return { GRAPH_NODE_MIN, GRAPH_NODE_H, GRAPH_GAP_X, GRAPH_GAP_Y, GRAPH_WRAP_GAP, GRAPH_PAD, GRAPH_HEAD, graphLayout, graphFocus, edgeId }
})(),
"./updates.js": (() => {
// The Updates half of the Board tab: threads the agent writes for a user who
// is not following the chat, with quick replies, and the Unattended switch.
// An import-free module (client/build.mjs inlines it); React and the host's
// components come in through makeUpdates.
/**
 * The mask of the light, the topmost layer first: a faint glow just inside the edge, the edge itself (padding box less content
 * box, so it has the card's own corners), a glow just outside it. Each glow is four strips and four corners. DSH's corners are
 * a little squarer than a circle's: --g is the radius of the circle that runs through their middle.
 */
const lightRim = (alpha, inside) => {
  const corner = 'calc(var(--g) + 7px)', long = 'calc(100% - 2*var(--g) - 14px)', deep = inside ? '4px' : '5px'
  const near = inside ? '7px' : '1px', far = 'calc(100% - ' + near + ')'
  const strip = (to, at, size) => 'linear-gradient(to ' + to + ',transparent,rgb(0 0 0/' + alpha + ')) ' + at + '/' + size + ' no-repeat border-box add'
  const fade = inside ? 'transparent calc(var(--g) - 4.5px),rgb(0 0 0/' + alpha + ') var(--g),transparent calc(var(--g) + 1px)' : 'rgb(0 0 0/' + alpha + ') calc(var(--g) + 1px),transparent calc(var(--g) + 6px)'
  return [
    strip(inside ? 'top' : 'bottom', '50% ' + near, long + ' ' + deep), strip(inside ? 'bottom' : 'top', '50% ' + far, long + ' ' + deep),
    strip(inside ? 'left' : 'right', near + ' 50%', deep + ' ' + long), strip(inside ? 'right' : 'left', far + ' 50%', deep + ' ' + long),
    ...[['0 0', '100% 100%'], ['100% 0', '0 100%'], ['0 100%', '100% 0'], ['100% 100%', '0 0']].map(([at, centre]) => 'radial-gradient(circle at ' + centre + ',' + fade + ') ' + at + '/' + corner + ' ' + corner + ' no-repeat border-box add'),
  ]
}
/**
 * The light that travels round the border of a card with the agent: four soft spots in the Chrome icon's colours, one after the
 * other on the border's own path (so they follow the corners at an even pace) and close enough to run into each other. Only the
 * spots move, each a layer of its own; the glow is in the mask, which never changes. Without the CSS it needs, or with less motion
 * asked for, the blue border stays still.
 */
const LIGHT_CSS = [
  '.dshc-light{--r:var(--dsw-radius-md,8px);--g:var(--r);--in:.22;--out:.38;display:none;position:absolute;inset:-7px;padding:1px;border:6px solid transparent;border-radius:calc(var(--r) + 6px);overflow:clip;overflow-clip-margin:border-box;pointer-events:none;opacity:.88;container-type:size;mask:'
    + [...lightRim('var(--in)', true), 'linear-gradient(#000 0 0) content-box exclude', 'linear-gradient(#000 0 0) padding-box add', ...lightRim('var(--out)', false)].join(',') + '}',
  '.dshc-light i{--u:min(1px,(100cqw + 100cqh)/500);position:absolute;width:calc(var(--u)*244);height:calc(var(--u)*244);background:radial-gradient(closest-side,var(--c) 22%,transparent);offset-path:padding-box;offset-rotate:0deg;will-change:transform,opacity;'
    + 'animation:dshc-light 6s linear infinite,dshc-drift var(--drift) ease-in-out infinite alternate,dshc-breathe var(--breathe) ease-in-out infinite alternate,dshc-stretch 7.3s ease-in-out infinite alternate;animation-composition:replace,add,replace,add;animation-delay:calc(var(--n)*-1.7s)}',
  // Each colour drifts and breathes at its own pace, and the whole light stretches and shrinks by 12 % around its middle:
  // half-periods that fit neither each other nor the round. --d is a spot's place from the middle; at every extreme the spots
  // keep their order and still overlap. From the tail to the front: red, yellow, green, blue. Each is drawn over the one
  // behind it, so red and yellow have more room in front. --u is 1 px, and less on a card under 1000 px round, so that the
  // light never meets its own tail.
  ...[['#ff0f1c', '#ff2638', '4.9s', '3.3s'], ['#ffb300', '#ffd21f', '3.1s', '2.3s'], ['#00b341', '#2bf06e', '4.3s', '3.7s'], ['#1a6dff', '#4d9aff', '3.7s', '2.9s']].map(([light, dark, drift, breathe], i) => {
    const spot = '.dshc-light i:nth-child(' + (i + 1) + ')'
    return spot + '{--c:' + light + ';--d:calc(var(--u)*' + [-149, -42, 59, 149][i] + ');--drift:' + drift + ';--breathe:' + breathe + '}body[data-ds-dark-theme] ' + spot + '{--c:' + dark + '}'
  }),
  '@supports (corner-shape:superellipse(1.5)){.dshc-light{--g:round(var(--r)*.75,1px)}}',
  'body[data-ds-dark-theme] .dshc-light{--in:.3;--out:.52}',
  '@keyframes dshc-light{from{offset-distance:var(--d)}to{offset-distance:calc(100% + var(--d))}}',
  '@keyframes dshc-drift{from{offset-distance:calc(var(--u)*-13)}to{offset-distance:calc(var(--u)*13)}}',
  '@keyframes dshc-breathe{from{opacity:.8;transform:scale(.92)}to{opacity:1;transform:scale(1.1)}}',
  '@keyframes dshc-stretch{from{offset-distance:calc(var(--d)*-.12);transform:scale(.88)}to{offset-distance:calc(var(--d)*.12);transform:scale(1.12)}}',
  '@supports (offset-path:padding-box) and (mask-composite:exclude) and (animation-composition:add){@media (prefers-reduced-motion:no-preference){.dshc-light{display:block}}}',
].join('\n')

/**
 * The card with the agent is a pane of blue glass: a layer of its own behind the text (.dshc-glass), clipped to the card's corners.
 * From the top down: the rim, which catches the light at the top and is darker at the bottom (::after); a sheen that crosses the
 * pane slantwise, in px so that it looks the same on a short and a tall card; a pool of deeper blue; a glow from inside; and the
 * tint, deepest at the top. What is set into the pane (your messages, the reply box, a command, code) is a lighter pane. No
 * backdrop-filter: the page behind is plain. Each theme has its own numbers. Solid blue when less transparency or forced
 * colours are asked for.
 *
 * The sheen, the pool and the glow wander slowly back and forth. Each is a gradient drawn once and only moved. Across
 * (translate) and up and down (transform) take times that fit neither each other nor the light's 6 s, so no path repeats. A card
 * starts somewhere else than the next (--n). With less motion asked for they stay where they are, without the pool.
 */
const GLASS_CSS = [
  '.dshc-up[data-with-agent]{--t1:20%;--t2:9%;--t3:16%;--tint:#2f74ff;--inner:rgb(120 180 255/.16);--deep:rgb(70 130 255/.11);--sheen:.75;--rim:rgb(255 255 255/.95);--foot:rgb(40 100 220/.28);--halo:rgb(70 130 255/.10);--drop:rgb(40 100 230/.22);--pane:linear-gradient(rgb(255 255 255/.85),rgb(255 255 255/.55));--edge:rgb(50 110 230/.28);'
    + '--dshc-err:color-mix(in srgb,var(--dsw-alias-state-error-primary) 68%,var(--dshc-p));--dshc-s:color-mix(in srgb,var(--dsw-alias-label-secondary) 70%,var(--dshc-p));position:relative;isolation:isolate;overflow:visible;border-color:color-mix(in srgb,var(--dshc-info) 55%,transparent)}',
  'body[data-ds-dark-theme] .dshc-up[data-with-agent]{--dshc-err:color-mix(in srgb,var(--dsw-alias-state-error-primary) 48%,var(--dshc-p));--t1:34%;--t2:17%;--t3:24%;--inner:rgb(70 140 255/.20);--deep:rgb(4 10 40/.34);--sheen:.09;--rim:rgb(200 225 255/.42);--foot:rgb(0 0 0/.45);--halo:rgb(90 150 255/.14);--drop:rgb(30 90 255/.28);--pane:linear-gradient(rgb(190 215 255/.17),rgb(190 215 255/.09));--edge:rgb(190 215 255/.26)}',
  '.dshc-glass,.dshc-glass::after{position:absolute;inset:0;border-radius:inherit;pointer-events:none}',
  '.dshc-glass{z-index:-1;overflow:clip;container-type:size;box-shadow:0 3px 9px -1px var(--drop);background:linear-gradient(170deg,color-mix(in srgb,var(--tint) var(--t1),transparent),color-mix(in srgb,var(--tint) var(--t2),transparent) 55%,color-mix(in srgb,var(--tint) var(--t3),transparent))}',
  '.dshc-glass::after{content:"";box-shadow:inset 0 1px 0 var(--rim),inset 0 -1px 0 var(--foot),inset 0 0 16px var(--halo)}',
  '.dshc-glass i{position:absolute}',
  '.dshc-glass i:nth-child(1){left:calc(85% - 420px);top:calc(100% - 160px);width:840px;height:320px;background:radial-gradient(closest-side,var(--inner),transparent)}',
  '.dshc-glass i:nth-child(2){display:none;left:calc(35% - 380px);top:calc(40% - 210px);width:760px;height:420px;background:radial-gradient(closest-side,var(--deep),transparent)}',
  // 140 px wider to the left than the card, so that the lower end of the slant never shows the layer's edge.
  '.dshc-glass i:nth-child(3){inset:0 0 0 -140px;background:linear-gradient(115deg,transparent 167px,rgb(255 255 255/var(--sheen)) 277px,rgb(255 255 255/calc(var(--sheen)*.35)) 333px,transparent 343px,transparent 361px,rgb(255 255 255/calc(var(--sheen)*.5)) 371px,transparent 427px)}',
  '.dshc-up[data-with-agent] .dshc-uphd{background:none;border-color:var(--edge)}.dshc-up[data-with-agent] .dshc-with{color:color-mix(in srgb,var(--dshc-info) 50%,var(--dshc-p))}',
  '.dshc-up[data-with-agent] :is(.dshc-upm[data-from=user]:not([data-claim]),textarea,.dshc-cmd,.dshc-upm :not(pre)>code){background:var(--pane) border-box}',
  '.dshc-up[data-with-agent] :is(.dshc-upm[data-from=user]:not([data-claim]),.dshc-upm :not(pre)>code){box-shadow:inset 0 0 0 .5px var(--edge)}',
  '.dshc-up[data-with-agent] :is(textarea,.dshc-cmd){border-color:var(--edge)}.dshc-up[data-with-agent] textarea::placeholder{color:var(--dshc-s)}',
  '@keyframes dshc-glass{from{opacity:0}}@keyframes dshc-across{from{translate:var(--x0)}to{translate:var(--x1)}}@keyframes dshc-down{from{transform:translateY(var(--y0))}to{transform:translateY(var(--y1))}}',
  '@media (prefers-reduced-motion:no-preference){.dshc-glass{animation:dshc-glass .2s ease-out}'
    + '.dshc-glass i{will-change:transform,translate;animation:dshc-across var(--tx) cubic-bezier(.37,0,.63,1) calc(var(--n)*-7.3s) infinite alternate,dshc-down var(--ty) cubic-bezier(.37,0,.63,1) calc(var(--n)*-4.1s) infinite alternate}'
    + '.dshc-glass i:nth-child(1){--x0:8cqw;--x1:-62cqw;--y0:0px;--y1:max(-55cqh,-260px);--tx:17s;--ty:23s}'
    + '.dshc-glass i:nth-child(2){display:block;--x0:-25cqw;--x1:45cqw;--y0:max(-30cqh,-160px);--y1:min(45cqh,220px);--tx:21s;--ty:14s}'
    + '.dshc-glass i:nth-child(3){--x0:-60px;--x1:130px;--tx:19s;--ty:1s;animation-name:dshc-across}}',
  '@media (prefers-reduced-transparency:reduce),(forced-colors:active){.dshc-glass{background:color-mix(in srgb,var(--dshc-info) 10%,var(--dshc-l0));box-shadow:none}.dshc-glass::after,.dshc-glass i,.dshc-glass i:nth-child(2){display:none}.dshc-up[data-with-agent]{--pane:var(--dshc-l0)!important}}',
  // Forced colours would also paint the light's transparent frame.
  '@media (forced-colors:active){.dshc-up .dshc-light{display:none}}',
].join('\n')

/**
 * Where the light is, is a share of the way round, so it would jump when the card grows (a message comes in) or the sidebar is
 * dragged. This moves it on or back in its round, before the page is drawn, so that it stays on the spot of the edge where it was.
 */
function holdLight(el) {
  if (!el || typeof ResizeObserver === 'undefined') return undefined
  let w = el.offsetWidth
  let h = el.offsetHeight
  const observer = new ResizeObserver(() => {
    const [w0, h0] = [w, h]
    w = el.offsetWidth
    h = el.offsetHeight
    if ((w === w0 && h === h0) || !w0 || !w) return
    const [round0, round] = [2 * (w0 + h0), 2 * (w + h)]
    for (const a of el.getAnimations({ subtree: true })) {
      if (a.animationName !== 'dshc-light') continue
      const { progress, duration } = a.effect.getComputedTiming()
      // The middle of the light, from the top left corner clockwise: on the top, right, bottom or left edge.
      const at = progress * round0
      const to = at < w0 ? at : at < w0 + h0 ? at + w - w0 : at < 2 * w0 + h0 ? at + 2 * (w - w0) + h - h0 : at + round - round0
      const time = a.currentTime + (to / round - progress) * duration
      a.currentTime = time < 0 ? time + duration : time
    }
  })
  observer.observe(el)
  return () => observer.disconnect()
}

const UPDATES_CSS = [
  '.dshc-top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 12px;padding:8px 12px}',
  '.dshc-switch{display:inline-flex;align-items:center;gap:8px;font-size:12px;line-height:16px;color:var(--dshc-s);white-space:nowrap}',
  '.dshc-switch[data-on]{color:var(--dshc-p);font-weight:500}',
  '.dshc-n{margin-left:5px;color:var(--dshc-warn);font-weight:500}.dshc-n.dshc-nq{color:var(--dshc-s);font-weight:400}[data-updates-badge]{margin:0}',
  '.dshc-uptools{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;padding:8px 12px 0}',
  '.dshc-bgroup{display:flex;flex-direction:column;gap:8px}.dshc-bgroup+.dshc-bgroup{margin-top:12px}',
  // With the agent: the words say it, in DSH's info blue, beside a still mark, as the card's light already moves.
  '.dshc-with{display:inline-flex;align-items:center;gap:6px;min-height:26px;padding-right:2px;font-size:12px;line-height:16px;font-weight:500;color:color-mix(in srgb,var(--dshc-info) 70%,var(--dshc-p));white-space:nowrap}',
  // In the queue nothing is being worked on yet: still, and in no colour of its own.
  '.dshc-queued{display:inline-flex;align-items:center;gap:8px;min-height:26px;padding-right:2px;font-size:12px;line-height:16px;white-space:nowrap}.dshc-queued-w{display:inline-flex;align-items:center;gap:5px;font-weight:500;color:var(--dshc-s)}.dshc-upnote.dshc-upquiet{color:var(--dshc-s)}.dshc-unsent{display:block;text-align:right;color:var(--dshc-warn)}',
  '.dshc-tag-info [data-state=ongoing]{flex:none;color:inherit}',
  '.dshc-tag-info{gap:5px;color:color-mix(in srgb,var(--dshc-info) 70%,var(--dshc-p));background:color-mix(in srgb,var(--dshc-info) 12%,transparent)}',
  '.dshc-upacts{display:flex;gap:6px}',
  '.dshc-upnote{margin:0;padding:0 10px 10px;font-size:12px;line-height:16px;color:var(--dshc-warn)}',
  '.dshc-up .dshc-cmd{margin:0 10px 10px}',
  '.dshc-upm[data-from=user][data-claim]{padding:0;background:none;color:var(--dshc-s)}.dshc-upm[data-claim] *{font-size:12px;line-height:16px}',
  '.dshc-up:focus{outline:2px solid var(--dshc-info);outline-offset:1px}',
  '.dshc-ups{display:flex;flex-direction:column;gap:8px;padding:8px 12px 12px}',
  '.dshc-up{border:.5px solid var(--dsw-alias-border-l3,var(--dshc-border));border-radius:var(--dsw-radius-md,8px);overflow:hidden}',
  '.dshc-up[data-waiting]{border-color:var(--dshc-warn-mark)}',
  '.dshc-uphd{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 8px;align-items:start;padding:8px 8px 8px 10px;background:var(--dshc-l1);border-bottom:1px solid var(--dshc-border)}',
  GLASS_CSS,
  LIGHT_CSS,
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
  // A command and its run: one box, the run's head and output under the command.
  '.dshc-cmdbox{margin:0 10px 10px;border:1px solid var(--dshc-border);border-radius:8px;overflow:hidden;background:var(--dshc-l2)}.dshc-up .dshc-cmdbox .dshc-cmd{margin:0;border:0;border-radius:0;background:none;padding:6px 6px 6px 10px}.dshc-runc{min-width:0}.dshc-runc code{display:block}.dshc-runb{display:flex;gap:4px}.dshc-play{min-width:26px;height:24px;padding:0 5px;justify-content:center}.dshc-word{display:inline-block;max-width:100%;text-indent:0}.dshc-runc code,.dshc-rd pre code{display:block;counter-reset:dshc-line}.dshc-line{display:block;min-height:18px;padding-left:2ch;text-indent:-2ch}.dshc-line[data-numbered]{position:relative;padding-left:3ch;text-indent:0;counter-increment:dshc-line}.dshc-line[data-numbered]::before{content:counter(dshc-line);position:absolute;left:0;width:2ch;text-align:right;color:var(--dshc-s);opacity:.75}',
  '.dshc-runn{display:flex;gap:6px;margin:0;padding:6px 10px;border-top:1px solid var(--dshc-border);font-size:12px;line-height:18px;color:var(--dshc-s)}.dshc-runn svg{flex:none;margin-top:2px}',
  '.dshc-runo{border-top:1px solid var(--dshc-border);background:var(--dshc-l0)}.dshc-runh{display:flex;align-items:center;gap:6px;min-height:34px;padding:4px 6px 4px 10px;font-size:12px;line-height:18px;color:var(--dshc-s)}.dshc-runh b{font-weight:500;color:var(--dshc-p)}.dshc-runh>:last-child{flex:none;max-width:50%;margin-left:auto}.dshc-runh>span:nth-of-type(2){min-width:0;overflow-wrap:anywhere}.dshc-runh svg{flex:none}.dshc-runs{text-align:right}',
  '.dshc-runo pre,.dshc-rd pre{margin:0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:18px;white-space:pre-wrap;overflow-wrap:anywhere}.dshc-rd pre code{font:inherit}.dshc-runo pre{padding:0 10px 8px;max-height:300px;overflow-y:auto;color:var(--dshc-s)}.dshc-runm{margin:0 10px 4px;font-size:12px;color:var(--dshc-s)}',
  '.dshc-runok,.dshc-runbad,.dshc-runoff{display:inline-flex}.dshc-runok,.dshc-sig .dshc-runok svg{color:var(--dshc-ok-mark,var(--dsw-alias-state-success-primary))}.dshc-runbad,.dshc-sig .dshc-runbad svg{color:var(--dsw-alias-state-error-primary)}.dshc-runoff,.dshc-sig .dshc-runoff svg{color:var(--dsw-alias-label-secondary)}',
  '.dshc-up[data-with-agent] .dshc-cmdbox{background:var(--pane) border-box;border-color:var(--edge)}.dshc-up[data-with-agent] .dshc-cmdbox :is(.dshc-runo,.dshc-cmd){background:none}',
  '.dshc-rd{font-size:14px;line-height:22px}.dshc-rd pre{max-height:34vh;overflow-y:auto;padding:10px 12px;border-radius:8px;background:var(--dshc-l2);border:1px solid var(--dshc-border)}.dshc-rd h4{margin:14px 0 2px;font-size:13px;line-height:20px;font-weight:500;color:var(--dshc-s)}.dshc-rd p,.dshc-rd ul{margin:0;overflow-wrap:anywhere}.dshc-rd ul{padding-left:18px}.dshc-rd b{font-weight:500;color:var(--dshc-p)}.dshc-rd :is(.dshc-rdw,.dshc-rdwarn){display:flex;gap:6px;margin-top:8px;font-size:13px;line-height:20px;color:var(--dshc-s)}.dshc-rd .dshc-rdwarn{margin:0 0 10px;color:var(--dshc-warn)}.dshc-rd svg{flex:none;margin-top:3px}.dshc-rd .dshc-rdn{margin-top:2px;font-size:13px;color:var(--dshc-s)}',
  '.dshc-done-h{display:flex;align-items:center;gap:4px;padding:4px 0;border:0;background:none;font:inherit;font-size:12px;font-weight:500;color:var(--dshc-s);cursor:pointer}',
].join('\n')

const MARKDOWN_LABELS = { code: { copyLabel: 'Copy', copiedLabel: 'Copied' } }

/** A reply sent from Updates, read back from the message the agent got (replyPrompt in lib/updates.js); null for any other text. */
function parseReply(text) {
  const m = /^My reply to update (U\d+) \("([^\n]*)"\):\n\n([^]*)\n\n\((?:Answer in that thread|Before this turn ends)[^\n]*\)$/.exec(text)
  return m ? { id: m[1], title: m[2], text: m[3] } : null
}
/**
 * Claims the user's messages that parse() reads, as DSH's own question replies are claimed, so they draw as a card in the chat.
 * parse takes the message's text and returns the card's data, or null for any other message.
 */
function messageCard(kind, parse) {
  const read = (event) => (event.type === 'user/message' && event.surfaceOp === 'append' && event.data.source?.kind === 'user' && event.data.content?.length === 1 && event.data.content[0].type === 'text'
    ? parse(event.data.content[0].text) : null)
  return {
    kind,
    target: 'chat',
    match: (event) => (read(event) ? { id: String(event.data.id), role: 'start', exclusive: true } : null),
    start: (_context, { event }) => ({ seq: event.seq, time: event.time, ...read(event) }),
    update: (context) => context.state,
    buildViewNode: (context) => {
      if (context.state === undefined) return null
      const { seq, ...data } = context.state
      const location = context.start?.location ?? { kind: 'unresolved' }
      return { key: context.key, kind, id: context.id, target: 'chat', anchorSeq: seq, location,
        groupTree: location.kind === 'step' && location.step.step === 1 ? 'exchange' : 'input', visibility: 'visible', data }
    },
  }
}
const REPLY_NODE = 'cockpit-update-reply'
const replyDefinition = messageCard(REPLY_NODE, parseReply)

/** A resolved or reopened thread (claimMessage and signalMessage in lib/updates.js), drawn as one line in the chat. */
const SIGNAL_NODE = 'cockpit-update-signal'
const signalDefinition = {
  ...replyDefinition,
  kind: SIGNAL_NODE,
  match: (event) => (event.type === 'user/message' && event.surfaceOp === 'append' && event.data.source?.kind === SIGNAL_NODE ? { id: String(event.data.id), role: 'start', exclusive: true } : null),
  start: (_context, { event }) => ({ seq: event.seq, time: event.time, id: event.data.source.update, title: event.data.source.title, action: event.data.source.action, ...(event.data.source.action === 'ran' ? { run: event.data.source.state, code: event.data.source.code } : {}) }),
  buildViewNode: (context) => {
    const node = replyDefinition.buildViewNode(context)
    return node && { ...node, kind: SIGNAL_NODE }
  },
}

/** What the agent gets from Updates, as one line for DSH's list of queued messages; null for any other text. */
function queueLine(text) {
  const reply = parseReply(text)
  if (reply) return 'Reply to ' + reply.id + ': ' + reply.text
  const m = /^<system-reminder>\nThe user (says|ran the command of) update (U\d+) \("([^\n]*)"\) (?:is resolved|from the card\. It ([^\n]*)\.\n)/.exec(text)
  return m ? (m[1] === 'says' ? 'Resolve ' + m[2] : 'You ran the command of ' + m[2] + ': it ' + m[4].replace('by the user', 'by you')) + ' · ' + m[3] : null
}
/** DSH's rule for such a text (uiConversation.userText): all of it, or nothing. */
const queueRule = { id: 'rs-dsh-cockpit-queued', order: 5, match(text, from) { const line = from === 0 ? queueLine(text) : null; return line === null ? undefined : { id: this.id, start: 0, end: text.length, data: { text: line } } } }

/** The user answered or resolved it, and the agent has not settled it yet. */
const withAgent = (t) => t.state === 'open' && Boolean(t.pending)
/** The agent works on it, or has it in its running turn: not in DSH's queue any more. */
const atWork = (t) => withAgent(t) && !t.queued
/** On the user's list: open, and not with the agent. */
const threadWaits = (t) => t.state === 'open' && !t.pending && !isRunning(t)
/** The user runs its command, and it has not ended. */
const isRunning = (t) => Boolean(t.run) && t.run.state === 'running'
/** Something the agent needs from the user, not only news. */
const isAsk = (t) => threadWaits(t) && !t.fyi
const openThreads = (data, sessionId) => (data && data.threads ? data.threads.filter((t) => threadWaits(t) && (sessionId === undefined || t.sessionId === sessionId)) : [])
/** A host from before threads were handed over does not say which are with the agent: the ones the user wrote last in. */
const readView = (data) => (!data || data.handover || !Array.isArray(data.threads) ? data
  : { ...data, threads: data.threads.map((t) => (t.state === 'open' && t.messages.length && t.messages[t.messages.length - 1].from === 'user' ? { ...t, pending: {} } : t)) })
/** The open asks of a board's steps: Map of step to thread. */
const boardAsks = (data, board) => new Map((data && data.threads ? data.threads : []).filter((t) => t.state === 'open' && t.step !== undefined && t.board === board).map((t) => [t.step, t]))
/** Who such a step waits on instead. */
const agentWait = (ask) => 'the agent (' + ask.id + ')'
/** The board with each step whose ask is with the agent waiting on the agent, not on the user. */
function withAsks(board, asks) {
  if (!board || !Array.isArray(board.tasks)) return board
  return { ...board, tasks: board.tasks.map((t) => { const ask = asks.get(t.item); return ask && withAgent(ask) && t.waitingOn === 'user' ? { ...t, waitingOn: agentWait(ask) } : t }) }
}
/**
 * This session's threads first, then asks before news, then the last posted. Nothing here
 * changes when the user answers or the agent takes the answer, so a card stays where it is.
 */
function orderThreads(threads, sessionId) {
  const rank = (t) => (t.sessionId === sessionId ? 0 : 2) + (t.fyi ? 1 : 0)
  const posted = (t) => Number(t.id.slice(1))
  return [...threads].sort((a, b) => rank(a) - rank(b) || posted(b) - posted(a))
}

/** The conversations of a board: the ones DSH lists, without subagents, last updated first. */
const boardConversations = (ids, sessions) => (ids || []).filter((id) => sessions[id] && sessions[id].origin !== 'subagent').sort((a, b) => (sessions[b].updatedAt || 0) - (sessions[a].updatedAt || 0))

/** The lines of a command its card shows before "Show all". */
const RUN_LINES = 5
/** What the agent asked to get, as the host compares it. */
const sendOf = (t) => ({ worked: Boolean(t.output && t.output.worked), failed: Boolean(t.output && t.output.failed) })
const sentWords = (send) => (send.worked && send.failed ? 'Its output, whether it works or fails.' : send.failed ? 'If it fails, also its output. If it works, not.' : send.worked ? 'If it works, also its output. If it fails, not.' : 'Not its output.')
/** What it did get. */
const gotWords = (run) => ((run.state === 'worked' ? run.send.worked : run.state !== 'lost' && run.send.failed) ? 'The agent also got the output' : 'The agent did not get the output')
const runTitle = (run) => ({ running: 'Running', worked: 'Worked', failed: run.error ? 'Could not start' : 'Failed', stopped: 'Stopped', limit: 'Ended', lost: 'Result not known' })[run.state]
const lasted = (ms) => { const s = Math.round(ms / 1000); return s < 60 ? s + ' s' : Math.floor(s / 60) + ' min ' + (s % 60) + ' s' }
function runDetail(run) {
  if (run.state === 'lost') return ' · DSH restarted while it ran. It may still be running.'
  const how = run.state === 'limit' ? ' at the limit of ' + Math.round(run.limit / 60000) + ' minutes' : run.state !== 'failed' ? '' : run.error ? ': ' + run.error : run.code === undefined ? ' by the signal ' + run.signal : ' with exit code ' + run.code
  return how + (run.ms === undefined || run.error ? '' : ' · ' + lasted(run.ms))
}

function makeUpdates(React, { primitives, whenText, chevIcon, url, pollMs, CopyButton, warnIcon }) {
  const h = React.createElement
  /** DSH's own spinner; the words beside it say what it means. */
  const spinner = (size = 12) => { const Dot = primitives() && primitives().StateDot; return Dot ? h(Dot, { state: 'ongoing', size }) : null }
  // The update a link asked for, until its card is drawn.
  let wanted
  const want = (id) => { wanted = id ? { id, at: Date.now() } : undefined }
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
          publish(res.ok ? { data: readView(body), error: body.error } : { data: f.state.data, error: body.error })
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
      // A refused answer brings the threads too: the one it was for says why.
      const data = res.ok && answer.threads ? answer : answer.view
      if (data) {
        // Drop an answer already on its way: it may be older than this change.
        f.run += 1
        clearTimeout(f.timer)
        publish({ data: readView(data) })
        f.timer = setTimeout(load, pollMs)
        // The other lists and the HQ count show it at once too, not at their next poll.
        for (const other of feeds.values()) if (other !== f && other.subs.size) other.load()
      }
      if (!res.ok) throw new Error(answer.error || 'HTTP ' + res.status)
      return answer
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

  const hostIcon = (name, size) => { const Icon = (primitives() || {})[name]; return Icon ? h(Icon, { size }) : null }
  const runIcon = (state, size = 14) => (state === 'worked' ? h('span', { className: 'dshc-runok' }, hostIcon('IconCheckCircleOutlineRegular', size))
    : state === 'failed' || state === 'limit' ? h('span', { className: 'dshc-runbad' }, hostIcon('IconCloseCircleFillRegular', size)) : state === 'stopped' ? h('span', { className: 'dshc-runoff' }, hostIcon('IconStopFillRegular', size)) : warnIcon())
  /**
   * The command as it runs. A word never breaks at its hyphens. Several lines have numbers, drawn by the style so that they are
   * never copied, and what wraps is set in: so the rest of a long line cannot be taken for a command of its own.
   */
  const words = (command) => { const lines = command.split('\n'); return lines.map((line, n) => h('span', { key: n, className: 'dshc-line', 'data-numbered': lines.length > 1 ? '' : undefined },
    line.split(/(\s+)/).map((w, i) => (i % 2 ? w : h('span', { key: i, className: 'dshc-word' }, w))))) }

  /** What the user confirms: the command as it was when they pressed play, and what goes to the agent. */
  function RunDialog({ shown, close, run }) {
    const { Modal, Button } = primitives()
    return h(Modal, { open: true, onClose: close, title: 'Run this command?', closeLabel: 'Close',
      footer: h(React.Fragment, null, h(Button, { variant: 'outline', onClick: close }, 'Cancel'), h(Button, { variant: 'primary', onClick: run }, shown.lost ? 'Run again' : 'Run')) },
    h('div', { className: 'dshc-rd', 'data-dsh-cockpit-card': '', 'data-run-dialog': '' },
      shown.lost ? h('p', { className: 'dshc-rdwarn', role: 'alert' }, warnIcon(), h('span', null, 'The last run has no known result. It may have finished, or still be running.')) : null,
      h('pre', { tabIndex: 0 }, h('code', null, words(shown.command))),
      shown.command.includes('\n') ? h('p', { className: 'dshc-rdn' }, 'It stops at the first line that fails.') : null,
      h('p', { className: 'dshc-rdw' }, hostIcon('IconFolderOpenOutlineRegular', 14), h('span', null, 'In ', h('b', null, shown.cwd), ', with your own permissions')),
      h('h4', null, 'What it does, in the agent\'s words'), h('p', { dir: 'auto' }, shown.does),
      h('h4', null, 'What the agent gets'),
      h('ul', null, h('li', null, 'The command and whether it worked (its exit code).'), h('li', null, sentWords(shown.send))),
      h('p', { className: 'dshc-rdn' }, 'You see the output here either way.')))
  }

  /** The command of an update with Copy, play where it may run, and the last run with its output. */
  function RunBox({ t, act, busy }) {
    const [shown, setShown] = React.useState(undefined)
    const [all, setAll] = React.useState(false)
    const [full, setFull] = React.useState(undefined)
    const [error, setError] = React.useState('')
    const run = t.run
    React.useEffect(() => { setFull(undefined) }, [run && run.id, run && run.state])
    // The command that ran, when the agent has asked for another one since.
    const other = run && run.command !== t.command
    const unsent = Boolean(run) && t.messages.some((m) => m.ran === run.id && m.unsent)
    const offer = t.offer || {}
    const host = primitives() || {}
    const play = offer.cwd && threadWaits(t) && host.Modal && host.Button
    const start = async () => {
      const a = shown
      setShown(undefined)
      setError('')
      try { await act({ action: 'run', id: t.id, command: a.command, cwd: a.cwd, send: a.send, last: a.last }) } catch (e) { setError(e.message) }
    }
    const earlier = async () => {
      try { const res = await fetch(url + '?output=' + encodeURIComponent(t.id), { cache: 'no-store' }); const body = await res.json(); if (!res.ok) throw new Error(body.error); if (body.output) setFull(body.output) } catch (e) { setError(e.message) }
    }
    // All of a running command's output goes on growing.
    React.useEffect(() => { if (full !== undefined && isRunning(t)) earlier() }, [run && run.ms])
    const box = (command, buttons) => {
      const lines = command.split('\n')
      const cut = !all && lines.length > RUN_LINES + 1
      return h('div', { className: 'dshc-cmd', 'data-command-box': '' },
        h('div', { className: 'dshc-runc' }, h('code', null, words(cut ? lines.slice(0, RUN_LINES).join('\n') : command)), cut ? h('button', { type: 'button', className: 'dshc-uplink', onClick: () => setAll(true) }, 'Show all ' + lines.length + ' lines') : null),
        h('span', { className: 'dshc-runb' }, buttons, h(CopyButton, { text: command, label: 'Copy command for ' + t.id, words: '' })))
    }
    const text = full === undefined ? run && run.tail : full
    const result = run ? h('div', { className: 'dshc-runo', 'data-run': run.state },
      h('div', { className: 'dshc-runh', role: 'status' }, isRunning(t) ? spinner() : runIcon(run.state), h('span', null, h('b', null, runTitle(run)), runDetail(run)),
        isRunning(t) ? h('button', { type: 'button', className: 'dshc-btn', onClick: () => act({ action: 'stop', id: t.id, run: run.id }).catch((e) => setError(e.message)) }, hostIcon('IconStopFillRegular', 12), 'Stop')
          : h('span', { className: 'dshc-runs' }, t.unreachable || unsent ? 'The agent did not get it' : t.queued ? '' : gotWords(run))),
      run.cut && full !== undefined ? h('p', { className: 'dshc-runm' }, 'Only the end was kept.') : null,
      full === undefined && run.more ? h('button', { type: 'button', className: 'dshc-uplink dshc-runm', onClick: earlier }, run.cut ? 'Show more of the output' : 'Show ' + run.more + ' earlier line' + (run.more === 1 ? '' : 's')) : null,
      text ? h('pre', { tabIndex: 0 }, text) : null) : null
    return h(React.Fragment, null,
      other ? h('div', { className: 'dshc-cmdbox' }, box(run.command), result) : null,
      t.command && (t.state === 'open' || !other) ? h('div', { className: 'dshc-cmdbox' },
        box(t.command, play ? h('button', { type: 'button', className: 'dshc-btn dshc-play', disabled: busy, title: 'See what it does, then run it', 'aria-label': 'Run the command of ' + t.id,
          onClick: () => setShown({ command: t.command, cwd: offer.cwd, does: t.does, send: sendOf(t), last: run ? run.id : null, lost: Boolean(run) && run.state === 'lost' }) }, hostIcon('IconPlayOutlineRegular', 14) || 'Run') : null),
        offer.terminal ? h('p', { className: 'dshc-runn' }, hostIcon('IconTerminalOutlineRegular', 14), h('span', null, 'Needs a terminal: ' + offer.terminal + ' Copy it, run it there, then press Resolve.')) : offer.copy ? h('p', { className: 'dshc-runn' }, h('span', null, offer.copy)) : null,
        other ? null : result) : null,
      error ? h('p', { className: 'dshc-uperr', role: 'alert' }, error) : null,
      shown ? h(RunDialog, { shown, close: () => setShown(undefined), run: start }) : null)
  }

  /** How many updates are on the user's list: orange when one of them asks for something, grey when all are news. waiting: sessions that wait for an approval, in HQ. */
  function UpdateCount({ threads, waiting = 0, ...props }) {
    const n = threads.filter(threadWaits).length + waiting
    if (!n) return null
    const asks = threads.filter(isAsk).length + waiting
    const words = n + ' open, ' + (asks ? asks + (asks === 1 ? ' needs you' : ' need you') : 'only news')
    return h('span', { ...props, className: asks ? 'dshc-n' : 'dshc-n dshc-nq', 'data-open-updates': n, role: 'img', title: words, 'aria-label': ' ' + words }, n)
  }

  /** Tasks | Updates | Inbox, and this session's Unattended switch. items: the open Inbox items, which wait for nobody, so quiet. */
  function TopBar({ tab, setTab, data, sessionId, act, items }) {
    const all = Boolean(data && data.unattendedAll)
    const pick = (value, label) => h('button', { type: 'button', 'aria-pressed': tab === value, 'data-board-tab': value, onClick: () => setTab(value) }, label)
    return h('div', { className: 'dshc-top' },
      h('span', { className: 'dshc-vsw', role: 'group', 'aria-label': 'Board tabs' }, pick('tasks', 'Tasks'),
        pick('updates', ['Updates', h(UpdateCount, { key: 'n', threads: openThreads(data, sessionId) })]),
        pick('inbox', ['Inbox', items ? h('span', { key: 'n', className: 'dshc-n dshc-nq', 'data-open-items': items }, items) : null])),
      h(Toggle, { label: 'Unattended', checked: all || Boolean(data && data.unattended), disabled: !data || all,
        title: all ? 'On for all sessions: turn that off in HQ' : 'For when you are not following this chat: the agent\'s news and questions go to Updates. What you ask in the chat is answered in the chat.',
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
    const mine = threadWaits(t)
    const ref = React.useRef(null)
    const light = React.useRef(null)
    React.useEffect(() => holdLight(light.current), [atWork(t)])
    // A link to this update opened the list: show it.
    React.useEffect(() => {
      if (!wanted || wanted.id !== t.id || Date.now() - wanted.at > 5000 || !ref.current) return
      wanted = undefined
      // One taller than the view opens at its title.
      const view = ref.current.closest('[data-dsh-cockpit-board]')
      ref.current.scrollIntoView({ block: view && ref.current.offsetHeight > view.clientHeight - 120 ? 'start' : 'center' })
      ref.current.focus({ preventScroll: true })
    })
    const button = (action, label, title) => h('button', { type: 'button', className: 'dshc-btn', disabled: busy, title, onClick: () => run({ action }) }, label)
    // The last run stands in the box of its command.
    const messages = t.messages.filter((m) => !m.ran || !t.run || m.ran !== t.run.id)
    const cut = !older && messages.length > 4 ? messages.length - 3 : 0
    return h('article', { className: 'dshc-up', 'data-update': t.id, 'data-state': t.state, 'data-waiting': isAsk(t) ? '' : undefined, 'data-with-agent': atWork(t) ? '' : undefined, 'data-queued': withAgent(t) && t.queued ? '' : undefined, ref, tabIndex: -1, 'aria-label': t.id + ' ' + t.title },
      h('header', { className: 'dshc-uphd' },
        h('span', { className: 'dshc-upt' }, h('span', { className: 'dshc-mono dshc-upid' }, t.id), t.title),
        !open ? button('reopen', 'Reopen')
          : isRunning(t) && !t.pending ? null
          : withAgent(t) && t.queued ? h('span', { className: 'dshc-queued' },
            h('span', { className: 'dshc-queued-w', role: 'status', title: t.queued === 'working' ? 'The agent is working. It takes this as its next turn.' : undefined }, hostIcon('IconQueueOutlineRegular', 14) || hostIcon('IconQueueOutlineMedium', 14), 'Queued'),
            h('button', { type: 'button', className: 'dshc-uplink', disabled: busy, title: t.queued === 'working' ? 'Put it into what the agent is doing now' : 'Start the agent on it', onClick: () => run({ action: 'sendNow' }) }, 'Send now'))
          : !mine ? h('span', { className: 'dshc-with', role: 'status' }, h('span', { className: 'dshc-mk', 'data-mark': 'now', 'aria-hidden': true }), 'With the agent')
          : h('span', { className: 'dshc-upacts' }, t.unreachable ? button('close', 'Close anyway', 'Close it for good: no agent will check it') : null,
            t.fyi ? button('resolve', 'Got it') : button('resolve', 'Resolve', 'Tell the agent this is settled: it checks, then closes it')),
        h('span', { className: 'dshc-upmeta' },
          sessionTitle && !openSession ? h('span', null, sessionTitle) : null,
          sessionTitle && openSession ? h('button', { type: 'button', className: 'dshc-uplink', title: 'Open this session', onClick: openSession }, sessionTitle) : null,
          h('span', null, whenText(t.updatedAt, now)),
          t.step !== undefined ? h('span', null, 'step ' + t.step) : null,
          open ? null : h('span', null, 'Resolved by ' + (t.resolvedBy === 'user' ? 'you' : 'the agent') + (t.reason ? ': ' + t.reason : '')))),
      h('div', { className: 'dshc-upms' },
        cut ? h('button', { type: 'button', className: 'dshc-uplink dshc-upold', onClick: () => setOlder(true) }, 'Show ' + cut + ' earlier') : null,
        messages.slice(cut).map((m, i) => h('div', { key: cut + i, className: 'dshc-upm', 'data-from': m.from, 'data-claim': m.claim ? '' : undefined, title: whenText(m.at, now) }, m.from === 'agent' && primitives() && primitives().MarkdownText
          ? h(primitives().MarkdownText, { text: m.text, labels: MARKDOWN_LABELS }) : h('span', { className: 'dshc-uptext' }, m.claim && !m.ran ? 'You marked this as resolved' : m.text), m.unsent ? h('small', { className: 'dshc-unsent' }, 'Not sent') : null))),
      (open && t.command) || t.run ? h(RunBox, { t, act, busy }) : null,
      withAgent(t) && t.queued === 'stopped' ? h('p', { className: 'dshc-upnote dshc-upquiet' }, 'The agent is not working now. It takes this after your next message in its conversation, or when you press Send now.') : null,
      mine && t.unreachable ? h('p', { className: 'dshc-upnote', role: 'alert' }, t.unreachable)
        : mine && t.returned ? h('p', { className: 'dshc-upnote', role: 'status' }, 'The agent stopped without answering this. You can send it again.')
        : mine && t.unsent ? h('p', { className: 'dshc-upnote', role: 'status' }, 'The agent did not get this: it was taken out of the queue. That also happens when DSH restarts.') : null,
      mine && t.replies ? h('div', { className: 'dshc-upq' }, t.replies.map((r) => h('button', { key: r, type: 'button', className: 'dshc-btn', disabled: busy, 'data-suggested': r === t.suggested ? '' : undefined, onClick: () => run({ action: 'reply', text: r }) },
        r, r === t.suggested ? h('small', null, 'suggested') : null))) : null,
      h('div', { className: 'dshc-upf' },
        h('textarea', { rows: 1, value: draft, placeholder: 'Reply…', 'aria-label': 'Reply to ' + t.id, onChange: (e) => setDraft(e.target.value),
          onKeyDown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !(e.nativeEvent && e.nativeEvent.isComposing)) { e.preventDefault(); send() } } }),
        h('button', { type: 'button', className: 'dshc-btn', disabled: busy || !draft.trim(), onClick: send }, 'Send')),
      error && !(mine && t.unreachable) ? h('p', { className: 'dshc-uperr', role: 'alert' }, error) : null,
      atWork(t) ? h('span', { className: 'dshc-glass', 'aria-hidden': true, style: { '--n': Number(t.id.slice(1)) } }, h('i'), h('i'), h('i')) : null,
      atWork(t) ? h('span', { className: 'dshc-light', 'aria-hidden': true, ref: light, style: { '--n': Number(t.id.slice(1)) } }, h('i'), h('i'), h('i'), h('i')) : null)
  }

  /** The threads of one session, the open ones first. */
  function UpdatesView({ data, error, act, sessionId, now, openPage }) {
    const [showDone, setShowDone] = React.useState(false)
    if (!data) return h('p', { className: 'dshc-msg', role: error ? 'alert' : undefined }, error ? 'Updates unavailable: ' + error : 'Loading updates…')
    const mine = data.threads.filter((t) => t.sessionId === sessionId)
    const open = orderThreads(mine.filter((t) => t.state === 'open'), sessionId)
    const done = mine.filter((t) => t.state !== 'open')
    const cards = (list) => list.map((t) => h(Thread, { key: t.id, t, now, act }))
    return h('div', { 'data-updates': '' },
      openPage ? h('div', { className: 'dshc-uptools' }, h('button', { type: 'button', className: 'dshc-uplink', 'data-all-updates': '', onClick: openPage }, 'All sessions in HQ ›')) : null,
      error ? h('p', { className: 'dshc-msg dshc-err', role: 'alert' }, error) : null,
      h('div', { className: 'dshc-ups' },
        open.length ? cards(open) : h('p', { className: 'dshc-agnote' }, 'Nothing needs you.'),
        done.length ? h('button', { type: 'button', className: 'dshc-done-h', 'aria-expanded': showDone, onClick: () => setShowDone(!showDone) }, chevIcon(showDone), 'Resolved ' + done.length) : null,
        showDone ? cards(done) : null))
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

  /** "✓ You marked U5 as resolved · title", in the chat where the agent got it. */
  function SignalLine({ data, openUpdates }) {
    if (data.action === 'ran') {
      const how = { worked: 'it worked', failed: data.code === undefined ? 'it failed' : 'it failed with exit code ' + data.code, stopped: 'you stopped it', limit: 'it was ended at the time limit', lost: 'its result is not known' }[data.run]
      return h('div', { className: 'dshc-sig', 'data-update-signal': data.id, 'data-action': data.action },
        h('button', { type: 'button', title: 'Open Updates', onClick: openUpdates }, runIcon(data.run), h('span', null, 'You ran the command of ' + data.id + ': ' + how + ' · ' + data.title)))
    }
    const Icon = primitives() && primitives()[data.action === 'reopened' ? 'IconRefreshOutlineRegular' : 'IconCheckCircleOutlineRegular']
    return h('div', { className: 'dshc-sig', 'data-update-signal': data.id, 'data-action': data.action },
      h('button', { type: 'button', title: 'Open Updates', onClick: openUpdates }, Icon ? h(Icon, { size: 14 }) : null, h('span', null, 'You ' + (data.action === 'claimed' ? 'marked ' + data.id + ' as resolved' : data.action + ' ' + data.id) + ' · ' + data.title)))
  }

  /** One line above the message box while the session is unattended, needs the user or has news for them. */
  function UpdatesStrip({ data, sessionId, open }) {
    if (!data) return null
    const list = openThreads(data, sessionId)
    const asks = orderThreads(list.filter((t) => !t.fyi), sessionId)
    const n = list.length
    const on = data.unattended || data.unattendedAll
    if (!on && !n) return null
    // Short beside what needs the user, which a narrow strip would otherwise cut off.
    const mode = !on ? '' : n ? 'Unattended' : 'Unattended: the agent\'s news and questions go to Updates'
    const need = asks.length > 1 ? asks.length + ' updates need you' : asks.length ? 'Needs you:' : ''
    const rest = asks.length === 1 ? ' ' + asks[0].title : asks.length ? '' : n ? n + ' open update' + (n === 1 ? '' : 's') : ''
    const words = [mode, need + rest].filter(Boolean).join(' · ')
    const go = () => open(asks.length ? asks[0].id : undefined)
    return h('div', { 'data-dsh-cockpit-dock': '', 'data-updates-strip': '' },
      h('div', { className: 'dshc-strip', role: 'button', tabIndex: 0, title: words, 'aria-label': words + ' · Updates', 'data-kind': need ? 'needs you' : undefined, onClick: go, onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go() } } },
        need ? h('span', { className: 'dshc-ic' }, warnIcon()) : null,
        h('span', { className: 'dshc-focus dshc-trunc' }, mode, mode && need + rest ? ' · ' : '', need ? h('span', { className: 'dshc-need' }, need) : null, rest), h('span', { className: 'dshc-go' }, 'Updates ›')))
  }
  return { useUpdates, want, spinner, Toggle, Thread, UpdateCount, TopBar, UpdatesView, UpdatesStrip, ReplyCard, SignalLine }
}

return { holdLight, UPDATES_CSS, parseReply, messageCard, REPLY_NODE, replyDefinition, SIGNAL_NODE, signalDefinition, queueLine, queueRule, withAgent, atWork, threadWaits, isRunning, isAsk, openThreads, readView, boardAsks, agentWait, withAsks, orderThreads, boardConversations, sendOf, sentWords, gotWords, runTitle, runDetail, makeUpdates }
})(),
"./hq.js": (() => {
// HQ, the left sidebar's page: the updates and the open ideas of every board,
// by project. An import-free module (client/build.mjs inlines it); the host's
// half is lib/hq.js, and the cards and counts come from makeUpdates.
const HQ_CSS = [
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
function parseRefine(text) {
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
function hqModel(data, { threadWaits, isAsk }) {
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

const ideaAge = (iso, now) => {
  const d = Math.floor((now - Date.parse(iso)) / 864e5)
  return !(d >= 0) ? (d < 0 ? 'today' : '') : d < 1 ? 'today' : d < 2 ? 'yesterday' : d < 14 ? d + ' days ago' : d < 60 ? Math.floor(d / 7) + ' weeks ago' : Math.floor(d / 30) + ' months ago'
}

const CHOICE = 'dsh-cockpit.hq.project'
function readChoice() { try { const c = JSON.parse(localStorage.getItem(CHOICE)); return c && typeof c.id === 'string' ? c : null } catch { return null } }
function keepChoice(c) { try { if (c) localStorage.setItem(CHOICE, JSON.stringify(c)); else localStorage.removeItem(CHOICE) } catch {} }

function makeHq(React, { primitives, chevIcon, warnIcon, trayIcon, ui, rules }) {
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

return { HQ_CSS, parseRefine, hqModel, ideaAge, makeHq }
})()
};
var require = (name) => (Object.prototype.hasOwnProperty.call(__local, name) ? __local[name] : shellRequire(name));
// dsh-cockpit's browser half (design section 6, C · Outline, refined, with
// the owner's changes): the read-only Board tab in the right sidebar, the
// progress strip above the chat input, and the chat cards of the four board
// tools. A plain CommonJS body: client/build.mjs wraps it in the module-loader
// factory and inlines lib/rows.js, lib/present.js and client/src/command-box.js,
// so the tab, the strip, the cards and the hub's tree text share their rules.
// Its shell require is react; the chat cards also take the host's tool row
// from ui-primitives when the shell has it (see cardPrimitives).
// Board text is rendered only as text (React escapes it); only http(s) URLs
// become links, in a new tab with rel="noopener noreferrer". Nothing here
// writes to the board or runs a command.
const React = require('react')
const { EMPTY_STATE, STATUS_MARK, boardFlags, boardGroups, boardRows, boardSegments, sectionOrder, segmentKind, driftState, driftWords, firstByItem, problems, progressText, prText, refUrl, rowCells, shortRef, stripModel, stripText, stripTitle, titleParts } = require('../../lib/rows.js')
const { callTitle } = require('../../lib/present.js')
const { inboxCount, inboxOf, inboxPrompts, openInbox, shownInbox } = require('../../lib/inbox.js')
const { makeCommandBox, copyStep, copyText } = require('./command-box.js')
const { SEG_GAP, SEG_HEIGHT, SEG_MIN, SEG_RADIUS, fillWidth, halfFill, segmentRadius, segmentWidths, segmentsNeed, stackRuns, wholePx } = require('./segments.js')
const { edgeId, graphFocus, graphLayout } = require('./graph.js')
const { REPLY_NODE, UPDATES_CSS, agentWait, boardAsks, boardConversations, isAsk, makeUpdates, messageCard, orderThreads, threadWaits, replyDefinition, SIGNAL_NODE, queueRule, signalDefinition, withAgent, withAsks } = require('./updates.js')
const { HQ_CSS, makeHq, parseRefine } = require('./hq.js')
const REFINE_NODE = 'cockpit-refine-idea'
const refineDefinition = messageCard(REFINE_NODE, parseRefine)
const h = React.createElement

/**
 * The host's shared components and icons (ui-primitives: StateDot, the
 * Icon* set, DisclosureRow), so the tab, the strip and the cards look like
 * the rest of DSH. Required on first use; null when the shell has none, and
 * then every use falls back to a drawn equivalent.
 */
let primitivesCache
function primitives() {
  if (primitivesCache === undefined) {
    try { primitivesCache = require('@deepseek-ai/dsh-client-ui-primitives') || null } catch { primitivesCache = null }
  }
  return primitivesCache
}
const cardPrimitives = primitives
const { CommandBox, CopyButton } = makeCommandBox(React, { copyIcon: () => copyHostIcon() })

// The package name, which client/build.mjs defines from package.json.
const ID = __packageId
const KIND = 'dsh-cockpit-board'
const POLL_MS = 2000
// With no board bound, a failed answer or a 404 (route.enabled: false), the next poll waits longer.
const IDLE_MS = 10000
// Relative to the document, as dsh-client-ui-deliverables does, so a mounted app works.
const VIEW = 'api/dsh-cockpit/view'
// The board tools whose chat cards this bundle draws (tool.call.toolview keys).
const TOOLS = ['board_open', 'board_read', 'board_add', 'board_update', 'board_inbox', 'board_process', 'board_updates']

// ---- Style: host tokens only (dsh-client-ui-theme), one stylesheet in the head ----
// The panel's own colour names, set per theme on its root. Where a host token
// misses the spec's contrast rule in the light theme (text 4.5:1, marks 3:1),
// the light value mixes it toward label-primary; the PR body has the table.
const TOKENS = [
  '[data-dsh-cockpit-board],[data-dsh-cockpit-dock],[data-dsh-cockpit-card]{',
  '--dshc-l0:var(--dsw-alias-bg-base);--dshc-l1:var(--dsw-alias-bg-skeleton);--dshc-l2:var(--dsw-alias-bg-module-platform);',
  '--dshc-border:var(--dsw-alias-border-l1);--dshc-p:var(--dsw-alias-label-primary);--dshc-s:var(--dsw-alias-label-secondary);',
  '--dshc-mark:var(--dsw-alias-label-tertiary);--dshc-info:var(--dsw-alias-state-business-primary);',
  // Light: label-tertiary text is 3.7:1 on white, so tertiary text uses label-secondary.
  '--dshc-t:var(--dsw-alias-label-secondary);',
  '--dshc-warn:color-mix(in srgb,var(--dsw-alias-state-warn-label) 65%,var(--dsw-alias-label-primary));',
  '--dshc-warn-mark:var(--dsw-alias-state-warn-primary);',
  '--dshc-ok:color-mix(in srgb,var(--dsw-alias-state-success-primary) 60%,var(--dsw-alias-label-primary));',
  '--dshc-ok-mark:color-mix(in srgb,var(--dsw-alias-state-success-primary) 80%,var(--dsw-alias-label-primary));',
  '--dshc-err:color-mix(in srgb,var(--dsw-alias-state-error-primary) 80%,var(--dsw-alias-label-primary))}',
  'body[data-ds-dark-theme] [data-dsh-cockpit-board],body[data-ds-dark-theme] [data-dsh-cockpit-dock],body[data-ds-dark-theme] [data-dsh-cockpit-card]{--dshc-t:var(--dsw-alias-label-tertiary);--dshc-warn:var(--dsw-alias-state-warn-label);',
  '--dshc-ok:var(--dsw-alias-state-success-primary);--dshc-ok-mark:var(--dsw-alias-state-success-primary);--dshc-err:var(--dsw-alias-state-error-primary)}',
].join('')
const MONO = 'var(--ds-font-family-code,ui-monospace,monospace)'
const CSS = [
  TOKENS,
  '[data-dsh-cockpit-board]{box-sizing:border-box;height:100%;overflow:auto;color:var(--dshc-p);font-size:13px;line-height:20px;font-variant-numeric:tabular-nums}',
  '[data-dsh-cockpit-board] *{box-sizing:border-box}',
  // The top stays while the rest scrolls: over the cards and their light, and, as the board is a layer of its own, under DSH's
  // menus. What is scrolled to or focused stops below it. In a very low window it scrolls along, as it would take most of it.
  '[data-dsh-cockpit-board]{isolation:isolate;scroll-padding-top:100px}.dshc-sticky{position:sticky;top:0;z-index:3;background:var(--dshc-l0);border-bottom:1px solid var(--dshc-border)}.dshc-sticky *{scroll-margin-top:-100px}',
  '@media (max-height:480px){[data-dsh-cockpit-board]{scroll-padding-top:0}.dshc-sticky{position:static}}',
  '.dshc-mono{font-family:' + MONO + ';font-variant-ligatures:none}',
  '.dshc-trunc{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  '.dshc-wrap{display:block;min-width:0;overflow-wrap:anywhere}',
  '[data-dsh-cockpit-board] a{color:inherit;text-decoration:none}[data-dsh-cockpit-board] a:hover{text-decoration:underline}',
  '.dshc-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}',
  '.dshc-hd{padding:10px 12px;border-bottom:1px solid var(--dshc-border)}',
  '.dshc-hd1{display:flex;align-items:baseline;justify-content:space-between;gap:12px}',
  // The left side takes the room the meta leaves, so a key with no parent is not cut short.
  '.dshc-hdl{display:flex;align-items:baseline;gap:8px;min-width:0;flex:1 1 auto}',
  '.dshc-key{font-size:13px;font-weight:500;flex:none;max-width:60%}',
  '.dshc-parent{font-size:12px;color:var(--dshc-t)}',
  '.dshc-meta{font-size:12px;color:var(--dshc-t);white-space:nowrap;flex:none}',
  '.dshc-drift{font-size:12px;line-height:16px;color:var(--dshc-t);margin-top:2px}',
  '.dshc-process{font-size:12px;line-height:16px;color:var(--dshc-t);margin-top:2px}',
  '.dshc-vbar{display:flex;align-items:center;justify-content:space-between;padding:4px 12px;font-size:12px;color:var(--dshc-s)}',
  '.dshc-vtoggle{height:20px;padding:0 6px;font-size:11px}',
  '.dshc-track{display:flex;flex-wrap:wrap;align-items:center;gap:3px 6px;font-size:11px;line-height:16px;color:var(--dshc-s);margin-top:2px}',
  '.dshc-track-item{display:inline-flex;align-items:center;gap:2px}',
  '.dshc-track-item[data-status=done]{color:var(--dshc-ok)}',
  '.dshc-track-item[data-status=now]{color:var(--dshc-p);font-weight:600}',
  '.dshc-track-item[data-status=waiting]{color:var(--dshc-warn)}',
  '.dshc-tag-stage{background:var(--dshc-l1);color:var(--dshc-s);border:1px solid var(--dshc-border)}',
  '.dshc-sec{padding:8px 12px 10px;border-bottom:1px solid var(--dshc-border)}',
  // Section titles as the host's panels write them (the todo panel): 12-13 px, medium, sentence case.
  '.dshc-sech{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:500;line-height:18px;margin-bottom:6px}',
  '.dshc-warn{color:var(--dshc-warn)}.dshc-err{color:var(--dshc-err)}',
  '.dshc-cmd{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:start;background:var(--dshc-l2);border:1px solid var(--dshc-border);border-radius:6px;padding:4px 4px 4px 10px;margin-top:4px;position:relative}',
  '.dshc-cmd code{font-family:' + MONO + ';font-size:12px;line-height:18px;padding:3px 0;color:var(--dshc-p);white-space:pre-wrap;overflow-wrap:anywhere;min-width:0}',
  // The host's small outline button (ui-primitives Button, variant outline, size sm), 24 px tall in a box.
  '.dshc-btn{display:inline-flex;align-items:center;gap:4px;height:24px;padding:0 8px;border-radius:var(--dsw-radius-sm,6px);border:.5px solid var(--dsw-alias-border-l3,var(--dshc-border));background:transparent;color:var(--dshc-p);font:inherit;font-size:12px;font-weight:500;line-height:1;cursor:pointer;white-space:nowrap;flex:none}',
  '.dshc-btn:disabled{opacity:.5;cursor:default}',
  '.dshc-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}',
  '.dshc-btn[data-copy-state=failed]{color:var(--dshc-err)}',
  '.dshc-prob{display:grid;grid-template-columns:16px minmax(0,1fr) 20px;column-gap:8px;align-items:start;width:100%;min-height:28px;padding:4px 0;border:0;background:none;font:inherit;font-size:12px;line-height:18px;color:var(--dshc-p);text-align:left;cursor:pointer}',
  '.dshc-prob .dshc-ic{color:var(--dshc-err);display:flex;padding-top:2px}.dshc-prob .dshc-go{color:var(--dshc-t);display:flex;justify-content:center;padding-top:2px}',
  // The whole board's progress, inside the header: the count on the key's line, the bar under it.
  // The whole board's progress: the first card of the sections, drawn as a parent's header is
  // (same border, padding and bar box), so its bar starts and ends where every group's bar does.
  '.dshc-overall{border:.5px solid var(--dsw-alias-border-l3,var(--dshc-border));border-radius:var(--dsw-radius-md,8px);background:var(--dshc-l1);padding:6px 10px}',
  '.dshc-overall-title{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;column-gap:8px;font-size:12px;line-height:18px;color:var(--dshc-s)}',
  '.dshc-overall-title strong{font-weight:500;color:var(--dshc-p)}',
  // The overall bar's key: one swatch and count per state present, wrapping on a narrow tab.
  '.dshc-legend{display:flex;flex-wrap:wrap;gap:2px 10px;margin-top:2px;font-size:11px;line-height:16px;color:var(--dshc-s)}',
  '.dshc-legend>span{display:inline-flex;align-items:center;gap:4px;white-space:nowrap}',
  '.dshc-legend .dshc-run{display:inline-block;flex:none;width:8px;height:8px;border-radius:2px}',
  // List | Graph, and Compact | Expanded for flows, on one bar above the sections.
  '.dshc-vbar{gap:8px}',
  '.dshc-vsw{display:inline-flex;border:.5px solid var(--dsw-alias-border-l3,var(--dshc-border));border-radius:var(--dsw-radius-sm,6px);overflow:hidden}',
  '.dshc-vsw button{height:22px;padding:0 10px;border:0;background:none;font:inherit;font-size:12px;color:var(--dshc-s);cursor:pointer}',
  '.dshc-vsw button+button{border-left:.5px solid var(--dsw-alias-border-l3,var(--dshc-border))}',
  '.dshc-vsw button[aria-pressed=true]{background:var(--dshc-l2);color:var(--dshc-p);font-weight:500}',
  // The graph view: nodes in whole pixels over an SVG of their edges.
  '.dshc-graph{padding:8px 12px 12px}',
  '.dshc-gbox{position:relative;width:100%}',
  '.dshc-gsvg{position:absolute;left:0;top:0;overflow:visible;pointer-events:none}',
  '.dshc-gsvg path{fill:none;stroke:var(--dshc-mark);stroke-width:1}',
  '.dshc-gsvg path[data-edge=depends]{stroke-dasharray:4 3;stroke:var(--dshc-s)}',
  '.dshc-gn{position:absolute;display:grid;grid-template-columns:12px minmax(0,1fr);column-gap:6px;align-content:center;padding:4px 8px;border:1px solid var(--dshc-border);border-radius:var(--dsw-radius-sm,6px);background:var(--dshc-l0);font:inherit;font-size:12px;line-height:16px;color:var(--dshc-p);text-align:left;cursor:pointer;overflow:hidden}',
  '.dshc-gn:hover{border-color:var(--dshc-s)}',
  // A parent is a box behind its steps: its mark, title and count in a header line, its steps inside.
  '.dshc-gc{position:absolute;display:block;padding:0;border:.5px solid var(--dsw-alias-border-l3,var(--dshc-border));border-radius:var(--dsw-radius-md,8px);background:color-mix(in srgb,var(--dshc-l1) 60%,transparent);font:inherit;color:var(--dshc-p);text-align:left;cursor:pointer}',
  '.dshc-gc:hover{border-color:var(--dshc-s)}',
  '.dshc-gch{display:grid;grid-template-columns:12px minmax(0,1fr) auto;column-gap:6px;align-items:center;height:30px;padding:0 8px;font-size:12px;line-height:16px}',
  '.dshc-gch .dshc-gt{font-weight:500}',
  '.dshc-gch .dshc-gs{font-size:11px;color:var(--dshc-t);white-space:nowrap}',
  '.dshc-gc[data-kind=now]{border-color:color-mix(in srgb,var(--dshc-info) 60%,var(--dshc-border))}',
  '.dshc-gc[data-kind=done],.dshc-gc[data-kind=dropped]{color:var(--dshc-s)}',
  // The lines go over the boxes and under the steps.
  '.dshc-gsvg{z-index:1}.dshc-gn{z-index:2}',
  '.dshc-gn[data-kind=now]{border-color:var(--dshc-info)}',
  '.dshc-gn[data-kind="needs you"]{border-color:var(--dshc-warn-mark);box-shadow:inset 0 0 0 1px var(--dshc-warn-mark)}',
  '.dshc-gn[data-kind=done],.dshc-gn[data-kind=dropped]{color:var(--dshc-s)}',
  '.dshc-gn[data-kind=dropped] .dshc-gt{text-decoration:line-through}',
  '.dshc-gn .dshc-cst{grid-row:1/3;align-self:center}',
  '.dshc-gn .dshc-gs{grid-column:2;font-size:11px;color:var(--dshc-t);font-weight:400}',
  // Hover or focus a node: everything but it, its dependencies, its dependants and their edges dims.
  '.dshc-gbox[data-focus] .dshc-gn:not([data-lit]),.dshc-gbox[data-focus] .dshc-gc:not([data-lit])>.dshc-gch{opacity:.3}',
  '.dshc-gbox[data-focus] .dshc-gc:not([data-lit]){border-color:color-mix(in srgb,var(--dshc-border) 50%,transparent)}',
  '.dshc-gbox[data-focus] .dshc-gsvg path:not([data-lit]){opacity:.15}',
  '.dshc-gbox[data-focus] .dshc-gsvg path[data-lit]{stroke:var(--dshc-p);stroke-width:1.5}',
  // The one thing that moves on the board: a lit dependency line's dashes run from the step that
  // comes first to the step that waits for it (each path starts at its dependency, graphLayout),
  // one dash period (7 px: "4 3") every 0.5 s. Off when the system asks for reduced motion.
  '@keyframes dshc-flow{from{stroke-dashoffset:0}to{stroke-dashoffset:-7}}',
  '.dshc-gbox[data-focus] .dshc-gsvg path[data-edge=depends][data-lit]{animation:dshc-flow .5s linear infinite}',
  '@media (prefers-reduced-motion:reduce){.dshc-gbox[data-focus] .dshc-gsvg path[data-edge=depends][data-lit]{animation:none}}',
  '.dshc-gbox[data-focus] .dshc-gn[data-lit=self],.dshc-gbox[data-focus] .dshc-gc[data-lit=self]{border-color:var(--dshc-p)}',
  // The pinned node: an accent ring outside its border, so it reads as chosen, not only hovered.
  '.dshc-gn[data-pin],.dshc-gc[data-pin]{outline:2px solid var(--dshc-info);outline-offset:1px}',
  // The Agents view: the session's subagent tree as DSH's header dropdown draws it (ui-subagent's
  // CatalogDropdown rows: disclosure, status dot, label over its summary, tokens over time, open aside).
  '.dshc-agents{padding:8px 12px 12px}',
  '.dshc-aghead{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:24px;margin-bottom:6px;font-size:12px;line-height:16px;color:var(--dshc-s)}',
  '.dshc-agsum{display:inline-flex;align-items:center;gap:6px;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
  '.dshc-agtools{display:inline-flex;align-items:center;gap:6px;flex:none}',
  '.dshc-agtree,.dshc-agkids{list-style:none;margin:0;padding:0}',
  '.dshc-agbox{border:.5px solid var(--dsw-alias-border-l3,var(--dshc-border));border-radius:var(--dsw-radius-md,8px);padding:4px}',
  '.dshc-agkids{margin-left:16px;padding-left:3px;border-left:.5px solid var(--dsw-alias-border-l2,var(--dshc-border))}',
  '.dshc-agrow{display:flex;align-items:flex-start;gap:6px;width:100%;min-height:40px;padding:5px 4px 5px 6px;border:0;border-radius:var(--dsw-radius-md,8px);background:none;font:inherit;font-size:12px;line-height:17px;color:var(--dshc-p);text-align:left;cursor:pointer}',
  '.dshc-agrow:hover,.dshc-agrow:focus-visible{background:var(--dsw-alias-interactive-bg-hover);outline:none}',
  '.dshc-agrow[aria-disabled=true]{cursor:default}',
  '.dshc-agdisc,.dshc-agdisc-space{flex:none;width:14px;height:17px}',
  '.dshc-agdisc{display:inline-flex;align-items:center;justify-content:center;padding:0;border:0;background:none;color:var(--dshc-t);cursor:pointer}',
  '.dshc-agdisc:hover{color:var(--dshc-p)}',
  '.dshc-agdot{flex:none;display:inline-flex;align-items:center;justify-content:center;width:14px;height:17px}',
  '.dshc-agtext{flex:1 1 auto;min-width:0;display:flex;flex-direction:column}',
  '.dshc-aglabel,.dshc-agline{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  '.dshc-agline,.dshc-agmetrics{font-size:11px;line-height:15px;color:var(--dshc-t)}',
  '.dshc-agmodel{font-family:' + MONO + ';font-variant-ligatures:none}',
  '.dshc-agmetrics{flex:none;display:grid;grid-template-rows:17px 15px;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}',
  '.dshc-agmetrics>:first-child{line-height:17px}',
  '.dshc-agaside,.dshc-agaside-space{flex:none;width:24px;height:24px;margin-top:2px}',
  '.dshc-agaside{display:inline-flex;align-items:center;justify-content:center;padding:0;border:0;border-radius:var(--dsw-radius-sm,6px);background:none;color:var(--dshc-t);cursor:pointer}',
  '.dshc-agaside:hover,.dshc-agaside:focus-visible{background:var(--dsw-alias-interactive-bg-hover);color:var(--dshc-p)}',
  '.dshc-agnote{padding:8px 10px;font-size:12px;line-height:16px;color:var(--dshc-s)}',
  // Under Running, a finished agent shown only for the running one below it: dimmed, its row only.
  '.dshc-agents li[data-agent-context]>.dshc-agrow{opacity:.6}',
  '.dshc-agnote[data-kind=error]{color:var(--dshc-err)}',
  // The drawn dots, when the host has no StateDot: running a ring with a quarter of the accent, done green, idle grey.
  '.dshc-agmk{box-sizing:border-box;display:inline-block;width:8px;height:8px;border-radius:50%;corner-shape:round;background:var(--dshc-mark)}',
  '.dshc-agmk[data-state=done]{background:var(--dshc-ok-mark)}',
  '.dshc-agmk[data-state=ongoing]{width:10px;height:10px;background:none;border:1.5px solid var(--dshc-border);border-top-color:var(--dshc-info)}',
  '.dshc-glegend{display:flex;flex-wrap:wrap;gap:4px 12px;margin-bottom:8px;font-size:11px;line-height:16px;color:var(--dshc-s)}',
  '.dshc-glegend svg{vertical-align:middle;margin-right:4px}',
  // The sections line up with the header's text (12 px in).
  '.dshc-groups{padding:8px 12px 12px;display:flex;flex-direction:column;gap:8px}',
  '.dshc-group{border:.5px solid var(--dsw-alias-border-l3,var(--dshc-border));border-radius:var(--dsw-radius-md,8px);overflow:hidden}',
  '.dshc-group-title{margin:0;padding:6px 10px;background:var(--dshc-l1);font-size:12px;font-weight:500;line-height:18px;color:var(--dshc-s);border-bottom:1px solid var(--dshc-border)}',
  '.dshc-group .dshc-li:last-child{border-bottom:0}',
  '.dshc-tree{margin:0;padding:0;list-style:none}',
  '.dshc-li{list-style:none;border-bottom:1px solid var(--dshc-border)}',
  '.dshc-li:focus{outline:2px solid var(--dshc-info);outline-offset:-2px}',
  // A task row: the status mark (16 px), the title, the PR, the chevron. The
  // status word and the step id are in the mark's and the title's tooltips,
  // as in the host's todo list, and in the expanded detail.
  '.dshc-row{display:grid;grid-template-columns:16px minmax(0,1fr) auto 20px;column-gap:8px;row-gap:2px;align-items:start;padding:6px 8px 6px 10px}',
  '.dshc-row>*{min-height:20px}',
  // A parent row is its section's header: the title and the count on one line, the bar under them at full width.
  '.dshc-li.dshc-parentrow{background:var(--dshc-l1)}',
  // The chevron column (and its gap) only takes room when the parent has details to open,
  // so the count ends where the bar does.
  '.dshc-parentrow .dshc-row{grid-template-columns:minmax(0,1fr) auto;padding:6px 10px}',
  '.dshc-parentrow .dshc-row[data-expandable]{grid-template-columns:minmax(0,1fr) auto 20px}',
  '.dshc-parentrow .dshc-ct{font-weight:500}',
  '.dshc-parentrow .dshc-cmeta,.dshc-parentrow .dshc-detail{grid-column:1/-1}',
  '.dshc-hdcount{font-size:12px;color:var(--dshc-s);white-space:nowrap;text-align:right}',
  '.dshc-cst{display:flex;align-items:center;justify-content:center;height:20px}',
  // The status marks: one 12 px circle each, a 1.5 px ring as DSH's StateDot step draws it,
  // filled or patterned like the status's bar segment (Mark).
  // corner-shape:round: DSH gives every element squircle corners; its own round marks opt out the same way.
  '.dshc-mk{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;flex:none;width:12px;height:12px;border-radius:50%;corner-shape:round;border:1.5px solid var(--dshc-mark);color:#fff}',
  '.dshc-mk[data-mark=done]{border-color:var(--dshc-ok-mark);background:var(--dshc-ok-mark)}',
  '.dshc-mk[data-mark=now]{border-color:var(--dshc-info);background:linear-gradient(to right,var(--dshc-info) 50%,transparent 50%)}',
  '.dshc-mk[data-mark=waiting]{background:var(--dshc-mark)}',
  '.dshc-mk[data-mark=needs-you]{border-color:var(--dshc-warn-mark);background:var(--dshc-warn-mark)}',
  '.dshc-mk[data-mark=next]{border-color:var(--dshc-s)}',
  // A next step's ring, as its bar segment's border: green when ready, dashed when blocked.
  '.dshc-mk[data-mark=ready]{border-color:var(--dshc-ok-mark)}',
  '.dshc-mk[data-mark=blocked]{border-style:dashed;border-color:var(--dshc-mark)}',
  '.dshc-mk[data-mark=dropped]{background:linear-gradient(var(--dshc-mark),var(--dshc-mark)) center/6px 1.5px no-repeat}',
  '.dshc-ct{display:flex;align-items:flex-start;min-width:0}',
  '.dshc-indent{flex:none}',
  // The elbow takes ELBOW_PX (2 + 8 + 6) before a nested title.
  '.dshc-elbow{flex:none;width:8px;height:8px;border-left:1px solid var(--dshc-mark);border-bottom:1px solid var(--dshc-mark);margin:4px 6px 0 2px}',
  // A nested row's meta lines and detail start where its title text does: --dshc-in is the
  // indent and the elbow before the title (TaskRow), so nothing under a title sticks out left of it.
  '.dshc-row>.dshc-cmeta,.dshc-row>.dshc-detail{margin-left:var(--dshc-in,0px)}',
  '.dshc-closed .dshc-ct{color:var(--dshc-s)}',
  '.dshc-dropped .dshc-tt{text-decoration:line-through}',
  '.dshc-cpr{font-size:12px;color:var(--dshc-s);text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:80px}',
  '.dshc-chev{display:flex;align-items:center;justify-content:center;height:20px;padding:0;border:0;background:none;color:var(--dshc-t);cursor:pointer}',
  '.dshc-chevic{display:inline-flex}.dshc-chevic[data-open]{transform:rotate(90deg)}',
  '.dshc-cmeta{grid-column:2/4;display:flex;flex-direction:column;gap:2px;font-size:12px;line-height:16px;color:var(--dshc-s);min-height:0}',
  '.dshc-block{display:flex;align-items:flex-start;gap:6px;color:var(--dshc-p)}.dshc-block svg{flex:none;margin-top:2px}.dshc-block b{font-weight:500}.dshc-block .dshc-st{color:var(--dshc-t)}',
  '.dshc-mprob{display:flex;align-items:flex-start;gap:6px;color:var(--dshc-err)}.dshc-mprob svg{flex:none;margin-top:2px}',
  // Tags as the host's Tag draws them: a pill with a tinted fill; the text colours keep the 4.5:1 mixes.
  '.dshc-tag{align-self:flex-start;display:inline-flex;align-items:center;border-radius:999px;corner-shape:round;padding:1px 8px;font-size:11px;font-weight:500;line-height:16px;white-space:nowrap}',
  '.dshc-tag-warn{color:var(--dshc-warn);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 12%,transparent)}',
  '.dshc-tag-quiet{color:var(--dshc-s);background:var(--dshc-l2)}',
  // A step's open ask: a tag that is a button to its update.
  '.dshc-asks{border:0;font-family:inherit;cursor:pointer}.dshc-asks:hover{text-decoration:underline}',
  '.dshc-decided{color:var(--dshc-p)}',
  '.dshc-detail{grid-column:2/-1;margin-top:6px;padding-top:8px;border-top:1px dashed var(--dshc-border);min-height:0}',
  '.dshc-detail dl{display:grid;grid-template-columns:80px minmax(0,1fr);column-gap:8px;row-gap:4px;margin:0 0 4px;font-size:12px;line-height:16px}',
  '.dshc-detail dt{color:var(--dshc-t)}.dshc-detail dd{margin:0;color:var(--dshc-s);overflow-wrap:anywhere}.dshc-detail dd.dshc-mono{color:var(--dshc-p)}',
  '.dshc-pp{color:var(--dshc-s);font-weight:400}',
  '.dshc-need{color:var(--dshc-warn);font-weight:500}',
  // The segmented bar: segments by shape, never moving, in whole pixels only.
  // The box is measured (useWholeWidth); the bar inside it is the box's width
  // rounded down, and each segment's width comes from segmentWidths. Only the
  // first segment's left end and the last one's right end are round (inline
  // border-radius from segmentRadius).
  '.dshc-barbox{display:block;width:100%;height:' + SEG_HEIGHT + 'px;margin:4px 0 2px}',
  '.dshc-bar{display:flex;gap:' + SEG_GAP + 'px;height:' + SEG_HEIGHT + 'px}',
  // The bar's round ends are half-height pill caps: round, not DSH's default squircle corner.
  '.dshc-seg{flex:none;min-width:' + SEG_MIN + 'px;height:' + SEG_HEIGHT + 'px;border-radius:0;corner-shape:round;cursor:pointer;--dshc-half:50%}',
  // Before the first measure only (layout effect, so never painted): share the width.
  '.dshc-bar:not([data-px]) .dshc-seg{flex:1 1 0}',
  '.dshc-seg[data-segment=done]{background:var(--dshc-ok-mark)}',
  '.dshc-seg[data-segment=now]{background:linear-gradient(to right,var(--dshc-info) var(--dshc-half),transparent var(--dshc-half));box-shadow:inset 0 0 0 1px var(--dshc-info)}',
  '.dshc-seg[data-segment=waiting]{background:var(--dshc-mark)}',
  '.dshc-seg[data-segment="needs you"]{background:var(--dshc-warn-mark);box-shadow:inset 0 0 0 1px var(--dshc-warn)}',
  '.dshc-seg[data-segment=ready]{box-shadow:inset 0 0 0 1px var(--dshc-ok-mark)}',
  '.dshc-seg[data-segment=blocked]{border:1px dashed var(--dshc-mark)}',
  // A 1 px line at a whole pixel (3 px down of 8), not center, which falls on 3.5 px.
  '.dshc-seg[data-segment=dropped]{background:linear-gradient(var(--dshc-mark),var(--dshc-mark)) 0 ' + (SEG_HEIGHT / 2 - 1) + 'px/100% 1px no-repeat}',
  // The continuous bar: the same height and round ends.
  // One run per state present (stackRuns), so a bar too narrow for its segments still shows the board's state.
  '.dshc-fill{display:flex;gap:' + SEG_GAP + 'px;height:' + SEG_HEIGHT + 'px;border-radius:' + SEG_RADIUS + 'px;corner-shape:round;overflow:hidden;background:var(--dshc-border)}.dshc-fill>span{display:block;flex:none;height:100%}',
  '.dshc-run[data-run=done]{background:var(--dshc-ok-mark)}',
  '.dshc-run[data-run=now]{background:var(--dshc-info)}',
  '.dshc-run[data-run="needs you"]{background:var(--dshc-warn-mark)}',
  '.dshc-run[data-run=waiting]{background:var(--dshc-mark)}',
  '.dshc-run[data-run=ready]{background:color-mix(in srgb,var(--dshc-ok-mark) 30%,var(--dshc-l0));box-shadow:inset 0 0 0 1px var(--dshc-ok-mark)}',
  '.dshc-run[data-run=blocked]{background:repeating-linear-gradient(135deg,var(--dshc-mark) 0 1px,var(--dshc-l1) 1px 3px)}',
  '.dshc-run[data-run=dropped]{background:linear-gradient(var(--dshc-mark),var(--dshc-mark)) 0 ' + (SEG_HEIGHT / 2 - 1) + 'px/100% 1px no-repeat,var(--dshc-l2)}',
  '.dshc-legend .dshc-run[data-run=dropped]{box-shadow:inset 0 0 0 1px var(--dshc-mark)}',
  // The Inbox: rough items for later, outside the tree. Its buttons fill the message box; they write nothing.
  // The Inbox is one card, as the step groups are: a tinted header with its title, count and
  // Refine all, the items as rows with dividers, and Add item… as the card's last row.
  '.dshc-inbox{padding:8px 12px 10px;border-bottom:0}',
  '.dshc-ibcard{border:.5px solid var(--dsw-alias-border-l3,var(--dshc-border));border-radius:var(--dsw-radius-md,8px);overflow:hidden}',
  '.dshc-inbox .dshc-sech{justify-content:space-between;margin:0;min-height:30px;padding:4px 6px 4px 10px;background:var(--dshc-l1);border-bottom:1px solid var(--dshc-border)}',
  '.dshc-inbox .dshc-sech:last-child{border-bottom:0}',
  '.dshc-inbox-n{color:var(--dshc-t);font-weight:400}',
  '.dshc-ib{list-style:none;margin:0;padding:0}',
  '.dshc-ibi{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:8px;align-items:start;padding:6px 6px 6px 10px;border-top:1px solid var(--dshc-border)}',
  '.dshc-ibi:first-child{border-top:0}',
  '.dshc-ibcard>.dshc-ibadd{margin:0;padding:6px 6px 6px 10px;border-top:1px solid var(--dshc-border)}',
  '.dshc-ibcard>.dshc-sech+.dshc-ibadd{border-top:0}',
  '.dshc-ibt{grid-column:1;grid-row:1;font-size:13px;line-height:20px;overflow-wrap:anywhere;min-width:0}',
  '.dshc-ibm{grid-column:1/2;display:flex;flex-wrap:wrap;gap:4px 8px;font-size:12px;line-height:16px;color:var(--dshc-s)}',
  '.dshc-ibi[data-state=dropped] .dshc-ibt{text-decoration:line-through;color:var(--dshc-s)}',
  '.dshc-ibi[data-state=refined] .dshc-ibt{color:var(--dshc-s)}',
  '.dshc-ibi>.dshc-btn,.dshc-ibi>.dshc-ibsp{grid-column:2;grid-row:1}',
  '.dshc-inbox>.dshc-ibnote{margin:6px 0 0 2px}',
  '.dshc-ibadd{display:flex;gap:6px;margin-top:6px}',
  '.dshc-ibadd input{flex:1 1 auto;min-width:0;height:24px;padding:0 8px;border-radius:var(--dsw-radius-sm,6px);border:.5px solid var(--dsw-alias-border-l3,var(--dshc-border));background:var(--dshc-l0);color:var(--dshc-p);font:inherit;font-size:12px}',
  '.dshc-ibadd input::placeholder{color:var(--dshc-t)}',
  '.dshc-ibnote{margin-top:6px;font-size:12px;line-height:16px;color:var(--dshc-s)}',
  '.dshc-ibnote[data-kind=busy]{color:var(--dshc-err)}',
  '.dshc-strip .dshc-inb{flex:none;padding:0;border:0;background:none;font:inherit;color:var(--dshc-s);cursor:pointer}.dshc-strip .dshc-inb:hover{color:var(--dshc-p);text-decoration:underline}',
  // The line on top of Tasks and Updates: the info accent, as nothing in the Inbox waits for the user.
  '.dshc-inl{display:flex;align-items:center;gap:8px;width:calc(100% - 24px);margin:0 12px 8px;padding:6px 8px 6px 10px;border:0;border-radius:var(--dsw-radius-md,8px);background:color-mix(in srgb,var(--dshc-info) 12%,transparent);color:color-mix(in srgb,var(--dshc-info) 70%,var(--dshc-p));font:inherit;font-weight:500;text-align:left;cursor:pointer}',
  '.dshc-inl span:nth-child(2){flex:1 1 auto;min-width:0}.dshc-inl svg{flex:none}',
  '.dshc-inl:hover{background:color-mix(in srgb,var(--dshc-info) 18%,transparent)}.dshc-inl:focus-visible{outline:2px solid var(--dshc-info);outline-offset:1px}',
  '.dshc-empty{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 40px;gap:6px}',
  '.dshc-empty p{margin:0}.dshc-empty-t{font-weight:500}.dshc-empty-s{font-size:12px;line-height:16px;color:var(--dshc-s);max-width:280px}',
  '.dshc-msg{padding:12px;color:var(--dshc-s);overflow-wrap:anywhere}',
  // The progress strip: one 28 px line, sized like the composer's other docks (the goal strip).
  '[data-dsh-cockpit-dock]{box-sizing:border-box;margin:0 auto;width:calc(100% - 2 * var(--dsh-composer-side-clearance,0px) - 4 * var(--dsh-composer-dock-inset,0px))}',
  '[data-dsh-cockpit-dock] *{box-sizing:border-box}',
  '.dshc-stripbox{container-type:inline-size;container-name:dshc-strip}',
  '.dshc-strip{width:100%;max-width:calc(var(--dsh-composer-card-max-width,100%) - 4 * var(--dsh-composer-dock-inset,0px));margin:0 auto;height:28px;padding:0 4px 0 10px;display:flex;align-items:center;gap:5px;overflow:hidden;font-size:12px;line-height:16px;white-space:nowrap;color:var(--dshc-s);font-variant-numeric:tabular-nums;border-radius:var(--dsw-radius-sm,8px);background:var(--dshc-l0);border:1px solid var(--dshc-border);cursor:pointer}',
  // The space, in order of priority: the needs-you action or the focus, the count,
  // the segments, the key. The key drops below 600 px of strip. Below 460 px the
  // segments become the 32 px continuous fill and the count drops "· 1 dropped";
  // a needs-you strip drops the bar there. Below 380 px no bar shows. The focus
  // takes the rest and ellipsizes only at its end. Count, Copy command and
  // Board › never shrink. The strip's tooltip has the full text. A bar squeezed
  // below its segments' 10 px each is the continuous fill (Bar).
  '.dshc-strip .dshc-barbox{flex:0 1000 auto;min-width:32px;margin:0}',
  '.dshc-strip .dshc-alt{flex:0 1000 72px;display:none}',
  '@container dshc-strip (max-width:460px){.dshc-strip .dshc-barbox[data-alt],.dshc-strip .dshc-more{display:none}.dshc-strip .dshc-alt{display:block}}',
  '.dshc-strip .dshc-key{color:var(--dshc-t);font-size:12px;font-weight:400;flex:0 0 auto;max-width:120px}',
  '@container dshc-strip (max-width:600px){.dshc-strip .dshc-key,.dshc-strip .dshc-key+.dshc-sep{display:none}}',
  '@container dshc-strip (max-width:380px){.dshc-strip .dshc-barbox{display:none}}',
  '.dshc-strip .dshc-sep{color:var(--dshc-t);flex:none}',
  '.dshc-strip .dshc-done,.dshc-strip .dshc-go,.dshc-strip .dshc-copy,.dshc-strip .dshc-ic{flex:none}',
  '.dshc-strip .dshc-done{color:var(--dshc-p)}',
  '.dshc-strip .dshc-focus{flex:1 1 auto;min-width:0}',
  '.dshc-strip .dshc-ic{color:var(--dshc-warn);display:inline-flex}',
  '.dshc-strip .dshc-btn{height:22px;padding:0 6px}',
  '.dshc-strip .dshc-go{height:22px;padding:0 4px;border:0;border-radius:4px;background:none;font:inherit;font-size:12px;font-weight:500;color:var(--dshc-s);cursor:pointer}',
  '.dshc-strip .dshc-go:hover,.dshc-strip .dshc-btn:hover{color:var(--dshc-p)}',
  // The chat cards: the host's tool row, with the result's tree text below it.
  '.dshc-card-sum{margin-left:8px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:var(--dsh-content-font-size-secondary,13px);color:var(--dsw-alias-label-secondary)}',
  // The cards use the tab's colour names (TOKENS), so error and stopped text meet
  // 4.5:1 in light too: state-warn-label alone is 2.8:1 on white.
  '.dshc-card-sum[data-state=error]{color:var(--dshc-err)}.dshc-card-sum[data-state=stopped]{color:var(--dshc-warn)}',
  '.dshc-card-out{margin:4px 0 4px 4px;max-height:260px;overflow:auto;white-space:pre;font-family:' + MONO + ';font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}',
].join('\n')

const updatesUi = makeUpdates(React, { primitives, whenText: (...a) => whenText(...a), chevIcon: (open) => chevIcon(open), warnIcon: () => warnIcon(12), CopyButton, url: 'api/dsh-cockpit/updates', pollMs: POLL_MS })
const { useUpdates, want, spinner, TopBar, UpdatesView, UpdatesStrip, ReplyCard, SignalLine } = updatesUi
const { HqPage, HqBadge, RefineCard } = makeHq(React, { primitives, chevIcon: (open) => chevIcon(open), warnIcon: () => warnIcon(14), trayIcon: () => trayIcon(), ui: updatesUi, rules: { boardConversations, isAsk, orderThreads, threadWaits } })

function useStyle() {
  React.useEffect(() => {
    if (typeof document === 'undefined') return
    let el = document.getElementById('dsh-cockpit-style')
    if (!el) {
      el = document.createElement('style')
      el.id = 'dsh-cockpit-style'
      document.head.appendChild(el)
    }
    // A reloaded bundle replaces the rules of the one before it.
    const css = CSS + '\n' + UPDATES_CSS + '\n' + HQ_CSS
    if (el.textContent !== css) el.textContent = css
  }, [])
}

// ---- Icons: the host's own (ui-primitives) when the shell has them, else a drawn fallback ----
const svg = (size, children, extra) => h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, ...extra }, children)
/** The host icon `name` at size, else fallback(). extra goes on a wrapper only when given (the host icons take size and className). */
function hostIcon(name, size, fallback, className) {
  const Icon = primitives()?.[name]
  return typeof Icon === 'function' ? h(Icon, { size, className }) : fallback()
}
const warnIcon = (size = 12) => hostIcon('IconWarningTriangleOutlineRegular', size, () => svg(size, [h('path', { key: 1, d: 'M8 2.5l6 10.5H2z' }), h('path', { key: 2, d: 'M8 6.5v3' }), h('path', { key: 3, d: 'M8 11.6v.1' })]))
// The check inside the drawn done mark (no host): white on the filled circle, as the host's step draws it.
const checkIcon = () => svg(10, h('path', { d: 'M3.5 8.5l3 3 6-7' }), { strokeWidth: 2.4, className: 'dshc-check' })
// The host has no inbox icon; a tray, drawn as the lock below.
const trayIcon = () => svg(16, [h('path', { key: 1, d: 'M2.5 9.5l2-6h7l2 6v3a1 1 0 01-1 1h-9a1 1 0 01-1-1z' }), h('path', { key: 2, d: 'M2.5 9.5h3.2a2.3 2.3 0 004.6 0h3.2' })], { strokeWidth: 1.2 })
// The host has no lock icon; this one is drawn on its 16 px grid and stroke.
const lockIcon = () => svg(12, [h('rect', { key: 1, x: 3.5, y: 7, width: 9, height: 6.5, rx: 1.5 }), h('path', { key: 2, d: 'M5.5 7V5a2.5 2.5 0 015 0v2' })])
const downIcon = () => hostIcon('IconChevronDownOutlineRegular', 14, () => svg(14, [h('path', { key: 1, d: 'M8 3.5v9' }), h('path', { key: 2, d: 'M4.5 9L8 12.5 11.5 9' })], { strokeWidth: 1.5 }))
const chevIcon = (open) => h('span', { className: 'dshc-chevic', 'data-open': open || undefined, 'aria-hidden': true },
  hostIcon('IconChevronRightOutlineRegular', 14, () => svg(14, h('path', { d: 'M6 4l4 4-4 4' }))))
const copyHostIcon = () => { const Icon = primitives()?.IconCopyOutlineRegular; return typeof Icon === 'function' ? h(Icon, { size: 12 }) : null }

/** An http(s) URL, or undefined: nothing else ever becomes an href. */
const safeUrl = (url) => (typeof url === 'string' && /^https?:\/\/\S+$/i.test(url) ? url : undefined)
const stop = (e) => e.stopPropagation()
/** A link that opens in a new tab, or the plain text without a safe URL. */
function Link({ url, title, className, children }) {
  const href = safeUrl(url)
  if (!href) return h('span', { className, title }, children)
  return h('a', { href, target: '_blank', rel: 'noopener noreferrer', title, className, onClick: stop }, children)
}

// ---- The view: polled every 2 s, one poller per session ----
// The tab and the strip share one poller per session, which runs while either
// is mounted. One request at a time: the next poll starts POLL_MS after the
// last answer, so an older answer never overwrites a newer one. The state is
// kept per session, so another session's board never shows while its first
// poll runs.
const pollers = new Map()

function poller(sessionId) {
  let p = pollers.get(sessionId)
  if (p) return p
  p = { state: { loading: true }, subs: new Set(), timer: undefined, controller: undefined, stopped: false }
  const load = async () => {
    // A hidden page does not poll; it loads again when shown.
    if (typeof document !== 'undefined' && document.hidden) { p.waiting = true; return }
    const controller = (p.controller = new AbortController())
    let next
    try {
      const res = await fetch(VIEW + '?sessionId=' + encodeURIComponent(sessionId), { signal: controller.signal, cache: 'no-store' })
      const body = res.headers.get('content-type')?.includes('json') ? await res.json() : { error: await res.text() }
      // A failed answer keeps the last view, so a blip neither hides the strip nor blanks the tab.
      next = res.ok ? { view: body } : { view: p.state.view, error: body.error || 'HTTP ' + res.status }
    } catch (error) {
      if (p.stopped || error.name === 'AbortError') return
      next = { view: p.state.view, error: String(error.message || error) }
    }
    if (p.stopped) return
    p.state = next
    for (const fn of p.subs) fn(next)
    p.timer = setTimeout(load, next.error || !next.view?.key ? IDLE_MS : POLL_MS)
  }
  const onShow = () => { if (p.waiting && !document.hidden) { p.waiting = false; clearTimeout(p.timer); load() } }
  p.start = () => { if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onShow); load() }
  p.stop = () => {
    p.stopped = true; clearTimeout(p.timer); if (p.controller) p.controller.abort()
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onShow)
    if (pollers.get(sessionId) === p) pollers.delete(sessionId)
  }
  pollers.set(sessionId, p)
  return p
}

function useView(sessionId) {
  const [state, setState] = React.useState(() => ({ sessionId, ...(pollers.get(sessionId)?.state ?? { loading: true }) }))
  React.useEffect(() => {
    const p = poller(sessionId)
    const fn = (next) => setState({ sessionId, ...next })
    p.subs.add(fn)
    if (p.subs.size === 1) p.start()
    else fn(p.state)
    return () => { p.subs.delete(fn); if (!p.subs.size) p.stop() }
  }, [sessionId])
  return state.sessionId === sessionId ? state : { loading: true }
}

/** The clock for relative times: it ticks once a minute, not on every refresh. */
function useMinute() {
  const [now, setNow] = React.useState(() => Date.now())
  React.useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(timer) }, [])
  return now
}

const pad2 = (n) => String(n).padStart(2, '0')
/** "15:22" in local time, with the date when it is not today. */
function clockText(iso, now = Date.now()) {
  const at = new Date(iso)
  if (!iso || Number.isNaN(at.getTime())) return iso ? String(iso) : ''
  const today = new Date(now)
  const clock = pad2(at.getHours()) + ':' + pad2(at.getMinutes())
  const sameDay = at.getFullYear() === today.getFullYear() && at.getMonth() === today.getMonth() && at.getDate() === today.getDate()
  return sameDay ? clock : at.getFullYear() + '-' + pad2(at.getMonth() + 1) + '-' + pad2(at.getDate()) + ' ' + clock
}
/**
 * "15:22 · 2 min ago". now is the minute clock, so a board changed since its
 * last tick (up to a minute "ahead") is "just now"; only a time more than a
 * minute ahead, such as another machine's clock, is "in the future".
 */
function whenText(iso, now = Date.now()) {
  const at = new Date(iso)
  if (!iso || Number.isNaN(at.getTime())) return iso ? String(iso) : ''
  const s = Math.round((now - at.getTime()) / 1000)
  const ago = s < -60 ? 'in the future' : s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + ' min ago'
    : s < 86400 ? Math.floor(s / 3600) + ' h ago' : Math.floor(s / 86400) + ' d ago'
  return clockText(iso, now) + ' · ' + ago
}

/** The header's right side: "rev 33 · 15:34 · 9 min ago". */
// A fallback hub's file may have no revision or updatedAt: each is shown only when present.
const headerMeta = (board, now) => [Number.isInteger(board.revision) ? 'rev ' + board.revision : '', typeof board.updatedAt === 'string' ? whenText(board.updatedAt, now) : ''].filter(Boolean).join(' · ')

/** "Drift: 1 differs · 16:40", "Drift: matches · 16:40", "Drift: not run yet". */
function driftLine(state, now) {
  const at = state.at ? ' · ' + clockText(state.at, now) : ''
  return 'Drift: ' + driftWords(state) + at
}

/** The drift line shows when a drift command is configured or the file holds a result. */
const showDrift = (view) => Boolean(view.driftConfigured || view.board?.drift)

// ---- Rows: expand state kept by board and item across refreshes and remounts ----
const expanded = new Map()

/** The Board body an event happened in, so a row is looked up in that board only. */
const boardOf = (e) => (e && e.currentTarget && typeof e.currentTarget.closest === 'function' ? e.currentTarget.closest('[data-dsh-cockpit-board]') : null)

/** Move focus to a row of this board (root), centred, without animation. */
function showRow(item, root) {
  const el = root && typeof root.querySelector === 'function' && root.querySelector('li[data-item="' + String(item).replace(/["\\]/g, '\\$&') + '"]')
  if (!el) return
  el.scrollIntoView({ block: 'center' })
  el.focus({ preventScroll: true })
}

/** The header: key, parent and time, the drift line, then the whole board's count and bar (the strip's), in one block. */
function Header({ board, view, rows, now }) {
  const drift = driftState(board.drift, rows)
  return h('header', { className: 'dshc-hd' },
    h('div', { className: 'dshc-hd1' },
      h('span', { className: 'dshc-hdl' },
        h('span', { className: 'dshc-mono dshc-key dshc-trunc', title: board.key }, board.key),
        board.parent ? h('span', { className: 'dshc-parent dshc-trunc', title: board.parent }, board.parent) : null),
      h('span', { className: 'dshc-meta' }, headerMeta(board, now))),
    showDrift(view) ? h('div', { className: 'dshc-drift', 'data-drift': drift.kind, title: drift.error }, driftLine(drift, now)) : null,
    (view.processDrift || board.processDrift) ? h('div', { className: 'dshc-drift dshc-warn', 'data-process-drift': '' }, '⚠️ ' + (view.processDrift || board.processDrift).message) : null,
    (view.process || board.process) ? h('div', { className: 'dshc-process' }, 'Process: rev ' + ((view.process || board.process).revision ?? 1) + ((view.process || board.process).updatedAt ? ' (updated ' + whenText((view.process || board.process).updatedAt, now) + ')' : '') + ' · ' + ((view.process || board.process).stagesCount ?? (view.process || board.process).stages?.length ?? '') + ' stages') : null)
}

/** What each segment kind is called in the overall bar's key. */
const KIND_WORDS = { done: 'done', now: 'in progress', 'needs you': 'needs you', waiting: 'waiting', ready: 'ready', blocked: 'blocked', dropped: 'dropped' }

/**
 * The whole board's progress, as the first card above the groups and drawn
 * like a parent's header (the same border, padding and bar box), so its bar
 * lines up with theirs at any width. Under the bar, a key with each state's
 * count, so the state reads even when the bar is a continuous one.
 */
function Overall({ overall }) {
  if (!overall || !overall.total) return null
  const runs = stackRuns(overall.segments, 0)
  const needs = runs.find((r) => r.kind === 'needs you')
  return h('section', { className: 'dshc-overall', 'aria-label': 'Whole board', 'data-overall': '' },
    h('div', { className: 'dshc-overall-title' }, h('strong', null, 'Whole board'),
      h('span', { className: 'dshc-pp' }, progressText({ done: overall.done, dropped: overall.dropped, total: overall.total }),
        needs ? [' · ', h('span', { key: 'n', className: 'dshc-need' }, needs.count + ' needs you')] : null)),
    h(Bar, { bar: overall }),
    runs.length > 1 ? h('div', { className: 'dshc-legend', 'data-legend': '' }, runs.map((r) => h('span', { key: r.kind, 'data-run': r.kind },
      h('span', { className: 'dshc-run', 'data-run': r.kind, 'aria-hidden': true }), r.count + ' ' + (KIND_WORDS[r.kind] || r.kind)))) : null)
}

// ---- Persisted view choice (this browser): list, graph or agents ----
const PREF = 'dsh-cockpit.view'
function readPref(name, fallback) {
  try { const v = JSON.parse(localStorage.getItem(PREF) || '{}')[name]; return v === undefined ? fallback : v } catch { return fallback }
}
function writePref(name, value) {
  try { const all = JSON.parse(localStorage.getItem(PREF) || '{}'); all[name] = value; localStorage.setItem(PREF, JSON.stringify(all)) } catch {}
}
/** A useState kept in localStorage under PREF, shared by every board. */
function usePref(name, fallback) {
  const [value, setValue] = React.useState(() => readPref(name, fallback))
  return [value, (next) => { writePref(name, next); setValue(next) }]
}

/** The title cell's text: the issue (short, linked, full in the tooltip), then what. */
function Title({ task, parent, url, className, plainTitle }) {
  const p = titleParts(task, parent)
  return h('span', { className: 'dshc-tt ' + className, title: plainTitle },
    p.issue ? h(Link, { url, title: p.issue }, p.ref) : null,
    p.issue && p.what ? ' ' : null,
    p.what)
}

/** One line per problem, naming its reference; ↓ moves focus to its row. None: nothing. */
function Problems({ list }) {
  if (!list.length) return null
  return h('section', { className: 'dshc-sec', 'data-problems': '', 'aria-label': 'Board data problems' },
    h('div', { className: 'dshc-sech dshc-err' }, 'Board data problems'),
    list.map((p, i) => h('button', { key: i, type: 'button', className: 'dshc-prob', 'data-item': p.item, onClick: (e) => showRow(p.item, boardOf(e)) },
      h('span', { className: 'dshc-ic' }, warnIcon(14)),
      h('span', { className: 'dshc-wrap' }, p.text),
      h('span', { className: 'dshc-go', 'aria-label': 'Go to row', role: 'img' }, downIcon()))))
}

/**
 * The status mark: one 12 px circle per status, in DSH's step style (the
 * StateDot `step` appearance: a 1.5 px ring, filled when settled), each
 * shaped like its bar segment so a row and the bar read the same: done the
 * host's filled step with its check, now a ring half filled (still: the
 * host's ongoing state is a spinner, and nothing on the board moves),
 * waiting filled grey (orange when it needs you), next a ring that is green
 * when ready and dashed when blocked, as its segment's border is, dropped a
 * ring with a dash through it. Without the host, done is drawn too.
 */
function Mark({ mark, needsYou, ready }) {
  const StateDot = primitives()?.StateDot
  if (mark === 'check' && typeof StateDot === 'function') return h(StateDot, { state: 'done', appearance: 'step', size: MARK_PX })
  const kind = mark === 'check' ? 'done' : mark === 'ring' ? (ready === undefined ? 'next' : ready ? 'ready' : 'blocked') : mark === 'dash' ? 'dropped' : mark === 'dot-now' ? 'now' : needsYou ? 'needs-you' : 'waiting'
  return h('span', { className: 'dshc-mk', 'data-mark': kind, 'aria-hidden': true }, mark === 'check' ? checkIcon() : null)
}
/** The mark's word: the status, with ready or blocked for a next step, as its segment says. */
const markWord = (status, ready) => (status === 'next' && ready !== undefined ? 'next · ' + (ready ? 'ready' : 'blocked') : status)
/** Every status mark's box: the host StateDot step's own default size. */
const MARK_PX = 12

const tag = (key, cls, words, title) => h('span', { key, className: 'dshc-tag ' + cls, title }, words)

const useLayout = (fn, deps) => (React.useLayoutEffect || React.useEffect)(fn, deps)

/** A ref and its element's width in whole pixels (rounded down), kept by a ResizeObserver; 0 until measured. */
function useWholeWidth() {
  const ref = React.useRef(null)
  const [width, setWidth] = React.useState(0)
  useLayout(() => {
    const el = ref.current
    if (!el || typeof el.getBoundingClientRect !== 'function') return
    const read = () => setWidth(wholePx(el.getBoundingClientRect().width))
    read()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(read)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, width]
}

/**
 * The segmented bar, one segment per counted task, by shape: its box is
 * measured, the bar is the box's whole-pixel width, and segmentWidths splits
 * it. Above 24 tasks (bar.continuous), or when the segments do not fit at
 * 10 px each, or with fill, it is one continuous fill. The parent row draws it
 * full width; the strip at its widest width, shrinking. hasAlt marks the
 * strip's main bar that the narrow strip swaps for its alt fill. A segment's
 * click goes to onSegment(item), else focuses its row.
 */
function Bar({ bar, onSegment = (item, e) => showRow(item, boardOf(e)), width, fill, hasAlt, className }) {
  const [ref, px] = useWholeWidth()
  const n = bar.segments.length
  const widths = px ? segmentWidths(px, n) : undefined
  const box = (child) => h('span', { ref, className: 'dshc-barbox' + (className ? ' ' + className : ''), style: width ? { width } : undefined, 'data-alt': hasAlt ? '' : undefined }, child)
  if (fill || bar.continuous || (px && !widths)) return box(h(Fill, { bar, px }))
  const aria = { role: 'img', 'aria-label': progressText({ done: bar.done, dropped: bar.dropped, total: bar.total }) + ' (work tasks)' }
  return box(h('span', { ...aria, className: 'dshc-bar', 'data-px': widths ? '' : undefined, style: widths ? { width: px } : undefined },
    bar.segments.map((g, i) => h('span', {
      key: g.item, className: 'dshc-seg', 'data-segment': g.kind, 'data-item': g.item, title: g.tooltip,
      style: widths ? { width: widths[i], borderRadius: segmentRadius(i, n), '--dshc-half': halfFill(widths[i]) + 'px' } : { borderRadius: segmentRadius(i, n) },
      onClick: (e) => { e.stopPropagation(); onSegment(g.item, e) },
    }))))
}

/** "2 of 2 done · 1 needs you": a parent's count, on its title line. */
function Count({ progress }) {
  return h('span', { className: 'dshc-hdcount dshc-pp' }, progressText({ ...progress, needsYou: 0 }),
    progress.needsYou ? [' · ', h('span', { key: 'n', className: 'dshc-need' }, progress.needsYou + ' needs you')] : null)
}

function Meta({ c, bar, parent, ask, openUpdate }) {
  const lines = []
  // A root parent's bar; its count is on its title line (TaskRow).
  if (bar) lines.push(h(Bar, { key: 'bar', bar }))
  if (c.stage) lines.push(tag('stage', 'dshc-tag-stage', 'stage: ' + c.stage))
  if (c.flow && Array.isArray(c.flow.stages)) {
    const skipped = c.flow.skipped && typeof c.flow.skipped === 'object' ? c.flow.skipped : {}
    const active = c.flow.stages.filter((s) => s && s.id && !Object.hasOwn(skipped, s.id))
    if (active.length) {
      lines.push(h('span', { key: 'track', className: 'dshc-track' },
        active.map((s, idx) => [
          idx > 0 ? h('span', { key: 'sep' + idx, className: 'dshc-sep' }, '·') : null,
          h('span', { key: s.id, className: 'dshc-track-item', 'data-status': s.status ?? 'next' },
            s.title || s.id,
            s.status === 'done' ? ' ✓' : s.status === 'now' ? ' ●' : s.status === 'waiting' ? ' …' : ''
          ),
        ]).flat().filter(Boolean)
      ))
    }
  }
  // The ask's tag below says who has it: not twice.
  if (c.line && !(ask && c.line === 'Waiting on ' + agentWait(ask))) lines.push(h('span', { key: 'line', className: 'dshc-wrap', 'data-line': '' }, c.line))
  // The step's open ask, in the Updates list: with the user, or with the agent after an answer.
  if (ask) lines.push(h('button', { key: 'ask', type: 'button', className: 'dshc-tag dshc-asks' + (ask.queued ? '' : withAgent(ask) ? ' dshc-tag-info' : ' dshc-tag-warn'), 'data-ask': ask.id, title: ask.title, onClick: (e) => { e.stopPropagation(); if (openUpdate) openUpdate(ask) } }, ask.queued ? ask.id + ' is queued' : withAgent(ask) ? [spinner(10), ask.id + ' is with the agent'] : 'asks you: ' + ask.id))
  c.wrote.forEach((w, i) => lines.push(h('span', { key: 'w' + i, className: 'dshc-wrap', 'data-wrote': '' }, w)))
  c.decisions.forEach((d, i) => lines.push(h('span', { key: 'd' + i, className: 'dshc-wrap dshc-decided', 'data-decision': '' }, d)))
  if (c.blockedBy.length) {
    lines.push(h('span', { key: 'b', className: 'dshc-block' }, lockIcon(),
      h('span', { className: 'dshc-wrap' }, h('b', null, 'Blocked by '), c.blockedBy.map((b, i) => h('span', { key: i }, i ? ', ' : '', h('b', { title: b.ref }, shortRef(b.ref, parent)), ' ', h('span', { className: 'dshc-st' }, '(' + b.status + ')'))))))
  }
  // No "ready" tag: a next row without "Blocked by" is ready; the bars and the key count it.
  c.problems.forEach((p, i) => lines.push(h('span', { key: 'f' + i, className: 'dshc-mprob' }, warnIcon(12), h('span', { className: 'dshc-wrap' }, p))))
  if (c.reported) lines.push(tag('drift', 'dshc-tag-quiet', c.reported.text, c.reported.note))
  return lines.length ? h('div', { className: 'dshc-cmeta' }, lines) : null
}

function Detail({ c, title }) {
  const dl = [...c.detail]
  if (c.flow && Array.isArray(c.flow.stages)) {
    const skipped = c.flow.skipped && typeof c.flow.skipped === 'object' ? c.flow.skipped : {}
    const flowText = c.flow.stages.map((s) => {
      const isSkip = Object.hasOwn(skipped, s.id)
      return s.id + ' (' + (s.title || '') + '): ' + (isSkip ? 'skipped: ' + skipped[s.id] : (s.status ?? 'next'))
    }).join('; ')
    dl.push({ key: 'Flow (rev ' + (c.flow.revision ?? 1) + ')', value: flowText, mono: false })
  }
  return h('div', { className: 'dshc-detail', 'data-detail': '' },
    dl.length ? h('dl', null, dl.map((d) => [h('dt', { key: d.key + 't' }, d.key), h('dd', { key: d.key + 'd', className: d.mono ? 'dshc-mono' : undefined }, d.value)])) : null,
    c.command ? h(CommandBox, { command: c.command, label: 'Copy command for ' + title }) : null)
}

/** For a next row that does not wait on the user: true when ready, false when blocked (its segment's kind); else undefined. */
const nextReady = (row) => (row.status === 'next' && !row.needsYou ? row.ready === true : undefined)

/** Each indent step, and the elbow with its margins (2 + 8 + 6), in px. */
const INDENT_PX = 16
const ELBOW_PX = 16
/** The px before a row's title text in its cell: its indent, then its elbow. */
const titleInset = (c) => (c.indent || 0) * INDENT_PX + (c.elbow ? ELBOW_PX : 0)

// ---- The step's right-click menu: DSH's context menu, target kind STEP_TARGET ----
// Every step (list rows, parent rows, graph nodes and boxes) opens DSH's shared menu through the
// slot's useContextMenu prop. Other plugins add actions with ctx.contextMenus.register({ target:
// 'dsh-cockpit.step', ... }) and get stepTarget's value, a fixed snapshot: a public contract.

/** The context-menu target kind other plugins register against. */
const STEP_TARGET = 'dsh-cockpit.step'

/**
 * The value a step's menu carries, captured when it opens (JSON only, no functions).
 * { sessionId, boardKey, item, what, title, status, parent?, issue?, issueUrl?, pr?, prUrl?, readyCommand?, view }
 */
function stepTarget({ sessionId, boardKey, row, task, view }) {
  const t = task || {}
  const v = { sessionId, boardKey, item: row.item, what: String(t.what ?? row.what ?? ''), title: row.title, status: row.status, view }
  if (typeof t.parent === 'string') v.parent = t.parent
  const str = (x) => (typeof x === 'string' && x.trim() ? x.trim() : undefined)
  if (str(t.issue)) v.issue = str(t.issue)
  if (safeUrl(row.issueUrl)) v.issueUrl = row.issueUrl
  if (str(t.pr)) v.pr = str(t.pr)
  if (safeUrl(row.prUrl)) v.prUrl = row.prUrl
  if (str(t.readyCommand)) v.readyCommand = str(t.readyCommand)
  return { kind: STEP_TARGET, value: Object.freeze(v) }
}

/**
 * Cockpit's own actions for one step: copy its title, its id and its ready command, and copy the
 * links to its PR and issue. Copy only: the menu writes nothing to the board.
 */
function stepCopyActions(step, copy) {
  const text = (id, label, value) => (value ? { id, label, run: () => copy(value, label) } : null)
  const links = [
    step.prUrl ? text('copy-pr-link', 'Copy PR link', step.prUrl) : null,
    step.issueUrl ? text('copy-issue-link', 'Copy issue link', step.issueUrl) : null,
  ].filter(Boolean)
  const copies = [
    text('copy-title', 'Copy title', step.title || step.what),
    text('copy-id', 'Copy step id', step.item),
    step.readyCommand ? text('copy-command', 'Copy ready command', step.readyCommand) : null,
  ].filter(Boolean)
  if (links.length) links[0] = { ...links[0], separatorBefore: true }
  return [...copies, ...links]
}

/** The props that open a step's menu; none without the host's useContextMenu. */
const menuProps = (menu, target, handlers) => (menu && typeof menu.getTriggerProps === 'function' ? menu.getTriggerProps(target, handlers) : handlers || {})

function TaskRow({ boardKey, parent, row, task, flags, bar, expandedView, onGraph, menu, sessionId, ask, openUpdate }) {
  const c = rowCells(row, flags)
  const id = boardKey + '\u0000' + row.item
  const [open, setOpen] = React.useState(expanded.get(id) === true)
  const toggle = () => { expanded.set(id, !open); setOpen(!open) }
  const isOpen = (c.expandable && open) || (expandedView && Boolean(c.flow))
  const cls = 'dshc-li' + (c.parent ? ' dshc-parentrow' : '') + (row.closed ? ' dshc-closed' : '') + (row.dropped ? ' dshc-dropped' : '')
  // The step id and the status word, which have no column: in the title's and the mark's tooltips.
  const tip = (c.wrap ? '' : row.title + ' · ') + 'step ' + row.item
  // Where the title's text starts in its cell: the meta lines and the detail start there too.
  const inset = titleInset(c)
  const style = { ...(c.expandable ? { cursor: 'pointer' } : {}), ...(inset ? { '--dshc-in': inset + 'px' } : {}) }
  // Right-click, Shift+F10 or the menu key on a row opens the step's menu (the target is read when it opens).
  const trigger = menuProps(menu, () => stepTarget({ sessionId, boardKey, row, task, view: 'list' }))
  return h('li', { 'data-item': row.item, 'data-status': row.status, tabIndex: -1, className: cls, onContextMenu: trigger.onContextMenu, onKeyDown: trigger.onKeyDown },
    h('div', {
      className: 'dshc-row', 'data-expandable': c.expandable ? '' : undefined,
      // A click opens the details; a double-click shows the step in the graph, selected. Its two
      // clicks have already toggled the details twice, so they end as they were.
      onClick: c.expandable ? (e) => { if (!e.target.closest || !e.target.closest('a,button,[data-segment],[data-detail]')) toggle() } : undefined,
      onDoubleClick: onGraph ? (e) => {
        if (e.target.closest && e.target.closest('a,button,[data-segment],[data-detail],[data-command-box]')) return
        if (typeof getSelection === 'function') getSelection()?.removeAllRanges()
        onGraph(row.item)
      } : undefined,
      title: onGraph ? 'Double-click to show in the graph' : undefined,
      style: Object.keys(style).length ? style : undefined,
    },
      c.parent ? null : h('span', { className: 'dshc-cst', role: 'img', 'aria-label': markWord(c.status, nextReady(row)), title: markWord(c.status, nextReady(row)) }, c.mark ? h(Mark, { mark: c.mark, needsYou: c.needsYou, ready: nextReady(row) }) : null),
      h('span', { className: 'dshc-ct' },
        c.indent ? h('span', { className: 'dshc-indent', style: { width: c.indent * INDENT_PX } }) : null,
        c.elbow ? h('span', { className: 'dshc-elbow', 'aria-hidden': true }) : null,
        h(Title, { task, parent, url: row.issueUrl, className: c.wrap ? 'dshc-wrap' : 'dshc-trunc', plainTitle: tip })),
      c.parent ? h(Count, { progress: c.progress }) : h('span', { className: 'dshc-cpr' }, c.pr ? h(Link, { url: c.prUrl, title: row.pr }, c.pr) : null),
      c.expandable
        ? h('button', { type: 'button', className: 'dshc-chev', 'aria-expanded': isOpen, 'aria-label': 'Details for ' + row.title, onClick: (e) => { e.stopPropagation(); toggle() } }, chevIcon(isOpen))
        // A task row keeps its chevron column; a parent row gives the room to its count.
        : c.parent ? null : h('span', null),
      h(Meta, { c, bar, parent, ask, openUpdate }),
      isOpen ? h(Detail, { c, title: row.title }) : null))
}

function Empty() {
  return h('div', { className: 'dshc-empty', 'data-empty': '' }, h('p', { className: 'dshc-empty-t' }, EMPTY_STATE.title), h('p', { className: 'dshc-empty-s' }, EMPTY_STATE.line))
}

// ---- The Inbox: rough items for later (#51) ----
// Its buttons write nothing: they put a request in this session's message
// box, and the agent acts on it when the user sends it (the agent stays the
// board's only writer). A draft already there is never replaced.

/**
 * fill(text) for this session's message box, from the tab's standard props:
 * 'filled', 'draft' when the box holds a draft, or 'unavailable'.
 */
function useFill(useInput, inputActions, sendOnClick = false) {
  // A selector hook (SnapshotSelectorHook): it takes the selector; this one reads three fields.
  const draft = typeof useInput === 'function' ? useInput(inputDraft, sameDraft) : undefined
  const input = draft
  if (!inputActions || typeof inputActions.setDraft !== 'function') return undefined
  const canSend = sendOnClick && typeof inputActions.submit === 'function'
  // fill(text): put it in the box. fill(text, { send: true }): and queue it for the agent
  // (config inbox.sendOnClick), so a fixed request is one click.
  return (text, options) => {
    // Messages already queued do not block a click: only a message mid-submission does.
    const queued = input && input.queued > 0
    if (input && input.phase !== undefined && input.phase !== 'plain' && !queued) return 'unavailable'
    if (input && typeof input.draft === 'string' && input.draft.trim()) return 'draft'
    inputActions.setDraft(text)
    if (options && options.send && canSend) {
      inputActions.submit('queue', 'click')
      return 'sent'
    }
    return 'filled'
  }
}

const inputDraft = (s) => ({ draft: s ? s.draft : undefined, phase: s ? s.phase : undefined, queued: s && Array.isArray(s.queue) ? s.queue.length : 0 })
const sameDraft = (a, b) => a.draft === b.draft && a.phase === b.phase && a.queued === b.queued

const FILL_NOTE = {
  filled: 'In the message box: send it to ask the agent.',
  sent: 'Queued for the agent.',
  draft: 'The message box has a draft: send or clear it first.',
  unavailable: 'The message box is busy: try again in a moment.',
}

/** The line under the Inbox that says what a button did, until the next one. */
function FillNote({ result }) {
  if (!result) return null
  return h('p', { className: 'dshc-ibnote', role: 'status', 'data-kind': result === 'filled' || result === 'sent' ? 'ok' : 'busy' }, FILL_NOTE[result])
}

/** "Add item…": a one-line field; Enter or Add fills "Add to the inbox: <text>". */
function InboxAdd({ fill, onResult }) {
  const [text, setText] = React.useState('')
  const submit = (e) => {
    if (e && e.preventDefault) e.preventDefault()
    const t = text.trim()
    if (!t) return
    const r = fill(inboxPrompts.add(t))
    onResult(r)
    if (r === 'filled') setText('')
  }
  return h('form', { className: 'dshc-ibadd', onSubmit: submit, 'data-inbox-add': '' },
    h('input', { type: 'text', value: text, placeholder: 'Add item…', 'aria-label': 'Add an item to the Inbox', onChange: (e) => setText(e.target.value) }),
    h('button', { type: 'submit', className: 'dshc-btn', disabled: !text.trim() }, 'Add'))
}

/** "refined → 12, 13 · with grill-me", "dropped", and the note. */
function inboxMeta(item) {
  const parts = []
  if (item.state === 'refined') {
    const into = Array.isArray(item.refinedInto) && item.refinedInto.length ? ' → ' + item.refinedInto.join(', ') : ''
    parts.push('refined' + into + (item.refinedWith ? ' · with ' + item.refinedWith : ''))
  } else if (item.state === 'dropped') parts.push('dropped')
  if (typeof item.note === 'string' && item.note.trim()) parts.push(item.note.trim())
  return parts
}

/** The Inbox tab's card. board is undefined before the session has one: the first item opens it. */
function Inbox({ board, fill }) {
  const items = shownInbox(inboxOf(board))
  const [result, setResult] = React.useState(undefined)
  const open = openInbox(items)
  const act = (text) => setResult(fill(text, { send: true }))
  return h('section', { className: 'dshc-sec dshc-inbox', 'data-inbox': '', 'aria-label': 'Inbox' },
    h('div', { className: 'dshc-ibcard' },
    h('div', { className: 'dshc-sech' },
      h('span', null, 'Inbox ', h('span', { className: 'dshc-inbox-n' }, open.length ? open.length + ' open' : '')),
      fill && open.length > 1 ? h('button', { type: 'button', className: 'dshc-btn', onClick: () => act(inboxPrompts.refine([])), title: 'Ask the agent to refine every open item' }, 'Refine all') : null),
    items.length
      ? h('ul', { className: 'dshc-ib', role: 'list' }, items.map((item) => {
        const meta = inboxMeta(item)
        const button = !fill ? null
          : item.state === 'open'
            ? h('button', { type: 'button', className: 'dshc-btn', onClick: () => act(inboxPrompts.refine([item.id])), title: 'Ask the agent to refine ' + item.id + ' into board tasks' }, 'Refine')
            : h('button', { type: 'button', className: 'dshc-btn', onClick: () => act(inboxPrompts.clear([item.id])), title: 'Ask the agent to clear ' + item.id + ' from the list (it stays in the file)' }, 'Clear')
        return h('li', { key: item.id, className: 'dshc-ibi', 'data-inbox-item': item.id, 'data-state': item.state },
          h('span', { className: 'dshc-ibt', title: item.id }, String(item.text ?? '')),
          button || h('span', { className: 'dshc-ibsp' }),
          meta.length ? h('span', { className: 'dshc-ibm' }, meta.map((m, i) => h('span', { key: i }, m))) : null)
      }))
      : null,
    fill ? h(InboxAdd, { fill, onResult: setResult }) : null),
    items.length ? null : h('p', { className: 'dshc-ibnote' }, 'Ideas for later go here. Refine one to turn it into steps.'),
    h(FillNote, { result }))
}

// ---- The graph view: the board's tasks as nodes, parents and dependencies as edges ----

/** The words under a graph node: a parent's count, else its status (and who it waits on). */
function nodeLine(row, kind) {
  if (row.progress) return progressText({ ...row.progress, needsYou: 0 })
  if (kind === 'waiting' && row.waitingOn) return 'waiting on ' + row.waitingOn
  return KIND_WORDS[kind] || kind
}

const edgeKey = (kind) => h('svg', { width: 22, height: 8, 'aria-hidden': true },
  h('path', { d: 'M1 4 H21', fill: 'none', stroke: kind === 'depends' ? 'var(--dshc-s)' : 'var(--dshc-mark)', strokeWidth: 1, strokeDasharray: kind === 'depends' ? '4 3' : undefined }))

/**
 * The graph: every task as a node, a parent above its children (solid) and a
 * dependency above what waits for it (dashed), laid out to the tab's width in
 * whole pixels (graphLayout), wrapping a wide layer, so it never scrolls
 * sideways. A node's click opens the list at its row.
 */
function GraphView({ board, rows, byItem, onOpen, initialPin, menu, sessionId }) {
  const [ref, px] = useWholeWidth()
  const order = sectionOrder(rows)
  const rowOf = new Map(order.map((r) => [r.item, r]))
  const layout = graphLayout(order.map((r) => {
    const t = byItem.get(r.item) || {}
    return { item: r.item, parent: typeof t.parent === 'string' ? t.parent : undefined, dependsOn: Array.isArray(t.dependsOn) ? t.dependsOn : [] }
  }), { width: px || 296 })
  const hasDeps = layout.edges.length > 0
  // The hovered (or keyboard-focused) node: it, its dependencies and its dependants stay lit, the rest dim.
  // A click pins that highlight (pin); it stays when the pointer leaves, until the same node is
  // clicked again, the background is clicked or Escape. While a node is pinned, hover changes nothing.
  const [hover, setHover] = React.useState(null)
  // A double-click on a list row opens the graph with that step already pinned (initialPin).
  const [pin, setPin] = React.useState(initialPin === undefined ? null : initialPin)
  // Bring the pinned step into view once its node is drawn (the box is measured first).
  const shown = React.useRef(false)
  React.useEffect(() => {
    if (shown.current || initialPin === undefined || initialPin === null || !px || !ref.current || typeof ref.current.querySelector !== 'function') return
    const el = ref.current.querySelector('[data-item="' + String(initialPin).replace(/["\\]/g, '\\$&') + '"]')
    if (!el) return
    shown.current = true
    el.scrollIntoView({ block: 'center' })
  }, [px, initialPin])
  const focus = rowOf.has(pin) ? pin : rowOf.has(hover) ? hover : undefined
  const lit = graphFocus(layout.edges, focus)
  const enter = (item) => () => setHover(item)
  const leave = (item) => () => setHover((h) => (h === item ? null : h))
  const toggle = (item) => setPin((p) => (p === item ? null : item))
  React.useEffect(() => {
    if (pin === null || typeof document === 'undefined') return
    const onKey = (e) => { if (e.key === 'Escape') setPin(null) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [pin])
  // A click anywhere in the graph that is not on a step or a box clears the pin.
  const clear = (e) => { if (!(e.target && e.target.closest && e.target.closest('.dshc-gn,.dshc-gc'))) setPin(null) }
  return h('div', { className: 'dshc-graph', 'data-graph': '', onClick: clear },
    h('div', { className: 'dshc-glegend' },
      hasDeps ? h('span', null, edgeKey('depends'), 'comes first → depends on it') : null,
      h('span', { 'data-graph-hint': '' }, pin !== null && rowOf.has(pin) ? 'Pinned · click it again or Esc to clear · double-click to open in the list' : 'Click a step to keep its links lit · double-click to open it in the list')),
    h('div', { ref, className: 'dshc-gbox', 'data-focus': lit ? '' : undefined, 'data-pinned': focus !== undefined && focus === pin ? '' : undefined, style: { height: layout.height } },
      h('svg', { className: 'dshc-gsvg', width: layout.width, height: layout.height, 'aria-hidden': true },
        layout.edges.map((e) => h('path', { key: edgeId(e), d: e.d, 'data-edge': e.kind, 'data-lit': lit && lit.edges.has(edgeId(e)) ? '' : undefined }))),
      // Boxes first (outer before inner), so each step is drawn over the box that holds it.
      [...layout.nodes].sort((a, b) => (a.container === b.container ? 0 : a.container ? -1 : 1)).map((n) => {
        const row = rowOf.get(n.item)
        const kind = segmentKind(row)
        const line = nodeLine(row, kind)
        const title = [titleParts(byItem.get(n.item) || {}, board.parent)].map((p) => [p.ref, p.what].filter(Boolean).join(' '))[0] || row.title
        const mark = h('span', { className: 'dshc-cst', role: 'img', 'aria-label': markWord(row.status, nextReady(row)) }, h(Mark, { mark: STATUS_MARK[row.status], needsYou: row.needsYou, ready: nextReady(row) }))
        const litAs = lit && lit.items.has(n.item) ? (n.item === focus ? 'self' : lit.dependencies.includes(n.item) ? 'dependency' : 'dependant') : undefined
        const pinned = n.item === pin
        const target = () => stepTarget({ sessionId, boardKey: board.key, row, task: byItem.get(n.item), view: 'graph' })
        // A box keeps Enter and Space for its pin; the menu's own keys (Shift+F10, the menu key) come after.
        const trigger = menuProps(menu, target, n.container ? { onKeyDown: (e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(n.item) } } } : undefined)
        const events = {
          onContextMenu: trigger.onContextMenu,
          onPointerEnter: enter(n.item), onPointerLeave: leave(n.item), onFocus: enter(n.item), onBlur: leave(n.item),
          onClick: (e) => { e.stopPropagation(); toggle(n.item) },
          onDoubleClick: (e) => { e.stopPropagation(); setPin(null); if (onOpen) onOpen(n.item, e) },
          'aria-pressed': pinned, 'data-pin': pinned ? '' : undefined,
        }
        if (n.container) {
          // A parent: a box holding its steps, its header the parent's mark, title and count.
          return h('div', {
            key: n.item, className: 'dshc-gc', role: 'button', tabIndex: 0, 'data-item': n.item, 'data-kind': kind, 'data-lit': litAs,
            style: { left: n.x, top: n.y, width: n.w, height: n.h }, title: row.title + ' · step ' + row.item + ' · ' + line, 'aria-label': row.title + ', ' + line,
            ...events, onKeyDown: trigger.onKeyDown,
          }, h('span', { className: 'dshc-gch' }, mark, h('span', { className: 'dshc-trunc dshc-gt' }, title), h('span', { className: 'dshc-gs' }, line)))
        }
        return h('button', {
          key: n.item, type: 'button', className: 'dshc-gn', 'data-item': n.item, 'data-kind': kind,
          'data-lit': litAs,
          style: { left: n.x, top: n.y, width: n.w, height: n.h },
          title: row.title + ' · step ' + row.item + ' · ' + line, ...events, onKeyDown: trigger.onKeyDown,
        }, mark, h('span', { className: 'dshc-trunc dshc-gt' }, title), h('span', { className: 'dshc-trunc dshc-gs' }, line))
      })))
}

// ---- The Agents view: this session's subagents and theirs, as DSH's header dropdown lists them ----
// It reads what that dropdown (ui-subagent's CatalogDropdown) reads: the subagentCatalog projection of
// each Session from the standard useSessions prop, live running state from useSessionStatus, and
// summaries for titles, tokens and time. Opening a child and opening it aside use the same addresses.

const AGENT_CHAT = 'dsh-resource://subagentchat/session/'

/** One Session's catalog, as ui-subagent derives it: state, error and entries with their activity. */
function agentCatalogOf(snapshot, summaries, statuses) {
  const projected = snapshot && snapshot.values ? snapshot.values.subagentCatalog : undefined
  const state = !snapshot ? 'loading' : snapshot.state === 'idle'
    ? (projected === undefined ? 'loading' : 'ready')
    : snapshot.state === 'migration-required' && projected !== undefined ? 'ready' : snapshot.state
  return {
    state,
    error: snapshot ? snapshot.error : undefined,
    entries: (Array.isArray(projected) ? projected : []).map((entry) => {
      const live = statuses && typeof statuses.get === 'function' ? statuses.get(entry.id) : undefined
      const running = (live && live.running !== undefined ? live.running : summaries[entry.id] && summaries[entry.id].running) === true
      return { ...entry, activity: running ? 'running' : 'inactive' }
    }),
  }
}
/** Every loaded catalog, by its parent Session's id. */
function agentCatalogs(projections, summaries, statuses) {
  const out = {}
  for (const [id, snapshot] of Object.entries(projections || {})) out[id] = agentCatalogOf(snapshot, summaries || {}, statuses)
  return out
}
/** Every agent under a Session in the loaded catalogs, at any depth, and how many of them run. */
function agentTreeCounts(sessionId, catalogs) {
  let total = 0
  let running = 0
  const seen = new Set([sessionId])
  const walk = (id) => {
    for (const e of (catalogs[id] && catalogs[id].entries) || []) {
      if (seen.has(e.id)) continue
      seen.add(e.id)
      total++
      if (e.activity === 'running') running++
      walk(e.id)
    }
  }
  walk(sessionId)
  return { total, running }
}
/**
 * The branches still to load: each agent in the loaded tree whose own catalog is neither loaded nor
 * asked for yet, skipping external tasks and collapsed branches, so the whole tree shows as it is found.
 */
function agentBranchesToLoad(sessionId, catalogs, requested, collapsed) {
  const out = []
  const seen = new Set([sessionId])
  const walk = (id) => {
    for (const e of (catalogs[id] && catalogs[id].entries) || []) {
      if (seen.has(e.id) || e.mode === 'external') continue
      seen.add(e.id)
      if (collapsed.has(e.id)) continue
      if (catalogs[e.id] === undefined) { if (!requested.has(e.id)) out.push(e.id) } else walk(e.id)
    }
  }
  walk(sessionId)
  return out
}
/** Whether any agent under this one, at any depth in the loaded catalogs, is running now. */
function agentRunsBelow(id, catalogs, seen = new Set()) {
  if (seen.has(id)) return false
  seen.add(id)
  for (const e of (catalogs[id] && catalogs[id].entries) || []) if (e.activity === 'running' || agentRunsBelow(e.id, catalogs, seen)) return true
  return false
}
/**
 * The entries Running keeps: the ones running now, and the ones with a running agent somewhere under
 * them, so the path down to a nested running agent stays visible. All keeps every entry.
 */
function agentShown(entries, filter, catalogs) {
  return filter === 'running' ? entries.filter((e) => e.activity === 'running' || agentRunsBelow(e.id, catalogs)) : entries
}

/** ui-subagent's right-sidebar address for one child. */
// The query as URLSearchParams writes it (spaces as +), built by hand so it needs no browser global.
const agentQuery = (v) => encodeURIComponent(String(v)).replace(/%20/g, '+')
const agentChatAddress = (a) => AGENT_CHAT + encodeURIComponent(a.childSessionId) + '?parent=' + agentQuery(a.parentSessionId) + '&mode=' + agentQuery(a.mode)
const agentTokens = (u) => (u ? u.uncachedInputTokens + u.outputTokens + u.cacheReadTokens + u.cacheWriteTokens : undefined)
function agentTokenText(n) {
  const scaled = (x) => (x >= 100 ? String(Math.round(x)) : String(Math.round(x * 10) / 10))
  return (n < 1e3 ? String(n) : n < 1e6 ? scaled(n / 1e3) + 'K' : scaled(n / 1e6) + 'M') + ' tok'
}
/** Active time from the subagentTiming projection, in ms; a running turn counts up to now. */
function agentDuration(summary, activity, now) {
  const timing = summary && summary.projectionValues ? summary.projectionValues.subagentTiming : undefined
  if (!timing) return undefined
  if (!timing.active) return timing.settledMs
  const end = activity === 'running' ? now : timing.active.through
  return timing.settledMs + Math.max(0, end - timing.active.since)
}
function agentDurationText(ms) {
  const sec = Math.floor(Math.max(0, ms) / 1e3)
  const m = Math.floor(sec / 60)
  const hr = Math.floor(m / 60)
  const d = Math.floor(hr / 24)
  const p2 = (n) => String(n).padStart(2, '0')
  if (d > 0) return d + 'd ' + (hr % 24) + 'h'
  if (hr > 0) return hr + 'h ' + p2(m % 60) + 'm ' + p2(sec % 60) + 's'
  if (m > 0) return m + 'm ' + p2(sec % 60) + 's'
  return sec + 's'
}
/** The row's status, as the dropdown draws it: running, completed (its last turn ended normally) or idle. */
const agentState = (entry, summary) => entry.mode === 'external' ? undefined
  : entry.activity === 'running' ? 'ongoing'
  : summary && summary.projectionValues && summary.projectionValues.subagentTiming && summary.projectionValues.subagentTiming.lastTurnCompleted === true ? 'done' : 'idle'
const AGENT_WORDS = { ongoing: 'running', done: 'completed', idle: 'not running' }

/**
 * The model a subagent runs on, from its own modelSelection projection (as DSH's agent-team rows
 * read it): the latest request's selection, else the next one. { model, effort, provider } or undefined.
 */
function agentModel(snapshot) {
  const sel = snapshot && snapshot.values ? snapshot.values.modelSelection : undefined
  const pick = sel ? sel.lastUsed || sel.next : undefined
  if (!pick || typeof pick.model !== 'string' || !pick.model) return undefined
  return { model: pick.model, effort: typeof pick.reasoningEffort === 'string' && pick.reasoningEffort ? pick.reasoningEffort : undefined, provider: typeof pick.provider === 'string' ? pick.provider : undefined }
}
/** "claude-sonnet-5-5 · high": the model and its effort, as the board's rows write a step's model. */
const agentModelText = (m) => (m ? [m.model, m.effort].filter(Boolean).join(' · ') : undefined)
const AGENT_MODES = { external: 'External task', 'one-shot': 'one-shot', continuable: 'continuable', unknown: 'unknown mode' }

/** The host's StateDot when the shell has it, else a drawn dot of the same states. */
function AgentDot({ state }) {
  const StateDot = primitives() && primitives().StateDot
  if (typeof StateDot === 'function') return h(StateDot, { state })
  return h('span', { className: 'dshc-agmk', 'data-state': state, 'aria-hidden': true })
}

/** One agent: disclosure, status, label over its summary, tokens over time, open aside; and its own agents under it. */
function AgentRow({ entry, parentSessionId, catalogs, summaries, collapsed, toggle, filter, now, agents, projections }) {
  const external = entry.mode === 'external'
  const child = catalogs[entry.id]
  const summary = summaries[entry.id]
  const leaf = external || (child && child.state === 'ready' && child.entries.length === 0)
  const migrate = (summary && summary.formatStatus === 'migration-required') || (child && child.state === 'migration-required')
  const canExpand = !leaf && !migrate
  const open = canExpand && !collapsed.has(entry.id)
  const label = entry.label || entry.id
  const state = agentState(entry, summary)
  const line = [summary && summary.title, migrate ? 'Migration required' : AGENT_MODES[entry.mode] || AGENT_MODES.continuable, state ? AGENT_WORDS[state] : undefined].filter(Boolean).join(' · ')
  // Its model and effort, on their own line (none for an external task, or before its first request).
  const model = external ? undefined : agentModel(projections && projections[entry.id])
  const modelText = agentModelText(model)
  const tokens = agentTokens(summary && summary.projectionValues && summary.projectionValues.tokenUsage)
  const ms = agentDuration(summary, entry.activity, now)
  const address = { parentSessionId, childSessionId: entry.id, mode: entry.mode }
  const go = () => { if (!external && agents && agents.open) agents.open(address) }
  // Under Running, a row that is not running itself is there only to lead to a running agent below it.
  const context = filter === 'running' && entry.activity !== 'running'
  return h('li', { 'data-agent': entry.id, 'data-state': state, 'data-agent-context': context ? '' : undefined },
    h('div', {
      role: 'treeitem', tabIndex: external ? -1 : 0, 'aria-disabled': external || undefined, 'aria-expanded': canExpand ? open : undefined,
      'aria-label': [label, line, modelText, tokens === undefined ? '' : agentTokenText(tokens), ms === undefined ? '' : agentDurationText(ms)].filter(Boolean).join(' '),
      className: 'dshc-agrow', title: external ? label : 'Open ' + label,
      onClick: go,
      onKeyDown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go() }
        else if ((e.key === 'ArrowRight' && canExpand && !open) || (e.key === 'ArrowLeft' && open)) { e.preventDefault(); toggle(entry.id) }
      },
    },
    canExpand
      ? h('button', { type: 'button', tabIndex: -1, className: 'dshc-agdisc', 'aria-label': (open ? 'Collapse ' : 'Expand ') + label, onClick: (e) => { e.stopPropagation(); toggle(entry.id) } }, chevIcon(open))
      : h('span', { className: 'dshc-agdisc-space' }),
    h('span', { className: 'dshc-agdot', role: state ? 'img' : undefined, 'aria-label': state ? AGENT_WORDS[state] : undefined, title: state ? AGENT_WORDS[state] : undefined }, state ? h(AgentDot, { state }) : null),
    h('span', { className: 'dshc-agtext' }, h('span', { className: 'dshc-aglabel' }, label), h('span', { className: 'dshc-agline' }, line),
      modelText ? h('span', { className: 'dshc-agline dshc-agmodel', 'data-agent-model': '', title: model.provider ? model.provider + ' · ' + modelText : modelText }, modelText) : null),
    tokens === undefined && ms === undefined ? null
      : h('span', { className: 'dshc-agmetrics' }, h('span', null, tokens === undefined ? '' : agentTokenText(tokens)), h('span', null, ms === undefined ? '' : agentDurationText(ms))),
    external || !agents || !agents.aside ? h('span', { className: 'dshc-agaside-space' })
      : h('button', { type: 'button', className: 'dshc-agaside', title: 'Open in sidebar', 'aria-label': 'Open ' + label + ' in sidebar', onClick: (e) => { e.stopPropagation(); agents.aside(address) } }, chevIcon(false))),
    open
      ? child === undefined || (child.state === 'loading' && child.entries.length === 0)
        ? h('ul', { className: 'dshc-agkids', role: 'group' }, h('li', { className: 'dshc-agnote' }, 'Loading…'))
        : h(AgentLevel, { parentSessionId: entry.id, catalog: child, catalogs, summaries, collapsed, toggle, filter, now, agents, projections, nested: true })
      : null)
}

/** One level of the tree, filtered as the dropdown filters it: Running keeps the ones running now. */
function AgentLevel({ parentSessionId, catalog, catalogs, summaries, collapsed, toggle, filter, now, agents, projections, nested }) {
  const entries = agentShown(catalog.entries, filter, catalogs)
  const notes = []
  if (catalog.state === 'error') notes.push(h('li', { key: '~e', className: 'dshc-agnote', 'data-kind': 'error' }, (catalog.error && catalog.error.message) || 'Unable to load subagents', ' ',
    agents && agents.refresh ? h('button', { type: 'button', className: 'dshc-btn', onClick: () => agents.refresh(parentSessionId) }, 'Retry') : null))
  return h('ul', { className: nested ? 'dshc-agkids' : 'dshc-agtree', role: nested ? 'group' : undefined },
    notes, entries.map((entry) => h(AgentRow, { key: entry.id, entry, parentSessionId, catalogs, summaries, collapsed, toggle, filter, now, agents, projections })))
}

/**
 * The Agents view: every subagent of this session and the ones they started, at any depth, with the
 * header dropdown's rows and statuses, live. Every branch opens and loads as it is found; a collapsed
 * one stays collapsed. Running / All filters as the dropdown does. Pure of the host: it takes the
 * slot's standard useSessions and useSessionStatus, and agents ({ open, aside, refresh }) from apply.
 */
function AgentsView({ sessionId, useSessions, useSessionStatus, agents }) {
  if (typeof useSessions !== 'function') return h('p', { className: 'dshc-msg' }, 'Agents show here in the DSH web app.')
  const isChild = useSessions((st) => Boolean(st.byId && st.byId[sessionId] && st.byId[sessionId].origin === 'subagent'))
  const projections = useSessions((st) => st.projectionsBySession)
  const summaries = useSessions((st) => st.byId) || {}
  const statuses = typeof useSessionStatus === 'function' ? useSessionStatus((v) => v) : undefined
  const catalogs = React.useMemo(() => agentCatalogs(projections, summaries, statuses), [projections, summaries, statuses])
  const catalog = catalogs[sessionId]
  const [filter, setFilter] = usePref('agentsFilter', 'all')
  const [collapsed, setCollapsed] = React.useState(() => new Set())
  const requested = React.useRef(new Set())
  const counts = agentTreeCounts(sessionId, catalogs)
  // A second's clock while anything runs, so running rows count up as the dropdown's do.
  const [now, setNow] = React.useState(() => Date.now())
  React.useEffect(() => {
    if (!counts.running) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [counts.running > 0])
  // The root catalog loads only when something asks for it: this view does, once.
  React.useEffect(() => {
    if (catalog === undefined && !requested.current.has(sessionId) && agents && agents.refresh) { requested.current.add(sessionId); agents.refresh(sessionId) }
  }, [sessionId, catalog === undefined])
  // Then every open branch as it appears, one request each.
  React.useEffect(() => {
    if (!agents || !agents.refresh) return
    for (const id of agentBranchesToLoad(sessionId, catalogs, requested.current, collapsed)) { requested.current.add(id); agents.refresh(id) }
  }, [sessionId, catalogs, collapsed])
  const toggle = (id) => setCollapsed((cur) => { const next = new Set(cur); if (next.has(id)) next.delete(id); else next.add(id); return next })
  // Every agent that has, or may have, agents of its own.
  const branches = []
  const seen = new Set([sessionId])
  const walk = (pid) => { for (const e of (catalogs[pid] && catalogs[pid].entries) || []) { if (seen.has(e.id) || e.mode === 'external') continue; seen.add(e.id); if (!(catalogs[e.id] && catalogs[e.id].state === 'ready' && catalogs[e.id].entries.length === 0)) branches.push(e.id); walk(e.id) } }
  walk(sessionId)
  const anyOpen = branches.some((id) => !collapsed.has(id))
  const empty = catalog !== undefined && catalog.state === 'ready' && catalog.entries.length === 0
  const shown = catalog ? agentShown(catalog.entries, filter, catalogs) : []
  const pick = (value, label) => h('button', { key: value, type: 'button', 'aria-pressed': filter === value, 'data-agents-filter': value, onClick: () => setFilter(value) }, label)
  return h('div', { className: 'dshc-agents', 'data-agents': '' },
    empty
      ? h('p', { className: 'dshc-agnote', 'data-empty': '' }, isChild ? 'No subagents of this subagent yet.' : 'No subagents in this session yet. The ones it starts, and the ones they start, show here with their status.')
      : [
        h('div', { key: 'h', className: 'dshc-aghead' },
          h('span', { className: 'dshc-agsum', 'data-agents-summary': '' }, counts.running ? h(AgentDot, { state: 'ongoing' }) : null, counts.running + ' running · ' + counts.total + ' in all'),
          h('span', { className: 'dshc-agtools' },
            branches.length ? h('button', { type: 'button', className: 'dshc-btn dshc-vtoggle', 'data-agents-collapse': '', onClick: () => setCollapsed(anyOpen ? new Set(branches) : new Set()) }, anyOpen ? 'Collapse all' : 'Expand all') : null,
            h('span', { className: 'dshc-vsw', role: 'group', 'aria-label': 'Show agents' }, pick('running', 'Running'), pick('all', 'All')))),
        h('div', { key: 'b', className: 'dshc-agbox', role: 'tree', 'aria-label': 'Subagents of this session' },
          catalog === undefined ? h('p', { className: 'dshc-agnote' }, 'Loading subagents…')
            : [
              filter === 'running' && shown.length === 0 && catalog.state !== 'loading' && catalog.state !== 'error' ? h('p', { key: 'n', className: 'dshc-agnote' }, 'No subagents are running.') : null,
              h(AgentLevel, { key: 'l', parentSessionId: sessionId, catalog, catalogs, summaries, collapsed, toggle, filter, now, agents, projections: projections || {} }),
            ]),
      ])
}

/** The tab's body for one view answer (pure render; exported for tests). */
function BoardView({ view, now, agentProps, menu, sessionId, updates, openUpdate }) {
  if (!view.key) return h(Empty)
  if (!view.board) return h('p', { className: 'dshc-msg', role: 'alert' }, view.key + ': ' + view.error)
  const [expandedView, setExpandedView] = React.useState(false)
  const [mode, setMode] = usePref('mode', 'list')
  // A graph node's double-click: back to the list, then that row once it is drawn.
  const [focus, setFocus] = React.useState(null)
  // A list row's double-click: the graph, with that step pinned. Cleared by the List | Graph switch.
  const [graphPin, setGraphPin] = React.useState(null)
  const toGraph = (item) => { setGraphPin(item); setMode('graph') }
  React.useEffect(() => { if (focus && mode !== 'graph') { showRow(focus.item, focus.root); setFocus(null) } }, [focus, mode])
  // The asks of this board's steps; a step whose ask is with the agent does not need the user now.
  const asks = boardAsks(updates, view.board.key)
  const board = withAsks(view.board, asks)
  const tasks = Array.isArray(board.tasks) ? board.tasks : []
  const links = view.links && typeof view.links === 'object' ? view.links : {}
  const rows = boardRows(board, { links })
  // The first task of an item, as the rows draw it, should a hand-edited file repeat one.
  const byItem = firstByItem(board)
  // The route's flags and problems, drawn by the same rules as the hub's text; computed here only without them.
  const flags = Array.isArray(view.flags) ? view.flags : boardFlags(tasks)
  const list = Array.isArray(view.problems) ? view.problems : problems(tasks, flags)
  const flagsOf = new Map()
  for (const f of flags) { if (!flagsOf.has(f.item)) flagsOf.set(f.item, []); flagsOf.get(f.item).push(f) }
  const overall = boardSegments(board, rows, undefined)
  const groups = boardGroups(rows)
  const hasFlow = tasks.some((t) => t.flow)
  const graph = mode === 'graph' && rows.length > 0
  const agentsMode = mode === 'agents'
  const switcher = (value, label) => h('button', { key: value, type: 'button', 'aria-pressed': mode === value, 'data-view': value, onClick: () => { setGraphPin(null); setMode(value) } }, label)
  return h('div', null,
    h(Header, { board, view, rows, now }),
    h(Problems, { list }),
    // List | Graph | Agents; Agents shows even before the board has steps.
    h('div', { className: 'dshc-vbar', 'data-view-bar': '' },
      h('span', { className: 'dshc-vsw', role: 'group', 'aria-label': 'Board view' }, rows.length ? [switcher('list', 'List'), switcher('graph', 'Graph')] : switcher('list', 'Steps'), switcher('agents', 'Agents')),
      hasFlow && !graph && !agentsMode ? h('button', { type: 'button', className: 'dshc-btn dshc-vtoggle', title: expandedView ? 'Show stage tracks on the rows only' : 'Show every flow stage', onClick: () => setExpandedView(!expandedView) }, expandedView ? 'Compact' : 'Expanded') : null),
    agentsMode
      ? h(AgentsView, agentProps || {})
      : graph
      ? h('div', null,
        h('div', { className: 'dshc-groups', style: { paddingBottom: 0 } }, h(Overall, { overall })),
        h(GraphView, { key: 'graph:' + (graphPin ?? ''), board, rows, byItem, initialPin: graphPin ?? undefined, menu, sessionId, onOpen: (item, e) => { setGraphPin(null); setFocus({ item, root: boardOf(e) }); setMode('list') } }))
      : rows.length
      ? h('div', { className: 'dshc-groups' }, h(Overall, { key: 'overall', overall }), groups.map((g) => h('section', {
        key: (g.standalone ? 'standalone' : 'parent:') + g.item,
        className: 'dshc-group', 'data-board-group': g.item, 'aria-label': g.title,
      },
      g.standalone ? h('h3', { className: 'dshc-group-title' }, g.title) : null,
      h('ul', { className: 'dshc-tree', role: 'list' }, g.rows.map((row) => h(TaskRow, {
        key: String(board.key) + '\u0000' + row.item, boardKey: board.key, parent: board.parent, row, task: byItem.get(row.item), flags: flagsOf.get(row.item) || [],
        bar: row.depth === 0 && row.progress ? boardSegments(board, rows, row.item) : undefined,
        expandedView, onGraph: toGraph, menu, sessionId, ask: asks.get(row.item), openUpdate,
      }))))))
      : h('p', { className: 'dshc-msg' }, inboxOf(board).length ? 'No tasks yet: refine items in the Inbox tab to add them.' : 'No tasks yet.'))
}

// Tab id -> the navigation revision already shown, so a remounted body does not jump back to an old click.
const scrolledTo = new Map()

/**
 * The strip opens the tab with params { item }; the body shows that row once
 * it is drawn, once per navigation. useTabInfo is the framework's tab reader.
 */
function useShowRow(useTabInfo, ready, root) {
  const tab = typeof useTabInfo === 'function' ? useTabInfo()?.tab : undefined
  const nav = tab && tab.navigation
  const item = nav && nav.params && nav.params.item
  const revision = nav && nav.revision
  React.useEffect(() => {
    if (!ready || item === undefined || scrolledTo.get(tab.id) === revision) return
    scrolledTo.set(tab.id, revision)
    showRow(item, root.current)
  }, [ready, item, revision])
}

const NO_TITLES = {}
/** Session titles by id, for the threads' links. */
function useTitles(summaries) {
  return React.useMemo(() => Object.fromEntries(Object.entries(summaries).map(([id, s]) => [id, s && s.title])), [summaries])
}

/** HQ, the left sidebar's page of every board's updates and ideas, and its icon. */
const UPDATES_PANEL = 'cockpit-updates'
function UpdatesMain({ useSessions, openSession }) {
  useStyle()
  const now = useMinute()
  const sessions = typeof useSessions === 'function' ? useSessions((st) => st.byId) || NO_TITLES : NO_TITLES
  const titles = useTitles(sessions)
  return h('div', { 'data-dsh-cockpit-board': '' }, h(HqPage, { now, titles, sessions, openSession }))
}
function UpdateSignalNode({ node, openUpdates }) {
  useStyle()
  return h(SignalLine, { data: node.data, openUpdates })
}
function RefineNode({ node, openInbox }) {
  useStyle()
  return h(RefineCard, { data: node.data, openInbox })
}
function UpdateReplyNode({ node, openUpdates }) {
  useStyle()
  return h(ReplyCard, { data: node.data, openUpdates })
}
// A headquarters: a building under a flag, on the host's 16 px grid and stroke (it has no building icon).
const HqIcon = ({ size = 16 }) => svg(size, [
  h('path', { key: 'flag', d: 'M8 6V1.6h3.4v2.2H8' }),
  h('path', { key: 'walls', d: 'M3.4 14V7a1 1 0 011-1h7.2a1 1 0 011 1v7' }),
  h('path', { key: 'ground', d: 'M1.8 14h12.4' }),
  h('path', { key: 'door', d: 'M6.7 14v-2.4h2.6V14' }),
  h('path', { key: 'windows', d: 'M6 8.8h.9M9.1 8.8h.9' }),
], { strokeWidth: 1.15 })

/** The tab: Tasks (the board) and Updates (the threads), under one bar with the Unattended switch. */
function BoardBody(props) {
  const { sessionId, useTabInfo, openUpdates } = props
  useStyle()
  const updates = useUpdates(sessionId)
  const now = useMinute()
  const [tab, setTab] = React.useState('tasks')
  const { view } = useView(sessionId)
  const items = openInbox(inboxOf(view && view.board)).length
  // The strips open the tab at a step, at the updates or at the inbox (navigation params).
  const info = typeof useTabInfo === 'function' ? useTabInfo()?.tab : undefined
  const nav = info && info.navigation
  React.useEffect(() => { if (nav && nav.params) setTab(['updates', 'inbox'].includes(nav.params.view) ? nav.params.view : 'tasks') }, [nav && nav.revision])
  // Another session's ask on the same board is in HQ, not in this session's list.
  const openUpdate = (t) => { want(t.id); if (t.sessionId === sessionId) setTab('updates'); else if (openUpdates) openUpdates() }
  return h('div', { 'data-dsh-cockpit-board': '' },
    h('div', { className: 'dshc-sticky', 'data-board-top': '' },
      h(TopBar, { tab, setTab, data: updates.data, sessionId, act: updates.act, items }),
      tab !== 'inbox' && items ? h(InboxLine, { items, open: () => setTab('inbox') }) : null),
    tab === 'inbox' ? h(InboxBody, props)
      : tab === 'updates'
      ? h(UpdatesView, { ...updates, sessionId, now, openPage: openUpdates })
      : h(TasksBody, { ...props, updates: updates.data, openUpdate }))
}

/** What waits in the Inbox, on top of the other two tabs: one button that opens it. */
function InboxLine({ items, open }) {
  return h('button', { type: 'button', className: 'dshc-inl', 'data-inbox-line': items, onClick: open }, trayIcon(),
    h('span', null, 'You have ' + items + (items === 1 ? ' item' : ' items') + ' in your inbox'), chevIcon(false))
}

/** The Inbox tab. Its buttons go through the message box, as they need no board of their own. */
function InboxBody({ sessionId, useInput, inputActions }) {
  const { loading, view, error } = useView(sessionId)
  const fill = useFill(useInput, inputActions, Boolean(view && view.inboxSend))
  if (loading) return h('p', { className: 'dshc-msg' }, 'Loading inbox…')
  if (!view || (view.key && !view.board)) return h('p', { className: 'dshc-msg', role: 'alert' }, 'Inbox unavailable: ' + (error || view.error))
  return h(Inbox, { board: view.board, fill })
}

function TasksBody({ sessionId, useTabInfo, useSessions, useSessionStatus, agents, useContextMenu, updates, openUpdate }) {
  // DSH's shared right-click menu (dsh-client-ui-context-menu), when the shell has it.
  const menu = typeof useContextMenu === 'function' ? useContextMenu() : undefined
  useStyle()
  const { loading, view, error } = useView(sessionId)
  const now = useMinute()
  const root = React.useRef(null)
  useShowRow(useTabInfo, Boolean(view && view.board), root)
  const wrap = (child) => h('section', { 'data-tasks': '', ref: root }, child)
  if (loading) return wrap(h('p', { className: 'dshc-msg' }, 'Loading board…'))
  // A failed poll keeps the last view; only with none is the error shown.
  if (!view) return wrap(h('p', { className: 'dshc-msg', role: 'alert' }, 'Board unavailable: ' + error))
  return wrap(h(BoardView, { view, now, menu, sessionId, updates, openUpdate, agentProps: { sessionId, useSessions, useSessionStatus, agents } }))
}

// ---- The progress strip above the chat input (conversation.input.dock) ----

/** The strip's model for one view answer (pure; exported for tests): undefined, so nothing shows, without a bound board that parsed. */
function dockModel(view, updates) {
  if (!view || !view.key || !view.board || !Array.isArray(view.board.tasks)) return undefined
  const key = view.board.key || view.key
  const board = withAsks({ ...view.board, key }, boardAsks(updates, key))
  const m = stripModel(board, boardRows(board, { links: view.links }))
  // The count, and what a narrow strip may leave out of it (" · 1 dropped").
  const count = m.bar.total ? m.bar.done + ' of ' + m.bar.total + ' done' : ''
  // Open Inbox items (#51), after the count: they are not tasks, so not in it.
  const inbox = inboxCount(inboxOf(board))
  const base = m.bar.total ? m : { ...m, done: '' }
  // "<key> · N of M done · 2 in inbox · <focus> · Board ›".
  const said = inbox ? { ...base, done: [base.done, inbox].filter(Boolean).join(' · ') } : base
  return { ...base, count, more: m.bar.total ? m.done.slice(count.length) || undefined : undefined, inbox: inbox || undefined, line: stripText(said), tooltip: stripTitle(said) }
}

/** The bar's width in the strip at its widest: its segments at 10 px with 1 px gaps, between 48 and 120 px; squeezed below that, it is the continuous fill. */
const stripBarWidth = (bar, stripWidth = 0) => {
  const n = bar.segments.length
  // A desktop strip (STRIP_WIDE px or more): about 28 px a segment, between 120 px and
  // a quarter of the strip (at most 280 px); a continuous bar takes that most.
  if (stripWidth >= STRIP_WIDE) {
    const most = Math.max(120, Math.min(280, Math.floor(stripWidth / 4)))
    return bar.continuous ? most : Math.min(most, Math.max(120, n * 28 + (n - 1) * SEG_GAP))
  }
  return bar.continuous ? 72 : Math.min(120, Math.max(48, segmentsNeed(n)))
}
/** The strip width from which its bar takes the desktop sizes. */
const STRIP_WIDE = 640

/**
 * The continuous bar: one run per state present (stackRuns), in whole pixels
 * once measured (px), so a bar too narrow or too long for its segments still
 * shows what is done, moving, waiting and left, not only what is done.
 */
function Fill({ bar, px }) {
  const runs = stackRuns(bar.segments || [], px)
  const words = runs.map((r) => r.count + ' ' + (KIND_WORDS[r.kind] || r.kind)).join(', ')
  const label = progressText({ done: bar.done, dropped: bar.dropped, total: bar.total }) + ' (work tasks)' + (words ? ': ' + words : '')
  return h('span', { role: 'img', 'aria-label': label, className: 'dshc-fill', title: label, style: px ? { width: px } : undefined },
    runs.map((r) => h('span', { key: r.kind, className: 'dshc-run', 'data-run': r.kind, style: { width: r.width !== undefined ? r.width : r.pct + '%' } })))
}

const sep = (key) => h('span', { key, className: 'dshc-sep', 'aria-hidden': true }, '·')

/**
 * The strip's own box in whole pixels: its width is the room (the dock, at
 * most its max-width) rounded down, and its left edge sits on a whole pixel of
 * the page, so the bar inside starts on one too. Measured on the dock's box,
 * kept by a ResizeObserver and window resizes; until then the CSS centres it.
 */
function useWholeStrip() {
  const ref = React.useRef(null)
  const [snap, setSnap] = React.useState(undefined)
  useLayout(() => {
    const el = ref.current
    const box = el && el.parentElement
    if (!box || typeof box.getBoundingClientRect !== 'function' || typeof getComputedStyle !== 'function') return
    const read = () => {
      const r = box.getBoundingClientRect()
      const max = parseFloat(getComputedStyle(el).maxWidth)
      const width = wholePx(Number.isFinite(max) ? Math.min(r.width, max) : r.width)
      const left = Math.round(r.left + (r.width - width) / 2) - r.left
      setSnap((s) => (s && s.width === width && s.left === left ? s : { width, left }))
    }
    read()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(read)
    observer.observe(box)
    addEventListener('resize', read)
    return () => { observer.disconnect(); removeEventListener('resize', read) }
  }, [])
  return [ref, snap]
}

/** The strip (pure render; exported for tests). openBoard(item?) opens the Board tab at that row. */
function StripView({ m, openBoard }) {
  const [ref, snap] = useWholeStrip()
  const open = (item) => (e) => { if (e && e.stopPropagation) e.stopPropagation(); if (openBoard) openBoard(item) }
  const go = h('button', { key: 'go', type: 'button', className: 'dshc-go', onClick: open(m.item) }, 'Board ›')
  const parts = [
    m.key ? h('span', { key: 'k', className: 'dshc-mono dshc-key dshc-trunc', title: m.key }, m.key) : null,
    m.key && (m.count || m.inbox) ? sep('s1') : null,
    m.count ? h('span', { key: 'd', className: 'dshc-done' }, m.count, m.more ? h('span', { className: 'dshc-more' }, m.more) : null) : null,
    m.count && m.inbox ? sep('s3') : null,
    // Open Inbox items, next to the count: they are not in it.
    m.inbox ? h('button', { key: 'i', type: 'button', className: 'dshc-inb', title: 'Open the inbox', onClick: (e) => { e.stopPropagation(); if (openBoard) openBoard(undefined, 'inbox') } }, m.inbox) : null,
    m.focus ? sep('s2') : null,
    h('span', { key: 'f', className: 'dshc-focus dshc-trunc' }, m.focus || ''),
    go,
  ]
  return h('div', { 'data-dsh-cockpit-dock': '', 'data-strip': '', className: 'dshc-stripbox' },
    // A div, not a button: the segments and buttons inside take their own clicks.
    // The tooltip carries the full text, whatever the width cuts.
    h('div', {
      ref, style: snap ? { width: snap.width, marginLeft: snap.left, marginRight: 0 } : undefined,
      className: 'dshc-strip', role: 'button', tabIndex: 0, 'aria-label': m.line, title: m.tooltip, onClick: open(m.item),
      onKeyDown: (e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(m.item)() } },
    },
      m.bar.total ? h(Bar, { bar: m.bar, onSegment: (item) => open(item)(), width: stripBarWidth(m.bar, snap ? snap.width : 0), hasAlt: !m.bar.continuous }) : null,
      // The narrow strip's bar, shown by the container query instead of the segments.
      m.bar.total && !m.bar.continuous ? h(Bar, { bar: m.bar, fill: true, className: 'dshc-alt' }) : null,
      parts))
}

function BoardDock({ sessionId, openBoard }) {
  useStyle()
  const { view } = useView(sessionId)
  const updates = useUpdates(sessionId)
  const m = dockModel(view, updates.data)
  return h(React.Fragment, null,
    h(UpdatesStrip, { data: updates.data, sessionId, open: (id) => { want(id); if (openBoard) openBoard(undefined, 'updates') } }),
    m ? h(StripView, { m, openBoard }) : null)
}

// ---- Chat cards for the board tools (the keyed tool.call.toolview slot) ----

const parseArgs = (raw) => { try { const v = JSON.parse(raw); return v && typeof v === 'object' && !Array.isArray(v) ? v : {} } catch { return {} } }
const CARD_FIELDS = ['key', 'parent', 'item', 'what', 'status', 'dependsOn', 'set', 'remove', 'checkDrift', 'action', 'id', 'text', 'note', 'refines', 'stage', 'flow', 'approved', 'kinds', 'stages', 'sources']
/**
 * A settled call's arguments: its call head's argsRaw, else (the call has
 * left the loaded window) the node's own lazy argument view, else {}.
 */
function settledArgs(block) {
  if (typeof block.call?.argsRaw === 'string') return parseArgs(block.call.argsRaw)
  if (typeof block.argsRaw === 'string') return parseArgs(block.argsRaw)
  const view = block.args
  if (!view || typeof view.value !== 'function') return {}
  const out = {}
  for (const k of CARD_FIELDS) { try { const v = view.value(k); if (v !== undefined) out[k] = v } catch {} }
  return out
}

/**
 * A card's state, title and summary (pure; exported for tests). The summary
 * is the result meta's title when the host recorded one, else lib/present.js's
 * call title from the arguments. A result { ok: false } is an error that
 * names its code. output: the result text, shown when the card is opened.
 */
function toolCardModel(props) {
  const block = props.block || {}
  const name = props.toolName || block.name
  if (props.phase === 'preparing') return { state: 'running', title: 'Board', summary: name, output: null }
  const settled = props.phase === 'result'
  const args = settled ? settledArgs(block) : parseArgs(block.argsRaw ?? '')
  if (!settled) return { state: 'running', title: 'Board', summary: callTitle(name, args), output: null }
  const output = (block.content || []).map((c) => (c && c.type === 'text' ? c.text : JSON.stringify(c))).join('\n') || null
  let value
  try { value = output ? JSON.parse(output) : undefined } catch {}
  if (value && value.ok === false) return { state: 'error', title: 'Board', summary: callTitle(name, args) + ' · ' + String(value.code), output, value }
  const metaTitle = block.meta && typeof block.meta.title === 'string' ? block.meta.title : undefined
  const state = block.error?.code === 'interrupted' ? 'stopped' : block.isError ? 'error' : 'ok'
  const summary = (state === 'ok' && metaTitle ? metaTitle : callTitle(name, args)) + (state === 'error' ? ' · failed' : state === 'stopped' ? ' · stopped' : '')
  return { state, title: 'Board', summary, output, value }
}

/** The opened card's text: the result's tree text when it has one, else the result as indented JSON. */
function cardBody(m) {
  if (!m.output) return ''
  if (m.value && typeof m.value === 'object') return typeof m.value.tree === 'string' ? m.value.tree : JSON.stringify(m.value, null, 2)
  return m.output
}

function BoardToolRow(props) {
  useStyle()
  const primitives = cardPrimitives()
  // The result is parsed once per block, not on every render.
  const m = React.useMemo(() => toolCardModel(props), [props.phase, props.block, props.toolName])
  const disclosure = typeof props.useDisclosure === 'function' ? props.useDisclosure() : null
  const [localOpen, setLocalOpen] = React.useState(false)
  const open = disclosure ? disclosure.expanded : localOpen
  const toggle = disclosure ? disclosure.toggle : () => setLocalOpen(!localOpen)
  const expandable = Boolean(m.output)
  const Icon = primitives && primitives.IconChecklistOutlineRegular
  const icon = Icon ? h(Icon, { size: 14 }) : null
  const summary = h('span', { className: 'dshc-card-sum', 'data-state': m.state, title: m.summary }, m.summary)
  const body = open && expandable ? h('pre', { className: 'dshc-card-out' }, cardBody(m)) : null
  const Row = primitives && primitives.DisclosureRow
  if (Row) {
    return h('div', { 'data-tool': props.toolName, 'data-state': m.state, 'data-dsh-cockpit-card': '' },
      h(Row, { icon, title: m.title, open: open && expandable, expandable, onToggle: toggle, running: m.state === 'running', expandOnRowClick: true, collapsedContent: summary, keepContentWhenOpen: true }, body))
  }
  return h('div', { 'data-tool': props.toolName, 'data-state': m.state, 'data-dsh-cockpit-card': '' },
    h('div', {
      role: expandable ? 'button' : undefined, tabIndex: expandable ? 0 : undefined, 'aria-expanded': expandable ? open : undefined, onClick: expandable ? toggle : undefined,
      onKeyDown: expandable ? (e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle() } } : undefined,
      style: { display: 'flex', alignItems: 'center', cursor: expandable ? 'pointer' : 'default' } }, icon, h('span', null, m.title), summary),
    body)
}

const inject = ['slots', 'sidebarRightTabs', 'sidebarRight', 'sessions', 'uiWorkspace']

function apply(ctx) {
  // The step menu's copy actions. They copy only: the board stays the agent's to write.
  // A failed copy (no clipboard, or it refused) says so through the menu's toast.
  // contextMenus is optional (ctx.inject runs this only while the service is there): without it the
  // board has no right-click menu and works as before.
  const copy = async (value, label) => {
    const clip = typeof navigator !== 'undefined' ? navigator.clipboard : undefined
    const result = await copyText(value, clip)
    if (result !== 'copied') throw new Error(label + ' failed: the clipboard is not available')
  }
  if (typeof ctx.inject === 'function') {
    // Replies sent from Updates draw as a card in the chat instead of the text the agent gets.
    ctx.inject(['uiConversation'], (chatCtx) => {
      for (const [key, definition, View] of [[REPLY_NODE, replyDefinition, UpdateReplyNode], [SIGNAL_NODE, signalDefinition, UpdateSignalNode], [REFINE_NODE, refineDefinition, RefineNode]]) {
        chatCtx.slots.inject('conversation.chat.node', () => chatCtx.slots.register({
          name: 'conversation.chat.node', key,
          inject: () => ({ openUpdates: () => ctx.sidebarRight.openTab(KIND, { params: { view: 'updates' } }), openInbox: () => ctx.sidebarRight.openTab(KIND, { params: { view: 'inbox' } }) }),
        }, View))
        chatCtx.uiConversation.events.register(definition)
      }
      // In DSH's list of queued messages, one line in place of the text the agent gets.
      if (chatCtx.uiConversation.userText) {
        chatCtx.effect(() => chatCtx.uiConversation.userText.register(queueRule), 'dsh-cockpit: queued messages')
        chatCtx.slots.inject('conversation.user.text.node', () => chatCtx.slots.register({ name: 'conversation.user.text.node', key: queueRule.id }, ({ node }) => h('span', null, node.data.text)))
      }
    })
    ctx.inject(['contextMenus'], (menuCtx) => {
      menuCtx.effect(() => menuCtx.contextMenus.register({
        id: 'dsh-cockpit.copy',
        target: STEP_TARGET,
        order: 10,
        resolve: (step) => stepCopyActions(step, copy).map((a) => ({ ...a, failureLabel: 'Could not copy: the clipboard is not available here.' })),
      }), 'dsh-cockpit: step menu')
    })
  }
  ctx.effect(() => ctx.sidebarRightTabs.register({
    id: ID,
    kind: KIND,
    title: () => 'Board',
    guide: [{ id: 'open', order: 70, title: () => 'Board', description: () => "This session's dsh-cockpit board" }],
  }), 'dsh-cockpit: sidebar tab')
  // The Agents view's actions, as DSH's subagent dropdown does them: open a child, open it in the
  // right sidebar (ui-subagent's subagentchat tab), and load a branch's catalog.
  const agents = {
    open: (address) => ctx.uiWorkspace.openSession(address),
    aside: (address) => ctx.sidebarRight.openResource(agentChatAddress(address), { kind: 'subagentchat', preferNewPane: true }),
    refresh: (id) => ctx.sessions.refreshProjections(id),
  }
  ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
    name: 'sidebar.right.pane.tab',
    key: ID,
    inject: (sessionId) => ({ sessionId, agents, openUpdates: () => ctx.get('layout')?.selectPanel(UPDATES_PANEL) }),
  }, BoardBody))
  // HQ: a left sidebar entry with its count, and the page it opens.
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: UPDATES_PANEL, inject: () => ({ openSession: (id) => ctx.uiWorkspace.openSession(id) }) }, UpdatesMain))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: UPDATES_PANEL, order: 15, label: () => 'HQ' }, HqIcon))
  ctx.slots.inject('sidebar.panellist.trailing', () => ctx.slots.register({ name: 'sidebar.panellist.trailing', id: UPDATES_PANEL }, HqBadge))
  // One card per board tool, keyed by its wire name.
  for (const key of TOOLS) {
    ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({ name: 'tool.call.toolview', key }, BoardToolRow))
  }
  // Above the input box, after the Todo, Goal and Queue docks (orders 0, 10, 20).
  // openTab acts on the on-screen session, the dock's; with an item the tab
  // scrolls to its row (navigation params, see useShowRow).
  ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
    name: 'conversation.input.dock',
    id: 'dsh-cockpit-progress',
    order: 30,
    inject: (sessionId) => ({ sessionId, openBoard: (item, view) => ctx.sidebarRight.openTab(KIND, view ? { params: { view } } : item === undefined ? undefined : { params: { item } }) }),
  }, BoardDock))
}

module.exports = { apply, inject, agentRunsBelow, agentShown, STEP_TARGET, stepTarget, stepCopyActions, AgentsView, agentModel, agentModelText, agentCatalogOf, agentCatalogs, agentTreeCounts, agentBranchesToLoad, agentChatAddress, agentDurationText, agentTokenText, titleInset, graphFocus, GraphView, BoardView, StripView, Inbox, InboxLine, useFill, Bar, stackRuns, graphLayout, boardRows, boardSegments, dockModel, segmentWidths, segmentRadius, segmentsFit: (w, n) => segmentWidths(w, n) !== undefined, halfFill, fillWidth, stripBarWidth, toolCardModel, cardBody, whenText, clockText, headerMeta, driftLine, showDrift, safeUrl, copyStep, copyText, refUrl, CSS, ID, KIND, TOOLS }

return module.exports;
} });
