// How a scheduled run tells the user things: through the updates of dsh-cockpit,
// when that plugin is there. Nothing here needs it: without its board_updates
// tool no conversation gets the text, and without its file no run waits.
import { readFile } from 'node:fs/promises'
import { dshHomePath } from '@deepseek-ai/dsh-home-paths'

const TOOL = 'board_updates'
export const CONTEXT = 'rs-dsh:automations-run'

/** What a workflow's conversation is told. fresh: the conversation is one run, so its prompt looks like a typed message. */
export function runText({ title, fresh }) {
  const name = String(title).replace(/[\s"]+/g, ' ').trim()
  return 'This conversation belongs to the scheduled workflow "' + name + '". ' +
    (fresh ? 'The schedule started it: the first message is the task, not something the user typed. ' : '') +
    'In a scheduled run nobody reads this chat. Tell the user what they need through updates (' + TOOL + '), also when unattended mode is off:\n' +
    '- Something they must decide or do: post an ask, with quick replies when it is a choice. Do not wait for the answer; it comes to you later.\n' +
    '- A result or a change worth knowing: post news (fyi: true).\n' +
    '- Nothing new: post nothing.\n' +
    'What the task itself says about reporting comes first: if it names a place, such as Slack or a file, report there, and post only what needs the user.\n' +
    (fresh ? '' : 'Before you post, look at your open threads: if one is about the same matter, reply there instead of opening another.\n') +
    'Begin the title with the name of the workflow.\n' +
    'If an answer asks for something you may not do here, such as changing files in a read-only workflow, do not try it or ask for approval here: say so in the thread, and what the user can do instead.\n' +
    'When the user types a message here themselves, answer it here.'
}

/** Adds the text to the conversations workflowOf knows: workflowOf(sessionId) returns { title, fresh } or undefined. */
export function registerRunContext(ctx, workflowOf) {
  ctx.inject(['tools', 'systemPrompt'], (c) => {
    // In DSH 0.3's program mode the registry names only run_code; the tools a program can call are in this section of the prompt.
    const inPrograms = new WeakSet()
    const text = ({ scope: agent }) => {
      const workflow = agent?.id === undefined ? undefined : workflowOf(agent.id)
      return workflow && (inPrograms.has(agent) || c.tools.get(TOOL, agent)) ? runText(workflow) : ''
    }
    c.systemPrompt.context({ name: CONTEXT, order: 127, interpolate: false, text })
    c.on('system-prompt/assemble', async (assembly, context, next) => {
      const agent = context?.scope
      if (agent?.id !== undefined && workflowOf(agent.id)) {
        const programs = assembly.sections.find((s) => s.name === 'tools:sdk')?.text ?? ''
        if (new RegExp('\\b' + TOOL + '\\b').test(programs)) inPrograms.add(agent)
        else inPrograms.delete(agent)
        // The contexts were put together before this was known.
        const own = assembly.contexts.find((entry) => entry.name === CONTEXT)
        if (own) own.text = text(context)
      }
      return next()
    })
  })
}

/**
 * The conversations with an update that waits for the user's answer, for the agent to take it, or for the result of a
 * command the user runs: archived, they could not take it any more. Undefined when dsh-cockpit's file is there and cannot be read: then nothing is known.
 */
export async function waitingSessions(file = dshHomePath('data', 'dsh-cockpit', 'updates.json')) {
  try {
    const data = JSON.parse(await readFile(file, 'utf8'))
    if (data?.format !== 'dsh-cockpit.updates' || data.version !== 1 || !Array.isArray(data.threads)) return undefined
    return new Set(data.threads.filter((t) => t?.state === 'open' && (!t.fyi || t.pending || t.run?.state === 'running')).map((t) => t.sessionId))
  } catch (error) {
    return error?.code === 'ENOENT' ? new Set() : undefined
  }
}
