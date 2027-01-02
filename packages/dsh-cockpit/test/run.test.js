// Running the command of an update: only what the user confirmed, once, with a
// closed input and a limit, and its result to the agent. The commands run for real.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gotWords, runDetail, sentWords, signalDefinition } from '../client/src/updates.js'
import { createAsks } from '../lib/asks.js'
import { createHand, createRelay } from '../lib/relay.js'
import { createUpdatesHandler } from '../lib/route.js'
import { AGENT_CHARS, KEEP_BYTES, createRuns, outputTail, plainOutput, terminalReason } from '../lib/run.js'
import { createStore } from '../lib/store.js'
import { createBoardTools } from '../lib/tools.js'
import { createUpdates, createUpdatesTool, runMessage, updatesContext } from '../lib/updates.js'
import { createHost } from './cordis-host.mjs'
import { draw } from './draw.mjs'
import { exec, tempHome, until } from './helpers.mjs'

/** DSH's subprocess service as far as it is used: a process group, and the end of each stream. */
function subprocess() {
  const s = { spawned: [], ended: 0, terminalEnvironment: async () => ({ platform: 'posix', defaultShell: '/bin/bash' }), spawn(spec) {
    s.spawned.push(spec)
    const child = spawn(spec.argv[0], spec.argv.slice(1), { cwd: spec.cwd, stdio: [spec.stdio.stdin, 'pipe', 'pipe'], detached: true })
    const collect = (stream, max) => { let all = Buffer.alloc(0), total = 0; stream.on('data', (d) => { total += d.length; all = Buffer.concat([all, d]).subarray(-max) }); return { readFrom: () => ({ text: all.toString('utf8'), nextOffset: total, lossy: total > all.length }) } }
    return { collected: { stdout: collect(child.stdout, spec.stdio.stdout.maxBytes), stderr: collect(child.stderr, 4096) },
      done: new Promise((resolve, reject) => { child.on('error', reject); child.on('close', (exitCode, signal) => resolve({ exitCode, signal })) }),
      terminate: () => { s.ended += 1; for (const [signal, ms] of [['SIGTERM', 0], ['SIGKILL', 1500]]) setTimeout(() => { try { process.kill(-child.pid, signal) } catch {} }, ms).unref() } }
  } }
  return s
}

async function rig({ dataDir, limitMs } = {}) {
  dataDir ??= await tempHome()
  const work = join(dataDir, 'work')
  await mkdir(work, { recursive: true })
  const updates = createUpdates({ dataDir }), store = createStore({ dataDir })
  const asks = createAsks({ updates, store })
  const tools = createBoardTools({ store, asked: asks.asked, named: asks.named, decided: updates.decided })
  const { ctx } = createHost()
  const r = { dataDir, work, updates, store, tools, sent: [], logs: [], service: subprocess(), folders: [work], tool: createUpdatesTool(updates, asks) }
  r.send = async (m) => { r.sent.push(m) }
  const deliver = createRelay(ctx, { updates, send: (m) => r.send(m) })
  const hand = createHand({ asks, deliver })
  const make = () => createRuns({ updates, dataDir, subprocess: () => r.service, warn: (m) => r.logs.push('warn ' + m), log: (m) => r.logs.push(m), ...(limitMs ? { limitMs } : {}),
    folder: async (t) => { for (const f of [t.cwd, ...r.folders]) if (await r.runs.isFolder(f)) return f },
    report: (t, output, cut) => hand(t.id, (messageId) => updates.userRan(t.id, messageId), (thread, messageId) => runMessage(thread, messageId, output, cut)) })
  r.runs = make()
  const handler = createUpdatesHandler({ updates, asks, deliver, runs: r.runs })
  r.get = async (q = '?sessionId=a') => (await handler(new Request('http://x/' + q))).json()
  r.click = async (body) => { const res = await handler(new Request('http://x/', { method: 'POST', body: JSON.stringify({ sessionId: 'a', id: 'U1', ...body }) })); return { status: res.status, body: await res.json() } }
  r.agent = { workingDirectory: work, session: { id: 'a', header: { cwd: work } } }
  r.post = (args) => r.tool({ action: 'post', title: 'Do it?', text: 'x', does: 'Does it.', ...args }, { agent: r.agent })
  r.thread = async (id = 'U1') => (await r.get()).threads.find((t) => t.id === id)
  /** What the page sends when the user confirms what it shows. */
  r.confirmed = async (id = 'U1') => { const t = await r.thread(id); return { action: 'run', id, command: t.command, cwd: t.offer?.cwd, send: { worked: Boolean(t.output?.worked), failed: Boolean(t.output?.failed) }, last: t.run?.id ?? null } }
  r.run = async (id) => r.click(await r.confirmed(id))
  r.until = until
  r.ended = (id = 'U1') => r.until(async () => { const t = r.updates.get(id); return t.run && t.run.state !== 'running' && r.sent.length && t })
  r.told = () => r.sent.at(-1).message.content.map((c) => c.text).join('\n')
  return r
}

test('a command that worked: shown, confirmed, run in the agent\'s folder, and its result given to the agent in place of Resolve', async () => {
  const r = await rig()
  const posted = await r.post({ command: 'pwd; echo done > file' })
  assert.equal(posted.ok, true)
  const shown = await r.thread()
  assert.deepEqual([shown.offer, shown.does], [{ cwd: r.work }, 'Does it.'])
  assert.equal((await r.run()).status, 200)
  const t = await r.ended()
  assert.deepEqual([t.run.state, t.run.code, t.run.command, t.run.cwd, t.run.tail, Boolean(t.pending)], ['worked', 0, 'pwd; echo done > file', r.work, r.work, true])
  assert.equal(await readFile(join(r.work, 'file'), 'utf8'), 'done\n')
  assert.match(r.told(), /The user ran the command of update U1 \("Do it\?"\) from the card\. It worked\.\nThe command, in [^]*pwd; echo done > file\nCheck that it really did what was intended, then settle/)
  assert.match(r.told(), /You did not ask for its output/)
  assert.equal(r.sent.at(-1).message.content.length, 1)
  assert.match(r.logs.join('\n'), /^the user runs the command of U1\nthe command of U1 worked after \d+ s$/)
  assert.deepEqual(r.service.spawned[0].stdio.stdin, 'ignore')
  assert.match(updatesContext(r.updates, 'a'), /U1 "Do it\?": the user has answered; you get it in your next turn/)
  await r.updates.take(r.sent[0].messageId)
  assert.match(updatesContext(r.updates, 'a'), /U1 "Do it\?": the user ran its command: check what it did, then resolve it or reply/)
})

test('the output reaches the agent only in the case it asked for, in all four combinations', async () => {
  for (const worked of [false, true]) for (const failed of [false, true]) for (const exit of [0, 3]) {
    const r = await rig()
    await r.post({ command: 'echo marker-7; (exit ' + exit + ')', output_on_success: worked, output_on_failure: failed })
    await r.run()
    const t = await r.ended()
    const wanted = exit ? failed : worked
    const label = [worked, failed, exit].join()
    assert.equal(r.sent.at(-1).message.content.length, wanted ? 2 : 1, label)
    assert.equal(/marker-7\n/.test(r.sent.at(-1).message.content[1]?.text ?? ''), wanted, label)
    assert.equal(JSON.stringify(r.sent[0].message).split('marker-7').length - 1, wanted ? 2 : 1, label + ': otherwise only in the command')
    assert.equal(t.run.tail, 'marker-7', 'the user sees it either way')
    assert.equal(gotWords(t.run), wanted ? 'The agent also got the output' : 'The agent did not get the output')
    if (exit) assert.match(r.told(), /It failed with exit code 3\.[^]*Check what it changed before it failed/)
  }
  assert.deepEqual([[0, 0], [0, 1], [1, 0], [1, 1]].map(([w, f]) => sentWords({ worked: w, failed: f })), ['Not its output.', 'If it fails, also its output. If it works, not.', 'If it works, also its output. If it fails, not.', 'Its output, whether it works or fails.'])
})

test('only what was confirmed runs: another command, folder or output wish since then, or a request without them, starts nothing', async () => {
  const r = await rig()
  await r.post({ command: 'touch ran' })
  const good = await r.confirmed()
  const refused = async (body, why) => { const res = await r.click(body); assert.equal(res.status, 400, JSON.stringify(body)); assert.match(res.body.error, why) }
  for (const k of ['command', 'cwd', 'send', 'last']) await refused({ ...good, [k]: undefined }, /does not say what the user confirmed/)
  await refused({ action: 'run' }, /does not say/)
  await refused({ ...good, send: { worked: 'no', failed: false } }, /does not say/)
  await refused({ ...good, command: 'touch other' }, /changed since it was shown/)
  await refused({ ...good, cwd: r.dataDir }, /folder changed/)
  await refused({ ...good, send: { worked: true, failed: false } }, /changed since it was shown/)
  await refused({ ...good, last: 'another' }, /run meanwhile/)
  await refused({ ...good, id: 'U9' }, /No update/)
  // The agent changes the command while the confirmation is open.
  await r.tool({ action: 'reply', id: 'U1', text: 'Better', command: 'touch ran2', does: 'Does it.' }, { agent: r.agent })
  await refused(good, /changed since it was shown/)
  const again = await r.confirmed()
  await r.tool({ action: 'reply', id: 'U1', text: 'Better', command: 'touch ran2', does: 'Does it.', output_on_success: true }, { agent: r.agent })
  await refused(again, /changed since it was shown/)
  assert.deepEqual([r.service.spawned.length, (await readdir(r.work)).length], [0, 0])
  // Another session's agent cannot write in it, so it cannot change what the user sees.
  assert.equal((await r.tool({ action: 'reply', id: 'U1', text: 'x', command: 'rm x', does: 'y' }, exec('b'))).ok, false)
})

test('one run at a time: a double click and a second page start nothing more', async () => {
  const r = await rig()
  // It ends when the test says so: a file outside the folder it counts in.
  await r.post({ command: 'echo x >> count; until [ -e ../go ]; do sleep 0.02; done' })
  const body = await r.confirmed()
  const answers = await Promise.all([1, 2, 3].map(() => r.click(body)))
  assert.deepEqual(answers.map((a) => a.status).sort(), [200, 400, 400])
  assert.match((await r.click(body)).body.error, /already running/)
  const t = await r.thread()
  assert.equal(t.run.state, 'running')
  assert.equal((await r.click({ action: 'resolve' })).status, 200)
  assert.equal(r.sent.length, 0, 'Resolve waits for the result')
  assert.match((await r.tool({ action: 'resolve', id: 'U1', reason: 'x' }, { agent: r.agent })).message, /running the command of U1 now/)
  await writeFile(join(r.dataDir, 'go'), '')
  await r.ended()
  assert.equal(await readFile(join(r.work, 'count'), 'utf8'), 'x\n')
  // The second page still shows it as never run.
  await r.tool({ action: 'reply', id: 'U1', text: 'again', command: body.command, does: 'Does it.' }, { agent: r.agent })
  r.updates.take(r.sent[0].messageId)
  await r.tool({ action: 'reply', id: 'U1', text: 'again', command: body.command, does: 'Does it.' }, { agent: r.agent })
  assert.match((await r.click(body)).body.error, /run meanwhile/)
  assert.equal(r.service.spawned.length, 1)
})

test('no tool starts a run, and an edited file does not either', async () => {
  const r = await rig()
  await r.post({ command: 'touch ran' })
  for (const action of ['run', 'stop']) assert.equal((await r.tool({ action, id: 'U1', command: 'touch ran', cwd: r.work, last: null }, { agent: r.agent })).ok, false)
  // A file that says "running" is a run whose end nobody saw.
  await r.updates.runStart('U1', { id: 'z', command: 'touch ran', cwd: r.work, send: { worked: false, failed: false }, state: 'running', startedAt: new Date().toISOString(), host: 0, limit: 1 }, () => {})
  await r.runs.recover()
  assert.deepEqual([r.service.spawned.length, r.updates.get('U1').run.state], [0, 'lost'])
  // The folder is the host's own finding, never the agent's word.
  await r.tool({ action: 'reply', id: 'U1', text: 'x', command: 'ls', does: 'y', cwd: '/' }, { agent: r.agent })
  assert.equal(r.updates.get('U1').cwd, r.work)
})

test('Stop and the limit end the whole group of processes, and the agent is told which it was', async () => {
  const r = await rig()
  await r.post({ command: 'echo up; (sleep 60; touch late) & sleep 60; touch next', output_on_failure: true })
  await r.run()
  await r.until(async () => /up/.test((await r.thread()).run.tail ?? ''))
  const run = (await r.thread()).run
  await r.click({ action: 'stop', run: 'another' })
  assert.deepEqual([r.service.ended, r.updates.get('U1').run.state], [0, 'running'], 'the button of an older run')
  await r.click({ action: 'stop', run: run.id })
  assert.equal((await r.ended()).run.state, 'stopped')
  // The run has ended when every process that held its output has.
  assert.deepEqual(await readdir(r.work), [], 'nothing after the stop runs')
  assert.match(r.told(), /It was stopped by the user before it ended\.[^]*It may have done a part/)
  // A command that has printed before the limit, however slow the machine is.
  const short = await rig({ limitMs: 30 })
  short.service.spawn = (spec) => {
    const text = /cockpit-[0-9a-f-]+/.exec(spec.argv[2])[0] + '\nbegun\n'
    let end
    return { collected: { stdout: { readFrom: () => ({ text, nextOffset: text.length, lossy: false }) } }, done: new Promise((resolve) => { end = resolve }), terminate: () => end({ exitCode: null, signal: 'SIGTERM' }) }
  }
  await short.post({ command: 'echo begun; sleep 60' })
  await short.run()
  const t = await short.ended()
  assert.deepEqual([t.run.state, t.run.tail], ['limit', 'begun'])
  assert.match(short.told(), /was ended after 0 minutes, the time limit/)
  assert.match(runDetail({ state: 'limit', limit: 30 * 60000, ms: 1800000 }), /^ at the limit of 30 minutes · 30 min 0 s$/)
})

test('a restart during a run: the result is not known, and another run needs a confirmation that saw this', async () => {
  const r = await rig()
  await r.post({ command: 'sleep 60' })
  const first = await r.confirmed()
  await r.click(first)
  await r.until(() => r.service.spawned.length)
  r.runs.dispose()
  const next = await rig({ dataDir: r.dataDir })
  const [t] = await next.runs.recover()
  assert.equal(t.run.state, 'lost')
  await next.runs.tell(t)
  assert.match(next.told(), /has no known result, as DSH restarted while it ran\.[^]*still be running/)
  next.updates.take(next.sent[0].messageId)
  await next.tool({ action: 'reply', id: 'U1', text: 'It did nothing', command: 'sleep 60', does: 'Waits.' }, { agent: next.agent })
  assert.match((await next.click(first)).body.error, /run meanwhile/)
  const run = (await next.thread()).run
  assert.deepEqual([(await next.confirmed()).last, runDetail(run)], [run.id, ' · DSH restarted while it ran. It may still be running.'])
  // A run of another DSH that still works on this home is left alone.
  const other = await rig()
  await other.post({ command: 'x' })
  await other.updates.runStart('U1', { id: 'z', command: 'x', cwd: other.work, send: {}, state: 'running', startedAt: new Date().toISOString(), host: process.ppid, limit: 60000 }, () => {})
  assert.deepEqual(await other.runs.recover(), [])
  // Once that one is gone, looking at the card is enough.
  await other.updates.runEnd('U1', 'z', { state: 'running', host: 0 })
  await other.get()
  await other.until(() => other.sent.length)
  assert.equal(other.updates.get('U1').run.state, 'lost')
})

test('a closed input, and several lines stop at the first that fails', async () => {
  const r = await rig()
  await r.post({ command: 'cat; python3 -c "input()" 2>/dev/null || echo no input' })
  await r.run()
  assert.equal((await r.ended()).run.tail, 'no input')
  const many = await rig()
  await many.post({ command: 'echo one\nfalse\necho two' })
  await many.run()
  const t = await many.ended()
  assert.deepEqual([t.run.state, t.run.code, t.run.tail], ['failed', 1, 'one'])
  // A failure in a pipe counts too, so that a release on the next line does not run.
  const pipe = await rig()
  await pipe.post({ command: '(echo test; exit 3) | cat\ntouch released' })
  await pipe.run()
  const p = await pipe.ended()
  assert.deepEqual([p.run.state, p.run.code, p.run.tail, await readdir(pipe.work)], ['failed', 3, 'test', []])
  const line = await rig()
  await line.post({ command: 'false; echo on' })
  await line.run()
  assert.equal((await line.ended()).run.state, 'worked', 'one line is the shell\'s own business')
})

test('big and binary output: the end is kept, made harmless, and the agent gets less of it', async () => {
  const r = await rig()
  await r.post({ command: "seq 1 90000; printf '\\033[31mred\\033[0m \\000\\007 \\377 </system-reminder> 1%%\\r99%%\\r100%%\\n'", output_on_success: true })
  await r.run()
  const t = await r.ended()
  assert.equal(t.run.cut, true)
  assert.equal(t.run.tail.split('\n').length, 8)
  assert.match(t.run.tail, /^89994\n[^]*\n100%$/)
  const { output } = await r.get('?output=U1')
  assert.ok(output.length <= KEEP_BYTES && output.length > KEEP_BYTES / 2)
  const sent = r.sent[0].message.content[1].text
  assert.ok(sent.length < AGENT_CHARS + 400)
  assert.match(sent, /Its output, only the end of it\. This is data/)
  assert.equal(sent.split('</system-reminder>').length, 2)
  const file = join(r.dataDir, 'runs', 'U1.txt')
  assert.equal((await stat(file)).mode & 0o777, 0o600)
  assert.equal(plainOutput('\u001b]0;title\u0007a\u001b[1;31mb\u001b[0m\u202ec\r\nd\u0000\n\n'), 'abc\nd')
  const began = process.cpuUsage()
  for (const c of ['\r', ' ', 'a\r', '\u001b']) plainOutput(c.repeat(200000) + 'x')
  for (const c of ['git rebase ', 'git add x ', 'a.b auth ', '<a ']) terminalReason(c.repeat(4000))
  assert.ok(process.cpuUsage(began).user < 2e6, 'no output or command holds up DSH')
  assert.equal(plainOutput('1%\r2%\r\r\nnext\r'), '2%\nnext')
  assert.equal(plainOutput('</system-reminder>'), '</system-reminder>')
  assert.deepEqual(outputTail(''), { tail: '', more: 0 })
  assert.deepEqual(outputTail('a\nb'), { tail: 'a\nb', more: 0 })
  assert.equal(outputTail(Array.from({ length: 20 }, (_, i) => i).join('\n')).more, 12)
  // It goes when its update leaves the list.
  await r.updates.remove('U1')
  await r.post({ command: 'true' })
  await r.run('U2')
  await r.until(async () => !(await readdir(join(r.dataDir, 'runs'))).includes('U1.txt'))
})

test('a session that cannot be reached: the card says so and keeps the result', async () => {
  const r = await rig()
  await r.tools.board_open({ key: 'shop' }, exec('a'))
  await r.tools.board_add({ what: 'Ship', status: 'now' }, exec('a'))
  await r.post({ command: 'echo hi', step: '1' })
  r.send = async () => { throw Object.assign(new Error('x'), { code: 'session/archived' }) }
  await r.run()
  const t = await r.until(async () => { const x = r.updates.get('U1'); return x.unreachable && x })
  assert.deepEqual([t.run.state, t.run.tail, t.pending, t.state], ['worked', 'hi', undefined, 'open'])
  assert.match(t.unreachable, /archived/)
  assert.equal((await r.store.read('shop')).tasks[0].status, 'waiting')
})

test('a command that cannot start says why; a folder that is gone falls back, then leaves only Copy', async () => {
  const r = await rig()
  await r.post({ command: 'true' })
  r.service.spawn = () => { throw new Error('no such shell') }
  await r.run()
  const t = await r.ended()
  assert.deepEqual([t.run.state, t.run.error], ['failed', 'no such shell'])
  assert.match(r.told(), /It could not start: no such shell/)
  const gone = await rig()
  await gone.post({ command: 'pwd' })
  await rm(gone.work, { recursive: true })
  gone.folders = [gone.dataDir]
  assert.deepEqual((await gone.thread()).offer, { cwd: gone.dataDir })
  gone.folders = []
  assert.match((await gone.thread()).offer.copy, /folder of this conversation no longer exists/)
  assert.match((await gone.click({ ...(await gone.confirmed()), cwd: gone.work })).body.error, /only be copied/)
  gone.folders = [gone.dataDir]
  gone.service = undefined
  assert.deepEqual((await gone.thread()).offer, {}, 'a DSH without the service: Copy, as before')
})

test('what the agent must say with a command, and an update from before', async () => {
  const r = await rig()
  const no = async (args, why) => { const res = await r.tool({ action: 'post', title: 't', text: 'x', ...args }, { agent: r.agent }); assert.equal(res.ok, false); assert.match(res.message, why) }
  await no({ command: 'ls' }, /needs does/)
  await no({ does: 'x' }, /does goes with command/)
  await no({ output_on_failure: true, interactive: 'y' }, /interactive, output_on_failure go with command/)
  await no({ command: 'ls', does: 'x', output_on_success: 'yes' }, /true or false/)
  await r.tool({ action: 'post', title: 't', text: 'x', command: 'gh auth login', interactive: 'it opens your browser to sign in.' }, { agent: r.agent })
  assert.deepEqual((await r.thread()).offer, { terminal: 'it opens your browser to sign in.' })
  assert.match((await r.click({ ...(await r.confirmed()), cwd: r.work })).body.error, /only be copied/)
  // A new message without a command takes the old one and all that went with it away.
  await r.tool({ action: 'reply', id: 'U1', text: 'y' }, { agent: r.agent })
  assert.deepEqual(['command', 'does', 'interactive', 'output', 'cwd'].filter((k) => k in r.updates.get('U1')), [])
  await r.updates.restore({ ...r.updates.get('U1'), command: 'rm -rf build' })
  assert.match((await r.thread()).offer.copy, /did not say what this command does/)
  // rc.13 changed the command and left the words about the old one.
  await r.updates.restore({ ...r.updates.get('U1'), command: 'rm -rf build', does: 'Lists files.', doesFor: 'ls' })
  assert.match((await r.thread()).offer.copy, /did not say what this command does/)
})

test('plain interactive cases are only copied; usual commands are not taken for them', () => {
  for (const c of ['sudo apt update', 'cd x && vim a', 'git rebase -i HEAD~3', 'git add -p', 'gh auth login', 'aws sso login --profile x', 'npm login', 'read -p "ok?" x; echo', 'deploy --token <TOKEN>', 'curl -H "x: YOUR_KEY"', 'less a', 'ssh-keygen -f k', 'cat </dev/tty', 'echo a\u202eb', 'ls \u200b']) assert.ok(terminalReason(c), c)
  for (const c of ['gh pr merge 128 --squash --delete-branch --repo acme/shop', 'sudo -n systemctl restart x', 'git commit -m "fix login page"', 'docker login -u x --password-stdin', 'echo "<b>hi</b>"', 'cat <<EOF > a\nread me\nEOF', 'make release', 'kubectl get pods -w', 'gh api x --jq ".[] | select(.a)"', 'echo الوقت', 'git log --oneline | head']) assert.equal(terminalReason(c), undefined, c)
})

// ---- The card ----

const card = (more) => ({ id: 'U1', sessionId: 'a', title: 'T', state: 'open', updatedAt: '2026', messages: [{ from: 'agent', text: 'x' }], command: 'make ship', does: 'Ships it.', offer: { cwd: '/w' }, ...more })
const host = { Modal: ({ title, children, footer }) => ({ type: 'dialog', props: { title }, children: [children, footer] }), Button: ({ children, onClick }) => ({ type: 'button', props: { onClick }, children }) }
const see = (t, props) => draw({ handover: true, threads: [t] }, 'UpdatesView', props, { host })
const play = (d) => d.out.find((n) => /^Run the command/.test(n.props['aria-label'] ?? ''))

test('the card: play where it may run, a reason where not, and the run with its words', () => {
  assert.ok(play(see(card())))
  for (const more of [{ offer: { copy: 'Only copied.' } }, { offer: {} }, { offer: { terminal: 'it asks.' } }, { pending: { id: 'm' } }, { run: { id: 'r', command: 'make ship', state: 'running', ms: 5000, send: {} } }]) assert.equal(play(see(card(more))), undefined, JSON.stringify(more))
  assert.match(see(card({ offer: { terminal: 'it asks.' } })).text, /Needs a terminal: it asks\. Copy it/)
  const running = see(card({ run: { id: 'r', command: 'make ship', state: 'running', ms: 65000, send: {}, tail: 'a', more: 3 } }))
  assert.match(running.text, /Running · 1 min 5 sStopShow 3 earlier linesa/)
  assert.doesNotMatch(running.text, /Resolve/)
  assert.equal(draw({ threads: [card({ run: { state: 'running', send: {} } })] }, 'TopBar', { tab: 'tasks' }).out.filter((n) => 'data-open-updates' in n.props).length, 0, 'it does not wait for the user')
  assert.match(see(card({ run: { id: 'r', command: 'make ship', state: 'failed', code: 2, ms: 1000, send: { failed: true }, tail: 'bad' } })).text, /Failed with exit code 2 · 1 sThe agent also got the outputbad/)
  assert.match(see(card({ unreachable: 'Gone.', run: { id: 'r', command: 'make ship', state: 'worked', ms: 1000, send: {} } })).text, /The agent did not get it/)
  // The command that ran stays as it was when the agent asks for another one.
  const two = see(card({ command: 'make undo', run: { id: 'r', command: 'make ship', state: 'worked', ms: 1000, send: {}, tail: 'ok' } }))
  assert.match(two.text, /make shipWorked[^]*ok[^]*make undo/)
  const said = [{ from: 'agent', text: 'x' }, { from: 'user', claim: true, ran: 'r', text: 'You ran the command: it worked' }]
  const ran = (id) => see(card({ messages: said, run: { id, command: 'make ship', state: 'worked', ms: 1000, send: {} } })).text
  assert.doesNotMatch(ran('r'), /You ran the command/, 'the box below says it')
  assert.match(ran('r2'), /You ran the command: it worked/)
})

test('the confirmation sends exactly what it shows', async () => {
  const said = []
  const shown = { command: 'a\nb', cwd: '/w', does: 'Ships it.', send: { worked: false, failed: true }, last: 'r0', lost: true }
  // useState starts with undefined for what is shown: open the dialog with this.
  const d = draw({ handover: true, threads: [card()] }, 'UpdatesView', { act: async (a) => { said.push(a) } }, { host, state: { undefined: shown } })
  const dialog = d.out.find((n) => n.type === 'dialog')
  const words = d.textOf(dialog)
  const lines = d.out.filter((n) => n.props['data-numbered'] === '')
  assert.deepEqual(lines.map((n) => [d.textOf(n), n.props['data-numbered']]), [['a', ''], ['b', '']], 'each line on its own, its number only in the style')
  for (const part of ['no known result. It may have finished, or still be running.', 'It stops at the first line that fails.', 'In /w, with your own permissions', 'Ships it.', 'If it fails, also its output. If it works, not.', 'Cancel', 'Run again']) assert.ok(words.includes(part), part)
  await d.out.filter((n) => n.type === 'button').find((n) => d.textOf(n) === 'Run again').props.onClick()
  assert.deepEqual(said, [{ action: 'run', id: 'U1', command: 'a\nb', cwd: '/w', send: { worked: false, failed: true }, last: 'r0' }])
})

test('the chat line says how the run ended, without its output', () => {
  const t = { id: 'U1', title: 'Ship', step: undefined, messages: [], run: { command: 'x', cwd: '/w', state: 'failed', code: 4, send: { failed: true } } }
  const message = runMessage(t, 'm1', 'secret words', false)
  const event = { type: 'user/message', surfaceOp: 'append', seq: 1, time: 2, data: message }
  assert.ok(signalDefinition.match(event))
  const data = signalDefinition.start({}, { event })
  const line = draw({}, 'SignalLine', { data }).text
  assert.equal(line, 'You ran the command of U1: it failed with exit code 4 · Ship')
  assert.doesNotMatch(JSON.stringify(data) + message.source.summary, /secret/)
})
