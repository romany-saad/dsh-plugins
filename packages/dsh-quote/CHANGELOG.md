# Changelog

## 0.3.5

- **Works on DSH 0.3.0 as well as 0.2.2.** Tested with DSH 0.2.2-rc.5 and 0.3.0-rc.4. Before, DSH 0.3 refused to load it. `engines.dsh` is now `>=0.2.1-rc.2 <0.4.0-0`. You see no change: the screens are the same as before.

## 0.3.4

- **Works with DSH 0.2.2-rc.1.** DSH 0.2.2 adds its own quoting (a **Quote text** button that inserts a Markdown blockquote), which took the name dsh-quote used for its sent-message cards, so the plugin failed to start (`web boot: 1 entry did not activate`). It now uses its own name. Both buttons work side by side, and quotes you sent before still show as cards.

## 0.3.3

- **Declares the DSH versions it supports.** `engines.dsh` is `>=0.2.1-rc.2 <0.3.0-0`, the DSH 0.2 line it is tested with. DSH checks it before installing, and plugin markets show it as the version's compatibility. Nothing else changes.

## 0.3.2

- **An icon.** DSH's Plugins page now shows the plugin's own icon instead of the default artwork, in the light and dark themes. Nothing else changes.

## 0.3.1

- Chip labels and previews use the shared rs-dsh core's text helper. No change you can see.

## 0.3.0

- **Quoted passages stay highlighted.** After you add a quote, its passage in the conversation keeps a light highlight until you send the message, or until you delete or remove the quote's chip.

## 0.2.1

- **Chinese wording** reviewed: keyboard hints and messages follow DSH's own terms and punctuation.
- From dsh-core 0.1.1: the note box takes focus when it opens, and the selected passage stays highlighted while you type.

## 0.2.0

- **Built on the rs-dsh core.** **Quote** now sits in the one selection toolbar it shares with the other rs-dsh plugins, such as **Comment** from dsh-threads. Installing dsh-quote also installs `@rs-dsh/dsh-core`.
- **DSH's own look.** The note box, the edit box and the chip's hover card use DSH's components and theme: its text box, buttons and menu surface.
- **Chips keep their order** with other rs-dsh chips: a quote added after a comment thread goes below it.

## 0.1.0

The first release.

- **Quote from the conversation.** Select text in a Web conversation and press **Quote**. A box opens for an optional note: Enter adds the quote, with or without a note; Shift+Enter breaks the line; Esc cancels.
- **Quotes are composer chips.** Each quote goes into its own conversation's composer as an atomic chip, stacked one per line above your question. Send works with only quotes in the draft, a reload keeps them, and `@file` and `@session` chips are left as they are.
- **Hover and edit.** Hovering a chip shows the full passage and note. Clicking it opens the box to edit the note, remove the quote, or cancel.
- **What the model receives.** At send time each chip becomes a `<quote>` block, with a `<note>` when there is one. If that fails, the send is blocked and the draft is kept.
- **Sent messages.** Your sent message shows the quotes as cards: three lines of the passage, expandable with a click, and the note under it.
- **Requires** DSH 0.2.1-rc.2 or later and a profile with the web GUI.
