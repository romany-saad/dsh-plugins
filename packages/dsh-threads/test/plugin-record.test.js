// appendPluginRecord comes from @deepseek-ai/dsh-session-store on DSH 0.3
// and from @deepseek-ai/dsh-session on DSH 0.2 (lib/plugin-record.js).
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import * as dshSession from '@deepseek-ai/dsh-session'
import { PLUGIN_RECORD_SOURCES, resolveAppendPluginRecord } from '../lib/plugin-record.js'

const notFound = (name) => () => Promise.reject(Object.assign(new Error(`Cannot find package '${name}'`), { code: 'ERR_MODULE_NOT_FOUND' }))

test('DSH 0.3: the function comes from dsh-session-store, and dsh-session is not consulted', async () => {
  const fromStore = () => 1
  let sessionLoaded = false
  const got = await resolveAppendPluginRecord([
    { name: '@deepseek-ai/dsh-session-store', load: async () => ({ appendPluginRecord: fromStore }) },
    { name: '@deepseek-ai/dsh-session', load: async () => { sessionLoaded = true; return {} } },
  ])
  assert.equal(got.appendPluginRecord, fromStore)
  assert.equal(got.from, '@deepseek-ai/dsh-session-store')
  assert.equal(sessionLoaded, false)
})

test('DSH 0.3: dsh-session-store is tried first even though dsh-session still loads, without the function', async () => {
  const fromStore = () => 1
  const got = await resolveAppendPluginRecord([
    { name: '@deepseek-ai/dsh-session-store', load: async () => ({ appendPluginRecord: fromStore }) },
    // DSH 0.3's dsh-session is a library that no longer exports it.
    { name: '@deepseek-ai/dsh-session', load: async () => ({ buildForkSeed() {} }) },
  ])
  assert.equal(got.from, '@deepseek-ai/dsh-session-store')
})

test('DSH 0.2: without dsh-session-store, the real dsh-session appendPluginRecord is used', async () => {
  const got = await resolveAppendPluginRecord([
    { name: '@deepseek-ai/dsh-session-store', load: notFound('@deepseek-ai/dsh-session-store') },
    PLUGIN_RECORD_SOURCES[1],
  ])
  assert.equal(got.from, '@deepseek-ai/dsh-session')
  assert.equal(got.appendPluginRecord, dshSession.appendPluginRecord)
})

test('the default sources, in this workspace (DSH 0.2 packages, no dsh-session-store), resolve to dsh-session', async () => {
  assert.deepEqual(PLUGIN_RECORD_SOURCES.map((s) => s.name), ['@deepseek-ai/dsh-session-store', '@deepseek-ai/dsh-session'])
  // Like a DSH 0.2 profile: no copy next to the plugin (pnpm-workspace.yaml, autoInstallPeers: false).
  await assert.rejects(import('@deepseek-ai/dsh-session-store'), { code: 'ERR_MODULE_NOT_FOUND' })
  const got = await resolveAppendPluginRecord()
  assert.equal(got.from, '@deepseek-ai/dsh-session')
  assert.equal(got.appendPluginRecord, dshSession.appendPluginRecord)
})

test('neither package has it: loading fails and names both packages and why', async () => {
  await assert.rejects(
    resolveAppendPluginRecord([
      { name: '@deepseek-ai/dsh-session-store', load: notFound('@deepseek-ai/dsh-session-store') },
      { name: '@deepseek-ai/dsh-session', load: async () => ({}) },
    ]),
    (error) => {
      assert.ok(error instanceof AggregateError)
      assert.match(error.message, /no appendPluginRecord in @deepseek-ai\/dsh-session-store or @deepseek-ai\/dsh-session/)
      assert.match(error.errors[0].message, /dsh-session-store did not load: Cannot find package/)
      assert.match(error.errors[1].message, /dsh-session does not export appendPluginRecord/)
      return true
    },
  )
})

test('dsh-session-store is an optional peer, so DSH 0.2 profiles install without it', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.ok(pkg.peerDependencies['@deepseek-ai/dsh-session-store'])
  assert.equal(pkg.peerDependenciesMeta['@deepseek-ai/dsh-session-store']?.optional, true)
  assert.ok(pkg.peerDependencies['@deepseek-ai/dsh-session'])
  // No physical copy next to the plugin: on DSH 0.2 the import must fail, not load a 0.3 copy.
  assert.equal(pkg.devDependencies?.['@deepseek-ai/dsh-session-store'], undefined)
  assert.equal(pkg.dependencies?.['@deepseek-ai/dsh-session-store'], undefined)
})
