// Running the command of an update when the user says so: what may run, the
// run itself, and its result. Only the user's own click on the Updates route
// starts one; no tool, prompt or file does. DSH's services come in through
// createRuns (index.js).
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { BoardError } from './store.js'

/** A run is ended after this long. */
export const RUN_LIMIT_MS = 30 * 60 * 1000
/** How much of the end of an output is kept, shown on the card before "Show earlier", and sent to the agent. */
export const KEEP_BYTES = 200 * 1024
export const TAIL_LINES = 8
export const AGENT_CHARS = 8000
const TAIL_CHARS = 2000
const GRACE_MS = 5000

// ---- What may run ----

const at = (words) => new RegExp('(?:^|[\\n;&|(]|\\b(?:sudo|env|exec|then|do)\\s)\\s*(?:\\S*/)?(?:' + words + ')(?=[\\s;&|)]|$)')
const NEEDS_THE_USER = [
  [at('sudo(?!\\s+(?:-\\S+\\s+)*-n\\b)|su|passwd|ssh-keygen|ssh-copy-id'), 'it may ask for a password.'],
  [at('vi|vim|nvim|nano|emacs|less|more|man|top|htop|watch|fzf'), 'it opens a full-screen program.'],
  [at('[\\w.-]+\\s+(?:auth\\s+|sso\\s+)?login(?![^\\n]*--(?:with-token|password-stdin))'), 'it asks you to sign in.'],
  [at('read\\s+-\\w+'), 'it asks a question.'],
  [/\/dev\/tty\b/, 'it asks a question.'],
]
// Controls but line breaks and tabs, and characters that hide or reorder text on the screen.
const HIDDEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/
const BLANK = /(?<!<)<[A-Za-z](?:[A-Za-z0-9 _-]*[A-Za-z0-9])?>|\bYOUR[_-][A-Z]/

/**
 * Why a command is only copied although the agent did not say so; undefined when it may run.
 * A small list of plain cases, not a parser: the closed input and the limit cover the rest.
 */
export function terminalReason(command) {
  if (HIDDEN.test(command)) return 'it has characters that do not show, so what you see may not be what runs.'
  if (BLANK.test(command) && !command.includes('</')) return 'it has a blank for you to fill in.'
  // Word by word: a pattern over the whole line takes seconds on a long one.
  for (const part of command.split(/[\n;&|]/)) {
    const words = part.split(/\s+/)
    const has = (...any) => any.some((w) => words.includes(w))
    if (has('git') && ((has('rebase') && has('-i', '--interactive')) || (has('add') && has('-p', '-i', '--patch', '--interactive')))) return 'it opens an editor or asks questions.'
  }
  return NEEDS_THE_USER.find(([found]) => found.test(command))?.[1]
}

// ---- Output ----

/** Output as harmless text: no colours, cursor moves or other controls; a progress line that redraws itself shows its last state. */
export function plainOutput(text) {
  return text
    .replace(/\u001b(?:\][^\u0007\u001b]*(?:\u0007|\u001b\\)?|[P^_X][^\u001b]*(?:\u001b\\)?|\[[0-?]*[ -/]*[@-~]?|[ -/]*[0-~]?)/g, '')
    // No patterns here that look ahead over a long run of the same character: they would hold up all of DSH.
    .split('\n').map((line) => { let end = line.length; while (line[end - 1] === '\r') end -= 1; return line.slice(line.lastIndexOf('\r', end - 1) + 1, end) }).join('\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .trimEnd()
}

const endOf = (text, chars) => { if (text.length <= chars) return text; const cut = text.slice(-chars); const line = cut.indexOf('\n'); return line >= 0 && line < cut.length - 1 ? cut.slice(line + 1) : cut }
/** The end of an output for the card: { tail, lines }, lines the number before it. */
export function outputTail(text) {
  const lines = text === '' ? [] : text.split('\n')
  return { tail: endOf(lines.slice(-TAIL_LINES).join('\n'), TAIL_CHARS), more: Math.max(0, lines.length - TAIL_LINES) || (text.length > TAIL_CHARS && lines.length <= TAIL_LINES ? 1 : 0) }
}

/** Whether the agent asked for this run's output. */
export const sendsOutput = (run) => (run.state === 'worked' ? run.send.worked : run.state !== 'lost' && run.send.failed)

/** "failed with exit code 1", as the card, the chat and the agent are told. */
export function runWords(run) {
  if (run.state === 'worked') return 'worked'
  if (run.state === 'stopped') return 'was stopped by the user before it ended'
  if (run.state === 'limit') return 'was ended after ' + Math.round(run.limit / 60000) + ' minutes, the time limit'
  if (run.state === 'lost') return 'has no known result, as DSH restarted while it ran'
  return run.error ? 'could not start: ' + run.error : run.code === undefined ? 'was ended by the signal ' + run.signal : 'failed with exit code ' + run.code
}

// ---- The run ----

/** The shell of a user's terminal, if the line below is written in its language; else bash. */
const shellOf = (path) => (/(?:^|\/)(?:bash|zsh)$/.test(path ?? '') ? path : 'bash')

/**
 * What the shell gets. It is an interactive shell, so it has the PATH and the functions of the
 * user's own terminal; everything its startup files print comes before the mark and is left out.
 * With more than one line it stops at the first that fails, a failure inside a pipe included. What would wait for the user fails.
 */
export function shellLine(command, mark) {
  // An interactive shell ignores the signal that ends it, and would go on with the next command.
  return 'exec 2>&1 </dev/null\n' +
    "trap 'exit 143' TERM\n" +
    'export TERM=dumb NO_COLOR=1 PAGER=cat GIT_PAGER=cat GH_PAGER=cat EDITOR=false VISUAL=false GIT_EDITOR=false GIT_SEQUENCE_EDITOR=false GIT_TERMINAL_PROMPT=0 GH_PROMPT_DISABLED=1 SSH_ASKPASS_REQUIRE=never\n' +
    "printf '%s\\n' '" + mark + "'\n" + (command.includes('\n') ? 'set -e\nset -o pipefail\n' : '') + command
}

/** What bash says about itself when a command of its is ended and there is no terminal. */
const SHELL_NOTE = /^bash: \[\d+: \d+ \(\d+\)\] tcsetattr: .*\n?/gm
const running = (pid) => { if (!(pid > 0)) return false; try { process.kill(pid, 0); return true } catch (error) { return error.code === 'EPERM' } }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
/** What goes to the agent with a thread's command. */
export const sendOf = (t) => ({ worked: t.output?.worked === true, failed: t.output?.failed === true })

/**
 * @param {object} options
 * @param {ReturnType<typeof import('./updates.js').createUpdates>} options.updates
 * @param {() => object | undefined} options.subprocess DSH's subprocess service
 * @param {(thread: object) => Promise<string | undefined>} options.folder where a thread's command runs
 * @param {(thread: object, output: string | undefined) => Promise<void>} options.report hands a finished run to the agent
 */
export function createRuns({ updates, subprocess, folder, report, dataDir, log = () => {}, warn = () => {}, limitMs = RUN_LIMIT_MS, now = () => new Date().toISOString() }) {
  const dir = join(dataDir, 'runs')
  const file = (id) => join(dir, id + '.txt')
  const active = new Map() // thread id -> { run, handle, mark, cause }
  let closing = false

  const isLost = (t) => t.run?.state === 'running' && !active.has(t.id) &&
    (t.run.host === process.pid || !running(t.run.host) || Date.now() - Date.parse(t.run.startedAt) > t.run.limit + 60000)

  const read = (r) => {
    const got = r.handle?.collected.stdout?.readFrom(0)
    if (!got) return { text: '', cut: false }
    const from = got.text.indexOf(r.mark)
    // The mark is gone when the kept end is shorter than the output.
    const own = from < 0 ? (got.lossy ? got.text : '') : got.text.slice(from + r.mark.length + 1)
    return { text: plainOutput(own.replace(SHELL_NOTE, '')), cut: got.lossy }
  }

  async function prune() {
    const shown = new Set(updates.view().threads.map((t) => t.id + '.txt'))
    for (const name of await readdir(dir).catch(() => [])) if (!shown.has(name)) await rm(join(dir, name), { force: true })
  }

  /** What the card needs to offer the play button: { cwd }, or why the command is only copied. */
  async function offer(t) {
    if (t.state !== 'open' || t.command === undefined) return undefined
    if (t.interactive) return { terminal: t.interactive }
    // does belongs to this command: an older Cockpit that changes the command leaves the old words standing.
    if (!t.does || t.doesFor !== t.command) return { copy: 'The agent did not say what this command does, so it can only be copied.' }
    const reason = terminalReason(t.command)
    if (reason) return { terminal: reason }
    if (!subprocess() || process.platform === 'win32') return { copy: undefined }
    const cwd = await folder(t)
    return cwd ? { cwd } : { copy: 'The folder of this conversation no longer exists, so the command can only be copied.' }
  }

  const CHANGED = 'The command changed since it was shown, so nothing ran. Look at it again, then run it.'

  async function start(a) {
    if (typeof a.command !== 'string' || typeof a.cwd !== 'string' || typeof a.send?.worked !== 'boolean' || typeof a.send?.failed !== 'boolean' || a.last === undefined) {
      throw new BoardError('invalid_input', 'Nothing ran: the request does not say what the user confirmed.')
    }
    const t = updates.get(a.id)
    if (active.has(t.id)) throw new BoardError('invalid_input', 'This command is already running.')
    const held = { run: undefined }
    active.set(t.id, held)
    try {
      const offered = await offer(t)
      if (!offered?.cwd) throw new BoardError('invalid_input', 'Nothing ran: this command can only be copied.')
      if (offered.cwd !== a.cwd) throw new BoardError('invalid_input', 'The folder changed since it was shown, so nothing ran. Look at it again, then run it.')
      const run = { id: randomUUID(), command: a.command, cwd: a.cwd, send: { worked: a.send.worked, failed: a.send.failed }, state: 'running', startedAt: now(), host: process.pid, limit: limitMs }
      // Compared with the thread as it is in the same write that marks it as running.
      await updates.runStart(t.id, run, (current) => {
        if (current.command !== a.command || current.interactive || !current.does || current.doesFor !== a.command || !same(sendOf(current), run.send)) throw new BoardError('invalid_input', CHANGED)
        if ((current.run?.id ?? null) !== a.last) throw new BoardError('invalid_input', 'This command was run meanwhile, perhaps from another page. Look at its result first; nothing ran now.')
      })
      held.run = run
    } catch (error) {
      active.delete(t.id)
      throw error
    }
    launch(t.id, held)
  }

  async function launch(id, r) {
    let timer, outcome, error
    r.started = Date.now()
    r.mark = 'cockpit-' + randomUUID()
    try {
      const service = subprocess()
      const shell = shellOf((await service.terminalEnvironment?.().catch(() => undefined))?.defaultShell)
      if (r.cause) throw new Error('it was stopped')
      r.handle = service.spawn({ argv: [shell, '-ic', shellLine(r.run.command, r.mark)], cwd: r.run.cwd, graceMs: GRACE_MS,
        stdio: { stdin: 'ignore', stdout: { maxBytes: KEEP_BYTES }, stderr: { maxBytes: 4096 } } })
      log('the user runs the command of ' + id)
      timer = setTimeout(() => end(r, 'limit'), limitMs)
      outcome = await r.handle.done
    } catch (e) {
      error = e
    }
    clearTimeout(timer)
    // DSH is going down: the next start says that the result is not known.
    if (closing) return
    const { text, cut } = read(r)
    const code = outcome?.exitCode ?? undefined
    const result = { state: r.cause ?? (code === 0 ? 'worked' : 'failed'), ...(r.cause ? {} : code !== undefined ? { code } : outcome ? { signal: outcome.signal } : { error: String(error?.message ?? error) }),
      endedAt: now(), ms: Date.now() - r.started, ...outputTail(text), ...(cut ? { cut: true } : {}) }
    log('the command of ' + id + ' ' + (result.state === 'failed' && result.error ? 'could not start' : runWords({ ...r.run, ...result })) + ' after ' + Math.round(result.ms / 1000) + ' s')
    try {
      await mkdir(dir, { recursive: true, mode: 0o700 })
      await writeFile(file(id), text, { mode: 0o600 })
    } catch (e) {
      warn('the output of ' + id + ' was not kept: ' + (e?.code ?? e))
    }
    try {
      const thread = await updates.runEnd(id, r.run.id, result)
      active.delete(id)
      if (thread) await report(thread, sendsOutput(thread.run) ? endOf(text, AGENT_CHARS) : undefined, cut || text.length > AGENT_CHARS)
      await prune()
    } catch (e) {
      warn('the result of ' + id + ' was not handed over: ' + (e?.message ?? e))
    } finally {
      active.delete(id)
    }
  }

  function end(r, cause) {
    if (r.cause) return
    r.cause = cause
    r.handle?.terminate()
  }

  return {
    offer,
    start,
    stop(id, run) {
      const r = active.get(id)
      if (r?.run && r.run.id === run) end(r, 'stopped')
    },
    /** A thread as the page gets it: with its offer, and a running command's output so far. */
    async show(t) {
      // Another DSH on this home ran it and is gone.
      if (isLost(t)) for (const lost of await this.recover()) this.tell(lost)
      const r = active.get(t.id)
      const offered = await offer(t)
      const run = t.run?.state === 'running' && r?.run?.id === t.run.id ? { ...t.run, ms: r.started ? Date.now() - r.started : 0, ...outputTail(read(r).text) } : t.run
      return { ...t, ...(offered ? { offer: offered } : {}), ...(run ? { run } : {}) }
    },
    /** The whole kept output of a thread's last run. */
    async output(id) {
      const r = active.get(id)
      if (r?.run) return read(r).text
      updates.get(id)
      return readFile(file(id), 'utf8').catch(() => '')
    },
    /** Runs this DSH did not see the end of: their result is not known. Returns their threads. */
    async recover() {
      const out = []
      for (const t of updates.view().threads.filter(isLost)) {
        const thread = await updates.runEnd(t.id, t.run.id, { state: 'lost', endedAt: now() })
        if (!thread) continue
        await rm(file(t.id), { force: true })
        log('the command of ' + t.id + ' ' + runWords(thread.run))
        out.push(thread)
      }
      return out
    },
    /** Hand a lost run to its agent. */
    tell: (t) => report(t, undefined, false).catch((e) => warn('the result of ' + t.id + ' was not handed over: ' + (e?.message ?? e))),
    /** DSH or the plugin goes: end what runs. */
    dispose() {
      closing = true
      for (const r of active.values()) r.handle?.terminate()
    },
    isFolder: async (path) => Boolean(path) && Boolean((await stat(path).catch(() => undefined))?.isDirectory()),
  }
}
