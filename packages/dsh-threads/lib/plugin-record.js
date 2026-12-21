// Where DSH keeps appendPluginRecord, the one writer that keeps a live
// session's log, its in-memory state and persistence in step.
//
// DSH 0.3.0 moved it from @deepseek-ai/dsh-session to the new package
// @deepseek-ai/dsh-session-store (DSH upgrade guide v0.2.3-alpha.3,
// session-store-package). DSH 0.2.2 has no such package. Both are peers, so
// DSH's profile resolver routes each import to the copy the running DSH ships:
// the new package is tried first, then the old one.

/** The packages to try, in order: DSH 0.3 and later, then DSH 0.2. */
export const PLUGIN_RECORD_SOURCES = [
  { name: '@deepseek-ai/dsh-session-store', load: () => import('@deepseek-ai/dsh-session-store') },
  { name: '@deepseek-ai/dsh-session', load: () => import('@deepseek-ai/dsh-session') },
]

/**
 * appendPluginRecord from the first source that exports it.
 * @param {{ name: string, load: () => Promise<object> }[]} [sources]
 * @returns {Promise<{ appendPluginRecord: Function, from: string }>}
 * @throws {AggregateError} naming each package and why it did not serve.
 */
export async function resolveAppendPluginRecord(sources = PLUGIN_RECORD_SOURCES) {
  const errors = []
  for (const { name, load } of sources) {
    let mod
    try {
      mod = await load()
    } catch (error) {
      errors.push(new Error(`${name} did not load: ${error?.message ?? error}`, { cause: error }))
      continue
    }
    if (typeof mod?.appendPluginRecord === 'function') return { appendPluginRecord: mod.appendPluginRecord, from: name }
    errors.push(new Error(`${name} does not export appendPluginRecord`))
  }
  throw new AggregateError(errors, `dsh-threads: no appendPluginRecord in ${sources.map((s) => s.name).join(' or ')}; this DSH version is not supported`)
}
