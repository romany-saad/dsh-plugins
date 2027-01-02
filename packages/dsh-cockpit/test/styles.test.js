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
