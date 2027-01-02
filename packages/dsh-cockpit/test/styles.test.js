// The client's modules share one style sheet, so a class styled by itself in two of them gets both
// styles everywhere: that is how the progress bar once took the border of the command box.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

const SRC = new URL('../client/src/', import.meta.url)
/** Classes that more than one module may style by themselves, each with the reason. */
const SHARED = {}

/** The classes a module styles by themselves: .name, also with :hover or [attribute]; a style inside another element (.a .name) cannot reach further. */
export function bareClasses(source) {
  const out = new Set()
  for (const [, text] of source.matchAll(/'((?:[^'\\\n]|\\.)*\{(?:[^'\\\n]|\\.)*)'/g)) {
    for (const [, selectors] of text.replace(/@[^{;]*\{/g, '').matchAll(/([^{};]+)\{/g)) {
      let plain = selectors
      // Brackets first: a comma in :is(.a,.b) does not part two selectors.
      while (/\([^()]*\)/.test(plain)) plain = plain.replace(/\([^()]*\)/g, '')
      for (const one of plain.split(',')) {
        const found = one.trim().match(/^\.(dshc-[a-z0-9-]+)(?:\[[^\]]*\]|::?[a-z-]+)*$/)
        if (found) out.add(found[1])
      }
    }
  }
  return out
}

test('no two modules style the same class', () => {
  assert.deepEqual([...bareClasses("  '.dshc-a{x:y}.dshc-b .dshc-c{x:y}@media (x){.dshc-d[data-e=f]:hover,.dshc-g{x:y}}.dshc-h :is(.dshc-i:not(.dshc-k),.dshc-j){x:y}',")], ['dshc-a', 'dshc-d', 'dshc-g'])
  const owners = new Map()
  for (const file of readdirSync(SRC)) for (const name of bareClasses(readFileSync(new URL(file, SRC), 'utf8'))) owners.set(name, [...(owners.get(name) ?? []), file])
  assert.ok(owners.size > 100, 'the styles are found')
  assert.deepEqual([...owners].filter(([name, files]) => files.length > 1 && !SHARED[name]), [], 'give the newer one a name of its own, or list it in SHARED')
})

test('the top of the board and of HQ stays while the rest scrolls, and not in a very low window', () => {
  const panel = readFileSync(new URL('panel.js', SRC), 'utf8'), hq = readFileSync(new URL('hq.js', SRC), 'utf8')
  assert.match(panel, /\[data-dsh-cockpit-board\]\{isolation:isolate;scroll-padding-top:100px\}\.dshc-sticky\{position:sticky;top:0;z-index:3;background:var\(--dshc-l0\)/)
  assert.match(panel, /@media \(max-height:480px\)\{\[data-dsh-cockpit-board\]\{scroll-padding-top:0\}\.dshc-sticky\{position:static\}\}/)
  assert.match(panel, /className: 'dshc-sticky'[^]{0,80}h\(TopBar[^]{0,160}h\(InboxLine/, 'the inbox line stays with the tabs')
  assert.match(hq, /className: 'dshc-hqbar dshc-sticky'/)
  const layers = [...(panel + hq + readFileSync(new URL('updates.js', SRC), 'utf8')).matchAll(/z-index:(-?\d+)/g)].map((m) => Number(m[1]))
  assert.equal(layers.filter((z) => z >= 3).length, 1, 'nothing else reaches over it')
})
