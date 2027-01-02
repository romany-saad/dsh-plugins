# @rs-dsh/dsh-cockpit

A task board for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) sessions: the plan for work that takes several steps, from one change across a few files to an effort coordinated across many pull requests. The board is a tree of steps, each linked to its issue and PR, kept as a local file that you and your scripts can read.

![The Board tab's Tasks: the blue line "You have 3 items in your inbox", whole-board progress with a key of each state, a step marked orange with "asks you: U1", and a step that shows what you wrote and what you decided](https://raw.githubusercontent.com/romany-saad/dsh-plugins/main/packages/dsh-cockpit/docs/images/board-tab.png)

## What you get

- **Six board tools** for the agent: open a board, read it, add steps, update them, keep its Inbox, and map the project process. A seventh writes updates.
- **Updates**: short messages the agent writes for you when you are not following the chat. It asks for what only you can give, you answer with a click or a reply, and your words are kept on the step as a limit it works within.
- **HQ**, in the left sidebar: the updates and the open ideas of every board in one place, by project, the sessions that wait for your approval, and one switch to leave all sessions **unattended**.
- **An Inbox** for rough ideas noted for later, in a tab of its own, outside the steps until they are refined. The steps an idea becomes keep your words.
- **The `cockpit-refine` and `cockpit-process` skills**, which turn ideas into requirements and discover the project development process.
- **Per-project process map** in `.dsh/cockpit/process.yml`: ordered stages, exit checks, skills, and compact/expanded stage tracks on tasks.
- **The Board tab** in the web GUI's right sidebar: whole-board progress with a count of each state, separate sections for each top-level parent and its children, and a Standalone tasks section. Each parent has its own local progress. Each step shows its status mark, what blocks it, the question it waits on you for, what you decided, and links to its PR and issue; hover a mark for its status and a title for the step id. It uses DSH's own icons and status marks, in the light and dark themes. A **Graph** view draws the same steps as a diagram of parents and dependencies.
- **Strips** above the chat input: how far the board is and what is blocked, and what needs you.
- **A card per board tool call** in the chat.
- **A small reader** for scripts, with no DSH needed.

The panel and the strips do not change the board, and run a command only when you confirm it on an update. Your answers and the Inbox's buttons go to the agent, and the agent makes the change. In HQ, **Drop** marks an idea as dropped at once, and **Refine in new session** starts a session.

## Install

```sh
dsh plugin --profile <name> add @rs-dsh/dsh-cockpit@0.6.0-rc.14
```

If npm is not an option, install from git, pinned to the release tag: `dsh plugin --profile <name> add 'github:romany-saad/dsh-plugins#dsh-cockpit@0.6.0-rc.14&path:packages/dsh-cockpit'`.

The Board tab, the strip and the chat cards need a profile with `@deepseek-ai/dsh-web-app`, such as `web`.

It needs DSH 0.2.1-rc.2 or later, up to the DSH 0.3 line, and is tested with DSH 0.2.2-rc.5 and 0.3.0-rc.5.

## Configure

It works with no config. To change something, add a `dsh-cockpit` row to the profile's `cordis.patch.yml`, naming only what you change. Keep one such row: a row with the same id replaces the whole config, so put every setting you change in it. To link `#12` and `owner/repo#12` to GitHub:

```yaml
- id: dsh-cockpit
  name: '@rs-dsh/dsh-cockpit'
  config:
    links:
      issue: 'https://github.com/{repo}/issues/{number}'
      pr: 'https://github.com/{repo}/pull/{number}'
```

For `#12`, `{repo}` comes from the board's parent ticket. Without `links`, only full URLs become links.

- `tools: { enabled: false }` registers no board tools.
- `route: { enabled: false }` turns off the data the Board tab and the strip read; the tab then says the board is unavailable.
- `planning: { enabled: false }` stops asking agents to plan multi-step work on a board (see Use). They still keep a board current once one is open.
- `inbox: { refineSkill: 'grill-me' }` names the skill `/cockpit-refine` uses for the analysis when you name none (see Inbox). By default it uses its own checklist.
- `inbox: { sendOnClick: false }` makes the Inbox's **Refine**, **Refine all** and **Clear** buttons only fill the message box for you to send, instead of queueing the request for the agent.
- `replaces: { todo: false }` keeps DSH's built-in `todo_write` tool available alongside a bound board. By default it is hidden for the session while a board is bound; subagents always keep their own todo list.

### Drift

Drift is a step whose status no longer matches its work, such as a merged PR on a step that still says `waiting`. The plugin knows no tracker, so the check is a command you configure, `drift: { command: '...', cwd: '...' }`; it runs only when the agent asks for a drift check. What the command gets and must print is in the example and in DEVELOPING.md (linked below). In `mode: report` (the default) it only reports the differences, and the hub decides what to change; in `mode: apply` it sets the reported statuses itself. [`examples/board-drift-gh.sh`](examples/board-drift-gh.sh) is an example to copy: it reports steps whose PR `gh` says is merged.

## Use

Cockpit asks the agent to plan any work that takes several steps on a board, in place of DSH's todo list. Before it starts, the agent opens a board, or keeps using the one the session has, and adds the steps. A question or a one-step request gets no board. While a board is open, the agent keeps its steps and next actions current and checks its work before marking a step done. A subagent doesn't open its own board: it reports to the agent that gave it the task, which records the result.

This is guidance in the agent's instructions, not automatic tracking: check the board and correct it when needed. You can also ask for a board by name. Child sessions have separate bindings.

- **Open a board** with a key, such as `shop-883`, and optionally the parent ticket. The session stays bound to it, also after a resume.
- **Add steps**, each with what it is and its issue or PR. `parent` puts a step under another; `dependsOn` lists steps that come first, so a step shows as blocked until they are done or dropped. Both must name steps already on the board: the agent adds a step first, then links others to it.
- **Update a step** as the work moves: `next`, `now`, `waiting`, `done` or `dropped`, and a next action.
- **Wait** for someone: `waitingOn` names a person, role or system, such as `reviewer` or CI. A step waits on you only while an update asks you for something (see Updates); the agent cannot mark it as waiting on you without asking.

Process-map stages use `who: user` for your actions. Existing boards and process maps using the older `owner` value still work.

## Updates

The Board tab has three parts: **Tasks**, the steps; **Updates**, messages the agent writes for you to read later, without having followed the chat; and **Inbox**, your own ideas for later (see Inbox). Each update has an id, such as U5, that you and the agent can use to refer to it.

![The Updates list: a question with two quick replies, one marked suggested; a request to merge a PR with its command, a play button and Copy; and a piece of news with Got it](https://raw.githubusercontent.com/romany-saad/dsh-plugins/main/packages/dsh-cockpit/docs/images/updates.png)

- **An ask** needs something from you: a decision, a limit or an action. It has an orange border. Click a quick reply, write your own, or press **Resolve** when it is settled. A command has a **Copy** button and, where it can run from here, a play button (see Run a command).
- **News** needs nothing back. **Got it** closes it at once, without waking the agent. You can still reply.

The strip above the message box says what needs you, and opens it. On **Tasks**, the step that waits has an orange mark and **asks you: U5**, which opens the update.

![The strips above the message box: "Needs you" with the question, which opens Updates, and the board's progress with Board ›](https://raw.githubusercontent.com/romany-saad/dsh-plugins/main/packages/dsh-cockpit/docs/images/strip.png)

### After you answer

Your answer wakes the agent. **If it is working, your answer waits** and becomes its next turn, so it does not pull the agent away from what it is doing. The update then says **Queued**, and its step **U5 is queued**. Press **Send now** to put it into the running turn instead. The same goes for **Resolve** and for the result of a command you ran.

- Several answers are taken in order, one turn each. Another message in the same update goes along with the first.
- DSH lists them above the message box too. You can edit, send or remove them there, and the update follows. If you remove one, the agent does not get it: your words stay in the update, marked **Not sent**, and it waits for you again.
- **Stop** keeps the queue. It goes on with your next message in the chat, or with **Send now**.
- When DSH restarts, its queue is emptied. Such an answer is marked **Not sent** as well, so give it again.

Once the agent takes it, the update stays where it is and turns into a pane of blue glass, with **With the agent** in its header and a light in blue, green, yellow and red that travels slowly round its border; it keeps still when your system asks for less motion. It no longer counts as waiting for you. You can still add a reply. On **Tasks**, its step says **U5 is with the agent**. The agent decides whether it is settled:

- **Settled:** it closes the update with a one-line reason, and the update goes to **Resolved**, at the bottom. The step goes on.
- **Something is missing:** it replies there, and the update looks as before and waits for you again, in the same place. This is also how **Resolve** works: you say it is done, and the agent checks, for example that the PR is really merged.

![Three updates: the middle one has been answered and looks like blue glass, with "With the agent" where Resolve was, a blue, green, yellow and red light on its border and no quick replies; the ones above and below still wait for you, in orange](https://raw.githubusercontent.com/romany-saad/dsh-plugins/main/packages/dsh-cockpit/docs/images/updates-with-agent.png)

If the agent stops without doing either, or DSH restarts, the update waits for you again, with a note. If its conversation was archived or deleted, the update says so and offers **Close anyway**, which closes it without a check.

**Changed your mind?** Press **Reopen** on a resolved ask, or reply in it. Its step waits on you again, and your old answer comes off the step until the ask is settled again. A step that is already done or dropped stays so; the agent gets your message and decides what to do about it.

In the chat, your answers show as short cards, where the agent received them.

![The chat: "You marked U1 as resolved" on one line, and the reply to U3 as a card with its question](https://raw.githubusercontent.com/romany-saad/dsh-plugins/main/packages/dsh-cockpit/docs/images/chat-answers.png)

### Run a command

When an update asks you to run a command, press play on its card. Nothing runs yet: you first see the exact command, the folder it runs in, what it does in the agent's words, and what the agent will get.

![The confirmation: the command, its folder, what it does in the agent's words, and that the agent gets its output only if it fails, with Cancel and Run](https://raw.githubusercontent.com/romany-saad/dsh-plugins/main/packages/dsh-cockpit/docs/images/run-confirm.png)

- **Run** starts exactly what you see. If the agent has changed the command, the folder or what it gets since then, nothing runs and you are asked to look again. One run at a time; **Stop** ends it with everything it started.
- **The card shows the result** and the end of the output. The agent gets the command and its exit code in place of **Resolve**, checks that it did what was intended, and settles the update or replies. It gets the output only in the cases the confirmation names.
- **Several lines** stop at the first that fails.
- **A command that needs you while it runs**, for a password, a question, an editor or a sign-in, has only **Copy**, with the reason. So has one whose agent did not say what it does, as in updates from before this version.

![An update whose command failed: exit code 1, the end of the output, and "The agent also got the output"](https://raw.githubusercontent.com/romany-saad/dsh-plugins/main/packages/dsh-cockpit/docs/images/run-failed.png)

**Know this before you use it:**

- The command runs as you, without a sandbox, as in your own terminal: it can do all that you can do. Read the command itself. What it does is only the agent's word.
- **An agent that wants to can press this button.** No board tool can, and the agent is told not to. But an agent's shell runs as your user on your computer: it can find DSH's sign-in link in the log and use the page as you do, also from DSH's file sandbox. If you block some commands for your agents, block this way too.
- Passwords or tokens in an output are not hidden. The agent is told never to ask for an output that may hold any.

Limits:

- A run is ended after 30 minutes. A program that waits for an answer gets none, and some then go on with their default.
- The last 200 KB of an output are kept, without colours, until the update leaves the list. The agent gets at most the last 8,000 characters.
- If DSH restarts during a run, the card says **Result not known**. After a crash the command may still be running.
- Your shell's startup files are read, in bash or zsh, so programs are found as in your terminal. There is no play button on Windows.

### What you decided

When an ask of a step is settled, the answer that later work must respect stays on that step, in your own words: *You decided: "Show popular products when nothing is found" (U3: What should the search page show when a search finds nothing?)*. Every agent that works on the board gets the decisions of the steps in progress and next, as limits to work within, and is told not to ask again. The agent picks which of your messages to keep, and keeps your last one if it picks none, so a side question such as "What does this cost?" or a plain "Done" need not end up there. It can only pick: the text is always yours. If you resolved a question without answering it, the step says you left it to the agent.

### Unattended

Turn on **Unattended** at the top of the Board tab when you will not follow the chat. The agent then puts news, results and its questions in updates, does not stop to wait for you, and goes ahead with its own suggestion when that is easy to undo. When you ask something in the chat, you still get the answer there. The mode stays on until you turn it off.

### HQ

**HQ** in the left sidebar shows every board of every project, in two tabs: **Updates** and **Inbox**.

![HQ, the Updates tab: the projects with their two counts on the left, two sessions that wait for you on top, then each board's updates with links to its conversations](https://raw.githubusercontent.com/romany-saad/dsh-plugins/main/packages/dsh-cockpit/docs/images/hq.png)

- **Projects.** The list on the left has every project with its open updates and its open ideas. **Show all** shows all of them; pick one to see only its boards, in both tabs. A project is the git repository a session works in, and its worktrees count as the same project. The one with the latest update or idea is first; your own answers do not move it. On a narrow page the list is a menu.
- **Conversations.** Each board's line links to its conversations, the latest first. **+5** opens the rest.
- **Sessions that wait.** When a session waits for your approval, or for your answer to a question prompt, a line on top says so and opens it. It counts as needing you. An approval also waits when no DSH page is open, but not over a restart of DSH.
- **All sessions unattended** turns the mode on everywhere, after a short explanation. Turn it off and the sessions you had switched on one by one stay on.

On DSH 0.3, the number beside **HQ** counts the open updates and the sessions that wait; DSH 0.2 shows no number there.

The **Inbox** tab lists the ideas that are still open, also those on boards whose steps are all done.

![HQ, the Inbox tab: the open ideas of each board with Drop and Refine in new session, and a board with more conversations than fit on its line](https://raw.githubusercontent.com/romany-saad/dsh-plugins/main/packages/dsh-cockpit/docs/images/hq-inbox.png)

- **Refine in new session** opens a session in that project, on that board, and asks the agent to turn the idea into steps with you. The agent also gets a copy of the conversation the idea was noted in, or of the board's latest one for ideas from before 0.6.0, so it can see why it came up. It uses the model and the permissions you have set for new sessions. While that session exists, the button reads **Open refining session** and takes you back to it.
- **Drop** marks the idea as dropped, with **Undo** for 15 seconds.

### Limits

- Each reply or **Resolve** on an ask starts a turn of the agent, which uses your model's quota like any message. So does **Refine in new session**, and the copied conversation can take up to about a fifth of what the model can hold; DSH shortens a longer one.
- If the agent hands a check to a subagent and ends its turn, the update comes back to you with the note before the result is in.
- A reply you send while the agent is in the middle of a step shows in the chat as plain text, with its instructions to the agent, until the agent reads it.
- **Resolved** lists the 50 updates closed last, over all sessions. Older ones stay in the file.
- A turn sees up to 20 decisions of the open steps, each cut at 400 characters; the board has all of them.

## Keep this session free: `/cockpit-delegate`

Type `/cockpit-delegate` to make this session a coordinator for the rest of the conversation. It stops doing the work itself and hands every piece to a subagent, so it stays free: you can ask questions, steer and add work while the subagents run.

- Each piece of work goes to a subagent named after its job (`builder`, `researcher`, `docs`), with a complete brief, since a subagent does not see this conversation. The session notes on the board who works on which step, tells you in a line, and ends its turn instead of waiting.
- Long efforts stay with the same subagent: follow-ups ("now add the tests", "fix the review comments") go to it with `send_message`, so it keeps what it already knows. A new subagent starts only for a separate line of work.
- When a subagent reports, the session checks its work, updates the board and tells you what changed. Questions from subagents come to you; your answers go back to them.
- Follow them in the Board tab's **Agents** view.
- If DSH refuses a subagent (its depth or capacity limit, or a model that is not allowed), the session asks you before doing that piece itself.

Say "stop delegating" to go back to normal. The agent can also load the skill when you ask it to delegate everything.

## Inbox

When an idea comes up that isn't for now, say so in the chat: "item for later: dark mode for the strip", "todo next: …", "add to the inbox: …". The agent writes it to the board's **Inbox** as you said it and carries on with the current work. If the session has no board yet, the first item opens one, named after the session. You can also type an item into **Add item…** on the **Inbox** tab.

Inbox items aren't steps. They don't count in progress, nothing can depend on them, and nothing there waits for you, so the tab's count is grey. While items are open, a blue line on top of **Tasks** and **Updates** says how many, and opens the Inbox; so does "1 in inbox" on the strip. They become steps when you refine them.

![The Inbox tab: three open items with Refine, an item refined into step 9 with Clear, Refine all, and Add item…](https://raw.githubusercontent.com/romany-saad/dsh-plugins/main/packages/dsh-cockpit/docs/images/inbox-tab.png)

### Refining items into steps

Type `/cockpit-refine` to refine every open item, or `/cockpit-refine i3 i5` for some of them; **Refine** on an item does the same. [HQ](#hq) refines an idea in a new session instead. The `cockpit-refine` skill then:

1. reads the board and finds what each item relates to: a parent, steps it depends on or blocks, and anything that already covers it;
2. closes the gaps (goal, scope, acceptance, relations, risks), asking you only what it can't work out: in the chat, or in an update when you are away or the session is unattended;
3. proposes the steps the items become, in board terms, and waits for your yes;
4. writes them, each linked to the items it came from, so an item shows "refined → 12, 13".

The steps show what you wrote, word for word: *You wrote: "when nothing is found the page looks broken, show people something useful" (i1)*. Every agent that works on the board gets those words with the step. They stay after **Clear**, so an item that became a step can no longer be reworded or deleted while the step is there. An answer you give while refining is not kept separately: the agent writes it into the step's reason.

**Your own skill for the analysis.** `/cockpit-refine i3 using grill-me`, or `inbox.refineSkill` in the config, hands step 2 to another skill in your catalog, such as one that interviews you or writes specs. Cockpit stays in charge of the board: the other skill decides how to analyse and what to ask, and Cockpit decides what gets written and where. An item that needs research rather than your answers can go to a subagent, which returns its analysis; the session writes the steps.

On the Board tab, a refined or dropped item has **Clear**, which hides it from the tab and keeps it in the board file. An item that won't be done is dropped, with a note why.

![The strip above the message box: 0 of 2 done, 1 in inbox, and the blocked step](https://raw.githubusercontent.com/romany-saad/dsh-plugins/main/packages/dsh-cockpit/docs/images/inbox-strip.png)

### Progress

The strip above the message box shows progress across the whole board: one segment per leaf step (a step with no children), including standalone top-level steps. Parents are not counted again, so a completed group cannot hide a waiting step elsewhere on the board. Done and dropped are counted separately. The **Whole board** bar, the first card above the sections, uses the same counts as the strip, and both put their segments in the order the sections are drawn. It lines up with every parent's bar, and a key under it counts each state. A bar with too many steps for its width shows one run per state instead of its segments, so it still reads how much is done, moving, waiting and left. Below it, each top-level parent and its subtree occupy a separate bordered section; root steps without children appear under **Standalone tasks**. Each parent's local bar counts only its direct children, so its count can differ from the whole-board total. Above 24 leaf steps, the strip uses one continuous bar of those runs. On a desktop-width strip the bar is wider, growing with the number of steps up to a quarter of the strip.

![Whole-board progress: 3 of 4 done, including a waiting standalone step outside the completed parent](https://raw.githubusercontent.com/romany-saad/dsh-plugins/main/packages/dsh-cockpit/docs/images/strip-whole-board.png)

### Agents view

**Agents**, the third choice on the view switch, shows the agents working in this session: its subagents and the ones they started, each under its parent, with the same status dots, labels, tokens and time as DSH's subagent menu in the conversation header, and the model each one runs on with its effort, updating live.

![The Agents view three levels deep: lead with researcher and analyst under it and fact-checker under researcher, builder with drafter, and checker, each with its model and effort, 0 running · 7 in all](https://raw.githubusercontent.com/romany-saad/dsh-plugins/main/packages/dsh-cockpit/docs/images/board-agents.png)

- The line at the top counts the whole tree, for example **3 running · 6 in all**. **Running** shows only the ones running now, with any finished agent above one of them, dimmed, to keep the path to it; **All** shows every one.
- Every branch starts open. Fold one with its arrow, or every one with **Collapse all**.
- Click a row to open that subagent in the conversation pane. The arrow at the end of a row opens its conversation in a sidebar tab of its own, beside the board, so you can read it without leaving this one.
- The model line shows the model of the subagent's latest request and its reasoning effort, or the one it will use before its first request; it has none until DSH records one. The provider is in its tooltip.
- Subagents can start their own, and those theirs, as deep as DSH allows: **Plugins → Subagent → Maximum recursion depth**, 1 by default, so out of the box the tree is one level deep. Raise it to see deeper trees.

### The step menu

Right-click a step in the List or the Graph, a parent included, to copy what you need from it: its title, its id, its ready command, and the links to its PR and issue when it has them. From the keyboard, focus a step and press Shift+F10 or the menu key. The menu copies only; it changes nothing on the board.

![The step menu on a step with a PR and an issue: Copy title, Copy step id, Copy ready command, then Copy PR link and Copy issue link](https://raw.githubusercontent.com/romany-saad/dsh-plugins/main/packages/dsh-cockpit/docs/images/step-menu.png)

Copying works on HTTPS, on localhost and on a plain-HTTP address such as a server bound to a LAN or Tailscale IP. If the browser still refuses, the menu says so.

#### Add actions to the step menu

The menu is DSH's shared context menu, so another plugin can add its own actions without importing anything from cockpit. Register them for the target `dsh-cockpit.step`:

```js
ctx.effect(() => ctx.contextMenus.register({
  id: 'my-plugin.step',
  target: 'dsh-cockpit.step',
  order: 50, // cockpit's copy actions are 10
  resolve: (step) => [{ id: 'quote', label: 'Quote in message', run: () => quote(step.title) }],
}))
```

The plugin lists `@deepseek-ai/dsh-client-ui-context-menu` in `dsh.client.inject` and injects `contextMenus`. `resolve` gets the step as it was when the menu opened:

| Field | |
|---|---|
| `sessionId`, `boardKey` | The session and its board |
| `item` | The step id |
| `what`, `title` | What the step is, and its title as the board shows it (with its issue) |
| `status` | `next`, `now`, `waiting`, `done` or `dropped` |
| `parent` | The parent step's id, when it has one |
| `issue`, `pr`, `readyCommand` | As written on the step, when present |
| `issueUrl`, `prUrl` | Their links, when the board can build an `http(s)` one |
| `view` | `list` or `graph`: where it was opened |

The value is a fixed snapshot: re-read the board before acting on it. Actions can have icons, submenus, a shortcut hint and a danger style, as any DSH context menu action can.

### Graph view

**List | Graph** above the steps switches to a diagram of the board: each parent is a box holding its steps, with its status mark, title and count in its header, and each step is a box with its status mark. A step sits below the steps it depends on, with a dashed line between them. A parent's dependency on its own steps is implied by its box, so it gets no line. The diagram fits the tab's width, so it never scrolls sideways; a wide row of steps wraps. Point at a step, or tab to it, to dim everything but that step, the steps it depends on and the steps that depend on it. Click a step or a box to keep that highlight while you move away; click it again, click an empty spot or press Esc to clear it. While a step is lit, the dashes on its lines run from the step that comes first toward the one that waits (still, if your system asks for reduced motion). Double-click to open the list at that step; in the list, double-click a step to come back to the graph with it selected.

![The Board tab's graph view: each parent a box holding its steps, dependencies as dashed lines, the step that needs you outlined in orange, and the whole-board bar with its key above](https://raw.githubusercontent.com/romany-saad/dsh-plugins/main/packages/dsh-cockpit/docs/images/board-graph.png)

Each board tool call shows as a one-line card in the chat, under **Called tools**.

![Two board tool cards in the chat: open search-v2, and add docs with its status and dependency](https://raw.githubusercontent.com/romany-saad/dsh-plugins/main/packages/dsh-cockpit/docs/images/tool-cards.png)

## Reading a board from a script

```js
import { readBoard, boardTree } from '@rs-dsh/dsh-cockpit/reader'
const board = await readBoard('shop-883')
console.log(boardTree(board).tree)
```

`listBoards()` lists the keys. Boards are files in `$DSH_HOME/data/dsh-cockpit/boards/` (by default `~/.dsh/data/dsh-cockpit/boards/`).

## Links

- Design and decisions: [issue #1](https://github.com/romany-saad/dsh-plugins/issues/1)
- [CHANGELOG](CHANGELOG.md)
- Working on the plugin: [DEVELOPING.md](https://github.com/romany-saad/dsh-plugins/blob/main/packages/dsh-cockpit/DEVELOPING.md)
- License: [MIT](LICENSE)
