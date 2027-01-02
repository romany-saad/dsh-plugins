// Draws the client's components as plain elements, without a browser.
import { makeHq } from '../client/src/hq.js'
import * as updates from '../client/src/updates.js'

/** name: a component of makeUpdates, or HqPage or HqBadge. state: what useState starts with, by its first value's JSON. */
export function draw(data, name = 'UpdatesView', props = {}, { host = {}, state = {} } = {}) {
  const React = { Fragment: 'fragment', createElement: (type, p, ...children) => ({ type, props: p || {}, children }), useRef: () => ({}), useEffect: () => {}, useLayoutEffect: () => {},
    useState: (v) => { const first = typeof v === 'function' ? v() : v; const key = JSON.stringify(first); return [key in state ? state[key] : first, () => {}] } }
  const StateDot = ({ state: dot }) => ({ type: 'dot', props: { state: dot }, children: [] })
  const CommandBox = ({ command }) => ({ type: 'code', props: { command }, children: [command] })
  const CopyButton = ({ text: value }) => ({ type: 'copy', props: { text: value }, children: [] })
  const shared = { primitives: () => ({ StateDot, ...host }), chevIcon: () => null, warnIcon: () => null, trayIcon: () => null }
  const act = props.act || (async () => {})
  const list = makeUpdates(React, { ...shared, whenText: () => '', CommandBox, CopyButton })
  const ui = { ...list, ...makeHq(React, { ...shared, ui: { ...list, useUpdates: () => ({ data, act }) }, rules: updates }) }
  const out = []
  const each = (n, fn) => { if (n === null || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach((x) => each(x, fn)); if (typeof n.type === 'function') return each(n.type({ ...n.props, children: n.children }), fn); fn(n); each(n.children, fn) }
  const text = (n) => (n === null || n === undefined || typeof n === 'boolean' ? '' : Array.isArray(n) ? n.map(text).join('') : typeof n !== 'object' ? String(n) : typeof n.type === 'function' ? text(n.type({ ...n.props, children: n.children })) : text(n.children))
  each(ui[name]({ data, sessionId: 'a', now: 0, titles: {}, sessions: {}, openSession: () => {}, act, ...props }), (n) => out.push(n))
  const card = (id) => { const from = out.find((n) => n.props['data-update'] === id); const all = []; each(from, (n) => all.push(n)); return { all, buttons: all.filter((n) => n.type === 'button').map(text), text: text(from) } }
  return { out, card, textOf: text, text: out.length ? text(out[0]) : '' }
}
const { makeUpdates } = updates
