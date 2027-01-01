# Grok Interface developer and bot reference

This file is the full technical reference: setup, commands, the Chief of Staff routine, data paths, feature behavior, and the data model. The short overview for people is [README.md](README.md). Copy [BOT_INSTRUCTIONS.md](BOT_INSTRUCTIONS.md) into the bot's instructions; that file is the copy-paste contract and stays the source for webhook and inbox formats.

# grok-interface

Desktop app for managing Grok Bot conversations. A front end that organizes conversation threads into a queue with open decisions at the top, talking to Chief of Staff (routine `grok-interface-inbox`).

**Setting up the bot?** Copy [BOT_INSTRUCTIONS.md](BOT_INSTRUCTIONS.md) into its instructions: webhook setup, the events it receives, the inbox reply format, formatting rules, file statuses, and to-dos and follow-ups.

## What it does

- Two-pane layout: thread queue on the left, conversation on the right. Drag the line on the Conversations list's right edge to resize it (240–1400 px); the default stays 300 px. The width is saved in localStorage (`grok-chats-list-width`), and double-clicking the line resets it. Long thread titles truncate with an ellipsis.
- Right-click a conversation in the left panel for "Mark as unread" / "Mark as read", then "Pin Conversation" (or "Unpin Conversation" if it is already pinned). Pinned conversations show in a "Pinned" section above "Needs attention", and only there, with the same unread, needs-attention, waiting, and file badges. Unpinning returns the conversation to its normal place. Pins are saved on the thread in `store.json` (`pinned: true`) and survive restarts, inbox replies, sync, and renames. Within Pinned, threads use the same order as the rest of the list.
- Threads with "Not addressed" messages appear first under "Needs attention". A pink badge is the number of those messages in the thread. A darker-blue badge with a document icon, to its right, is the number of unfinished tickets (see "See files" below). A thread with only unfinished tickets stays under "Other threads", still showing the blue badge. Opening the thread doesn't clear either badge
- "Not addressed" bot messages show an amber pill and their own bubble colors, and count once each toward the pink badges (thread badge, the Chats tab count on the left rail, Dock badge). The Conversations header no longer shows that count. Unfinished tickets are not included in those counts. A message is not addressed when either:
  - Automatically: it's an open decision (until answered), or it asks you something (`needs_reply`, or a line ending in `?` outside code) and you haven't sent a message later in that thread. Your next message in the thread addresses it; nothing is written to the message for this
  - Manually: you chose "Mark not addressed" (hover bar next to Reply, or right-click). It stays until you choose "Mark addressed", even after you reply
  - "Mark addressed" also works on automatic ones: it's saved on the message (`markedAddressed`) and the automatic rules stop applying to it. Marking it not addressed again clears that. A message that is both automatic and manual counts once
- Between the sidebar and the conversation, a "Not addressed" panel lists a card for each not addressed message in the open thread, oldest first; other threads' messages never show there. A card is the sender and time above a bubble with the message's first lines, in the same colors, shape and font as the message's bubble. Click a card to jump to and highlight the message; right-click it for Reply or Mark addressed. A card that becomes addressed (marked from the panel or the message, or by your reply) stays for 5 seconds, dimmed with a ✓, then fades out; flagging it again within those 5 seconds keeps it. The toggle at its top left collapses the panel to a narrow rail: the toggle at the top and the title with the open count, reading bottom to top; the collapsed state is saved in localStorage
- When a bot message's top-level list items (numbered or bulleted) ask something, a card under the message gives each such item one answer box, numbered as the list renders (so a list starting at 4 is 4, 5, …). An item asks something when it has a `?` anywhere (its nested bullets included, ignoring code and link URLs), two or more lettered option lines (`A)`, `A.`, `(a)`, upper or lower case), or a first line ending in `:` followed by at least one option; a plain `Done.` item or a colon-ended intro without options doesn't. The box is headed by the item's question sentences (shortened when long), or by its first line without the colon when it only offers options. An item with two or more lettered options is multiple choice instead of a text box: one button per option (letter and text, the same look as decision cards), single select (clicking another changes the pick), plus an optional "Other…" field for a custom answer; picking doesn't send, the item's Send or Send all does, as one line like `**6.** B, Email and SMS` or `**6.** Other: …`. A message can mix both kinds, with its own Send, plus "Send all". After the numbered questions the card has an unnumbered **Other Comments** box with its own Send; Send all includes any non-empty Other Comments text. The `N OPEN QUESTIONS` count is the questions only. A bulleted list right after a numbered item, even unindented, counts as part of that item. Numbered sections count as items too: a paragraph opening with bold `**4. Title**`, or a heading `### 4. Title`, together with the paragraphs and bullet lists after it up to the next numbered section, ordered list or heading, is one box numbered by its own number (its bullets don't get boxes of their own). When the section has a body and a title of 80 characters or less, a short or generic question (under 50 characters, or starting "Which", "What should", "How should", "Want me to", "Should we", "Do you want") that doesn't already contain the title is headed `Title — question`, like `4. The sample lock gap — Which do you want?`. An item or section with no `?` and no lettered options still asks something when a sentence (outside inline code) is a clear indirect question: "the question is whether/if/what/which/how/when/where/who", "open question:", "needs your call/decision/input/sign-off:", "waiting on your call/decision/input:", "let me know / tell me whether/if/which/what/how", or "please confirm/decide/pick/choose whether/if/which/what"; that sentence is the question. Plain `If …` prose and status lines ("Done.", "Okay, the drafts stay unfiled.") don't count. Every other top-level paragraph that asks something the same way (a `?`, lettered options or an indirect-question cue), like a closing "Want me to save it to Linear?" or the `?` paragraphs under a bold **Still open**, gets a box where it appears, with or without a list, headed by its question sentences (it errs toward too many boxes, since any can be skipped). Statement paragraphs, headings and a `?` only in code or a link URL don't. A message with only such paragraphs numbers them 1, 2, 3, …; with list or section questions, the paragraphs are numbered on from the highest list or section number (a bullet question `1` then the paragraph `2`). Their keys are `p1`, `p2`, …: those after the last list or section question first, then any earlier ones, so answers saved before earlier paragraphs counted still match. Enter moves to the next box (from the last box, to Send all); Shift+Enter adds a line and continues a list like the composer. Sending posts one message as you in that thread, as a reply to the bot message, reading `Answers to your questions:` followed by a bold `**4.** <question>` label (bold, so markdown can't renumber it to 1, 2, 3) and your answer for each. Answered questions collapse to a ✓ with your answer; the rest stay open. The card shows while it has open boxes and the message still needs addressing: until you send a normal message later in that thread or mark it addressed, or while it's manually flagged "Not addressed" (flagging an old message brings its card back). Answers sent from the boxes don't count as a later message, so the other questions stay open; once every box is answered (any mix of single Sends and Send all) the card is gone and the message is addressed, which also clears a manual "Not addressed" flag on it. A message with a card is automatically "Not addressed" while its card shows because of open boxes with no later reply, so answering every box (or a normal reply) addresses it. While the card shows, it counts 1 per open box toward needs attention instead of 1 for the message; once hidden, it counts 1 only if it's still not addressed (manually flagged). While boxes are open, the message counts only its boxes (being "Not addressed" or a question adds nothing); once all are answered, it counts 1 if it's still flagged "Not addressed". Unsent box text and picks are saved as you type (localStorage `grok-question-drafts`, by message id and question), so they survive switching threads, a reload and a restart; a question's Send clears only its own, Send all clears every one it sent, and drafts for messages no longer in the store are dropped at launch. A decision card's Other box is saved the same way, until the decision is answered.
- Slack (and other outgoing) drafts the bot writes as a `slack-draft` block show as a draft card with Send, Edit and Discard; see [Draft cards](#draft-cards-slack-and-other-outgoing-messages)
- Slack user tags `<@U0FAKE123>` and `<@U0FAKE123|label>` in message text, draft cards, and sent Slack drafts show as an `@Name` pill when `slack-users.json` has that id. A tag with `|label` uses the label when the id is unknown. Any other unknown id shows a muted `@unknown user (U0FA…)` pill; click it and type the name. Right-click a known pill for Rename…. Saving writes `slack-users.json` and every pill for that id updates. Send, Edit, and Share edit still use the raw tags.
- Click a thread to view its messages; click the title at the top of the thread to rename it. A long thread paints its newest 30 messages right away and adds the older ones above, 25 per frame, keeping what you're reading in place if you scrolled up meanwhile (`renderer/src/data/renderWindow.ts`). Cmd+F, a search result and a jump to an older message render them all first. Opening a read thread changes nothing in `store.json`, so it doesn't resave it. When the chat is scrolled away from the top, a round up-arrow at the top of the message list jumps back to the top; the matching down-arrow at the bottom jumps to the latest. Both hide when you're already at that end. The same buttons work in the To-do and Follow-ups chats.
- Delete a discussion that has no messages with the × on its sidebar row or the Delete button in its header; threads with messages can't be deleted
- Create new discussions with the "New discussion" button
- Composer: Enter sends, Shift+Enter adds a new line. On a numbered line like `1. Yes`, Shift+Enter starts the next item (`2. `) with the same indent; Shift+Enter on an empty item ends the list
- The composer grows with its text up to 6 lines, then scrolls, always keeping the caret line in view. Drag the grip on its top edge to give it a fixed height instead (one line up to 70% of the window; the text scrolls inside it). The height is remembered across restarts, and double-clicking the grip goes back to growing with the text. If the thread was scrolled to the bottom, it stays there as the composer changes size.
- Reply to an earlier message with the Reply button that appears on hover, or by right-clicking the message. A quote chip shows above the composer (× or Escape cancels). The sent message shows the quote; click it to jump to and highlight the original
- Right-click a chat message for Reply, then `bro`. `bro` sends a reply to that message with text `/bro` at once, with the same reply quote rules as a normal reply, and leaves the composer draft alone. Right-click any link for "Copy link" (its URL). On a ticket or PR file name it copies the proposed file's absolute path. Right-clicking with text selected offers Copy, and text boxes get Cut, Copy and Paste. Message, panel and file-name menus keep their own items and add these on top.
- The search box at the top of the sidebar (Cmd+K; Ctrl on other systems) searches message text, not linked files. While you type, results replace the thread list, grouped by thread, newest first, each a short snippet with the match highlighted; at most 50 are shown. Click one to open its thread, scroll to the message and flash it. Matching is case-insensitive substring, except that a ticket ID like `ROWS-4661` only matches that whole ID (not `ROWS-46610`). Esc clears the box, and Esc again leaves it. Copied history in forks isn't searched twice; the original thread's messages are
- Cmd+F (Ctrl+F) opens a find bar at the top of the open thread that searches its message text, like a browser's: matches are highlighted in place, case-insensitive by default, with the current one in a stronger color and scrolled into view. The counter reads "3 of 12" or "No results". Enter / Shift+Enter or the arrows go to the next / previous match, wrapping at the ends; Cmd+F again selects the text. Esc or switching threads closes it and clears the highlights. Author names, times and buttons aren't searched. While the drawer's Markdown view or Monaco handles Cmd+F, they keep it
- A narrow tab rail on the far left switches between To-dos, Chats and Follow-ups. Click a tab, or press Cmd+1, Cmd+2 or Cmd+3. The last tab is remembered across restarts; first run opens Chats. Tabs are listed in `renderer/src/data/tabs.ts`. Each tab shows a pink count when it has something waiting: Chats uses the not-addressed total; To-dos and Follow-ups count not-addressed messages in that tab's AI chat, plus unread replies there that aren't already counted. Opening the tab clears the unread part. The count is hidden at 0.
- Cmd+B (Ctrl+B) sends `/bro` in the open chat thread right away, including the To-do and Follow-up chats, without changing the composer draft. It does nothing while focus is inside the Markdown drawer, where Cmd+B stays bold. Cmd+T (Ctrl+T) starts a new discussion and focuses its composer. Cmd+Shift+T adds the focused or hovered chat message as a to-do (see To-dos). Cmd+Shift+C focuses the To-dos tab's chat composer (the Follow-ups chat's on that tab). Cmd+Shift+D collapses or expands Detail on the To-dos and Follow-ups tabs. Cmd+Shift+V does the same as Cmd+T and puts the clipboard text in the composer (trailing whitespace trimmed) followed by a new line, with the caret on that line so you can type your question; it never sends, and with no text on the clipboard it's just Cmd+T. Cmd+[ reopens the last file you opened in the drawer, remembered across restarts; it does nothing if that file is already open, was never opened, or is gone. Cmd+] closes the drawer, saving first like Esc. All three work from the composer and from inside the drawer's editors, where they win over the diff editor's indent/outdent keys.
- Right-click any message in Chats and pick "Fork thread" to start a new thread, "<title> (fork)", with the whole conversation up to and including that message. In the To-do and Follow-up chats the same menu item is "Start a new chat" and copies only that one message (see To-dos and Follow-ups). The copied messages show dimmed and read-only above a "Forked from <title>" divider whose title opens the original, which is left as it was. A fork is a new thread to Chief of Staff, so your first message there is sent with the copied history. Your message comes first, so a size cap can't cut it off. The payload also has `forked_from: { thread_id, title }`. If the copied history is at most 4,000 characters, it follows your message (`---`, then `Context: forked from the thread "…"; prior conversation:`, one `Noah:` or `Chief of Staff:` turn each). If it's longer, the full history is written to `<userData>/attachments/fork-<threadId>.md` (never truncated), the payload has `fork_context_file` with that absolute path, and one line after your message points at the file. Later messages are sent as usual. If that first send fails, the next send or the retry carries the history instead
- Messages you send (typed, or a clicked decision option) are POSTed to Chief of Staff; failed sends turn red with "Not sent · Retry · Copy"
- Bot replies arrive through a local inbox folder and show up live
- Each thread keeps its own unsent composer text (shown as "Draft" in the sidebar); drafts survive restarts and clear when sent. They're kept in the app's localStorage, not `store.json`, and are never sent to Chief of Staff
- An hourglass on a thread row means your last message was sent and the bot hasn't replied yet
- Message text is rendered as Markdown (links, bold, italics, code, lists); raw HTML is dropped. Only http, https and mailto links are clickable, and they open in your default browser, never inside the app
- Fenced code blocks in messages and Slack draft cards have a small copy icon in their top-right corner (it stays there while a long line scrolls sideways). Clicking it copies the block's text, without the closing newline, and shows a checkmark for 1.5 seconds; inline code has none
- Ticket and PR file names in messages (dashed underline with a file icon) open in a Markdown drawer on the right, with "Open in Cursor" in its header. Right-click a file name for "Open diff in Cursor"; see [Markdown drawer](#markdown-drawer) and [Opening proposed files in Cursor](#opening-proposed-files-in-cursor)
- "See files ▾" at the top right of a thread's header (shown once the thread links any file) opens the header downward into a list of every file the thread's own messages link to (not a fork's copied history), once each and newest first (newer messages above older ones, a message's files in its own order, a file placed by its latest mention; files known only from a saved status follow, latest status first): Plans first, then Tickets (ticket rewrites, new tickets, PR bodies), each heading only when it has files. A bare plan name shows only once it's found on disk, like its link. Rows open the file like its link in a message (drawer, `diff` chip, red when missing). Each ticket has a status pill, Draft until set (Waiting, Ready, Filed, Dropped), with its Linear key beside it when Chief of Staff sent one; click the pill to pick another status, saved on the thread in `store.json`. Chief of Staff sets them with `file_statuses` on a reply (see [Receiving replies](#receiving-replies-inbox)). The list scrolls past about 320px so the chat stays in view. While any ticket in the list is unfinished (Draft, Waiting, Ready, or no status yet; Filed and Dropped are done), "See files" shows the same darker-blue document badge and count as the sidebar. Plans and other files don't count
- Ticket review approval: the Markdown drawer's header has **Approve** for a Markdown file. It approves the file exactly as it is on disk (unsaved edits are saved first) and moves a Draft or Waiting status pill in that thread to Ready (Ready, Filed and Dropped stay). An approved file shows a green **✓ Approved** pill (hover for when; click it, then Revoke, to remove the approval). Once the file's bytes on disk differ from what was approved (edited by Chief of Staff or by you, or removed), the approval drops to an amber **Changed since approval** with **Diff since approved** (the drawer's diff view, Approved snapshot on the left and Current on the right, folded to only the changed lines) and **Re-approve**. Editing the file back to the approved bytes makes it approved again. "See files" shows the same state beside each file's status pill: a subtle **✓ Approved**, or an amber **Changed** that opens Diff since approved. States are re-checked when "See files" opens or its files change, when a file opens or saves in the drawer (or changes on disk while open), when an inbox reply arrives, and when the window regains focus
- FYI messages automatically mark as read when you open their thread
- Unread threads (a bot reply or FYI you haven't seen, or marked unread) show a bold title and a blue dot ("Unread reply"). A reply that lands in the thread you have open, with the window focused, is read straight away; otherwise opening the thread (or coming back to the window on it) reads it. A thread that needs your input shows its pink count badge ("Needs your input") and, when tickets are unfinished, the darker-blue document badge beside it; the unread blue dot appears once the pink count is gone if something is still unread. The dock badge counts only not-addressed messages, not unfinished tickets or unread replies. Right-click a thread row for "Mark as unread" or "Mark as read", then "Pin Conversation" or "Unpin Conversation". Marking the open thread unread keeps it unread until you click into it or come back to it from another thread. Unread doesn't count toward needs attention or the badges
- Dock/taskbar badge shows the total of not-addressed messages
- The "Aa" button in the sidebar header sets message colors: bot text and bubble, your text and bubble, and the text and bubble of messages marked "Not addressed" (light red with dark text by default; it replaces the bot colors while a message is flagged). Each has its own reset, and each text-on-bubble pair shows its WCAG contrast ratio. Colors are saved in the app's localStorage
- The same popover has a "Chat width" slider (20–100% of the screen's usable width, default 70%) that centers the messages and composer in a column of that width. On a window narrower than that, the column fills the conversation pane with its normal padding instead of shrinking; it follows the display the window is on. The column never gets narrower than 320px unless the pane is. It has its own reset and is saved in localStorage

## Run it locally

Install dependencies:

```bash
npm run setup
```

Start the app (starts Vite dev server + Electron):

```bash
npm run dev
```

The Vite dev server will start on port 5173, then Electron will launch once the server is ready.

**Troubleshooting:** If you see "Port 5173 is already in use", another process is holding that port. Find and stop it:

```bash
lsof -i :5173
# Kill the process using that port, then try npm run dev again
```

Or run just the renderer in a browser (sample data in memory, no saving, sending or inbox):

```bash
npm run dev:renderer
```

Then open http://127.0.0.1:5173

### macOS conveniences

- **Menu bar name.** When run from source, macOS takes the app name from Electron's own `Info.plist`, so the menu bar shows "Electron". `scripts/rename-electron.js` renames it to "Grok Interface" (and re-signs the bundle). It runs automatically after `npm ci --prefix electron` and `npm run setup`, is safe to rerun (`node scripts/rename-electron.js`), and does nothing on other systems. If the menu still says "Electron", quit the app and start it again.
- **Spotlight launcher.** `npm run install-launcher` creates `Grok Interface.app` in `/Applications` (or `~/Applications` if that isn't writable). Type "Grok Interface" in Spotlight to start `npm run dev` in this repo in the background; the output goes to `~/Library/Logs/Grok Interface/dev.log`, and quitting the app stops the dev server. The launcher is a regular app with Electron's icon that exits as soon as it has started the dev server, so every later open runs it again. If the app is already running (from the launcher or a terminal), opening the launcher only brings the window forward, restoring it if it's minimized; other processes on port 5173 don't count. Electron also holds a single-instance lock per data folder, so a second copy started any other way focuses the existing window and quits. The repo path and your `PATH` are recorded at install time, so rerun `npm run install-launcher` after moving the repo or changing Node versions. Rerunning it upgrades the app in place at the same path.
- **Logi Options+ shortcut.** Use the **Open application** action (a button's action, or a Smart Action step: Application → Open) and pick `Grok Interface.app`. If it isn't in Logi's list, use **Add application** and choose `/Applications/Grok Interface.app`. Each press opens the launcher, which starts the app or brings its window forward. Don't use **Bring to foreground**: it only raises an app that is already running under the chosen app's bundle id (`local.grok-interface.launcher`), and the launcher is never that app. The window belongs to the dev Electron in `electron/node_modules`, and the launcher exits right away, so Logi reports "Application not found".

## Development

Type checking:

```bash
npm run typecheck
```

Build the renderer:

```bash
npm run build:renderer
```

## Project structure

```
electron/           Electron main process
  main.js           Window, dock badge, store, config, webhook POST, inbox watcher, open in Cursor, Markdown drawer read/save
  diffTargets.js    File-name validation and paths for opening proposed files in Cursor
  attachments.js    Attachment checks: file type by bytes, allowed folders, inbox attachments
  approvals.js      Ticket approvals: approvals.json, approved snapshots, SHA-256 check against disk
  preload.js        window.grok bridge
renderer/           React + Vite renderer
  src/
    data/           types.ts (data model), store.ts (sample data and helpers)
    components/     ThreadList, ThreadView, SettingsPanel, MarkdownDrawer, DraftCard
    App.tsx         Main app component
```

## Where data lives

Everything lives in the app's userData folder. On macOS that is `~/Library/Application Support/Grok Interface/`. Nothing here is in the repo.

| File | Purpose |
| --- | --- |
| `store.json` | Threads and messages |
| `slack-users.json` | Slack user id to display name, as `{ "U0FAKE123": { "name": "Alex Example", "source": "app" } }`. `source` is `app` when Noah named the person in the app, `bot` when a reply's `slack_users` supplied it. A plain string value is read as a name Noah set. The renderer only sees the names |
| `todos.json` | To-dos, as `{ "updated_at": "...", "items": [...], "received": [...] }`; written on every change. `received` lists the `{ id, at }` of bot to-dos from the last 30 days, kept even after you drop one and it's purged. A dropped item has `dropped_at` (ISO time); older files without it load as not dropped. Comments are on the item as `comments: [{ id, text, created_at, edited_at? }]`, absent on items without any |
| `followups.json` | Follow-ups, the same shape as `todos.json` (items carry a `person`) |
| `backup-state.json` | `{ "last_backup_at": "..." }`, the last successful [to-do backup](#to-do-backup) |
| `config.json` | `{ "webhookUrl": "...", "webhookKey": "...", "slackAppToken": "...", "slackUser": { "id": "U0FAKE123", "name": "alex.example" } }`, edited with the gear button. The Slack fields are only there once set (see [Slack message shortcut](#slack-message-shortcut)) |
| `window-state.json` | Window position and size, and whether it was maximized or full screen; saved half a second after a move or resize and on close. Saved bounds whose center isn't on a connected display (a monitor unplugged) open at the default 1280×860 centered on the main display instead |
| `attachments/` | Files you attached, as `<uuid>.<ext>` (see [Attachments](#attachments)) |
| `inbox/` | Incoming bot replies, one JSON file each, and any images, PDFs, or videos they show |
| `inbox/rejected/` | Inbox files that failed validation |
| `approvals.json` | [Ticket approvals](#what-it-does), by canonical file name (as `fileStatuses` keys files, e.g. `ticket-fe-sample-new.md` or `feature-plans/<name>.md`): `{ "hash": "<SHA-256 of the approved bytes>", "approvedAt": <ms>, "snapshotFile": "..." }`. A file is approved while its bytes on disk hash the same, else changed |
| `approved-snapshots/` | The exact approved bytes of each approved file, for Diff since approved (`/` in a plan's name becomes `__`); removed with its approval |

To reset threads and messages, quit the app and delete `store.json`; on first launch without it the app shows sample data. The webhook key and Slack app token are only stored in `config.json` (file mode 600). They are never logged or sent to the renderer.

## Slack message shortcut

Right-click (or the ⋯ menu) any Slack message, choose **Send to Grok Interface**, and the app comes to the front with a new discussion whose composer holds a link to that message, followed by a new line with the caret on it. Nothing is sent until you send it.

Setup:

1. At [api.slack.com/apps](https://api.slack.com/apps), create the app from [slack-app-manifest.json](slack-app-manifest.json), or paste it into an existing app's App Manifest page. Install it to the workspace.
2. Under Basic Information > App-Level Tokens, generate a token with the `connections:write` scope. It starts with `xapp-`.
3. Paste it into the app's Settings (gear button) as **Slack app token** and Save. The status below it should change to Connected.
4. Use the shortcut once. That first click claims the shortcut for your Slack user, shown in Settings as the accepted user. Clicks from anyone else in the workspace are ignored and logged. Reset clears the accepted user, so the next click claims it again.

How it works: there is no server, public URL, or tunnel. Electron's main process (`electron/slackShortcut.js`) calls `apps.connections.open` with the app token and opens the returned Socket Mode WebSocket, an outgoing connection. It acknowledges every envelope as soon as it arrives, before doing anything else, and ignores everything except `interactive` envelopes with a `message_action` payload and callback id `send_to_grok_interface`. On `disconnect` it reconnects with a fresh URL. On a dropped connection or network error it retries after 1, 2, 5, 10, 30, then 60 seconds at most. It also reconnects when the token changes and when the Mac wakes, and closes the socket when the app quits. Auth errors such as `invalid_auth` stop retries until a new token is saved. Log lines go through a redaction helper, so the token never appears in `dev.log`.

The link is `https://<team.domain>.slack.com/archives/<channel id>/p<ts without the dot>`. A reply in a thread (with `thread_ts` different from `ts`) adds `?thread_ts=<thread_ts>&cid=<channel id>`. With no domain, it uses `team.enterprise_url` when present; otherwise the click is skipped and logged. Accepted clicks restore and focus the window, switch to Chats, and take the same path as Cmd+Shift+V with the link as the text. A click before the window or its saved threads have loaded waits until they have.

Electron 33 runs Node 20, whose built-in WebSocket needs `--experimental-websocket`, so `electron/package.json`'s `dev` script sets it in `NODE_OPTIONS`. `main.js` then removes the flag from the environment, so child processes don't inherit it. Started any other way, Settings shows "Error (WebSocket unavailable)".

## To-dos

The To-dos tab is a list in sections Quick Wins, Unsorted, Urgent, Medium and Later, then a collapsed Done (N); each is oldest first. To its right are Detail and Chat, always side by side: three columns, list | Detail | Chat.

- Drag the line between the list and Detail, or between Detail and Chat, to resize the list or Detail; Chat takes the rest. Widths are saved in localStorage (shared by To-dos and Follow-ups), and double-clicking a line resets it.
- The columns keep a minimum width (list 320 px, Detail 380 px, Chat 360 px). In a window narrower than that, the tab scrolls sideways instead of squeezing or hiding a column, so you can scroll right to have Detail and Chat together with the list offscreen. Each column still scrolls down on its own, and the chat composer stays at the bottom of its column wherever the tab is scrolled.
- The arrow in Detail's header (or Cmd+Shift+D / Ctrl+Shift+D) folds Detail into a thin strip like the drawer's close strip, and Chat takes the room. The strip reads "Details" down its length, with the selected item's title in its tooltip; click it, or press the shortcut again, to bring Detail back. Clicking an item in the list (or opening one from the Urgent column) also expands Detail to show it; moving the selection with the arrow keys doesn't. Whether it's collapsed is kept per tab in localStorage.

- The box at the top adds to Unsorted on Enter. `!u`/`!urgent`, `!m`/`!medium` or `!l`/`!later` as a word of its own sets the priority instead (the first one wins) and is removed from the title.
- Drop (in Detail, the row's "Still doing this?" nudge, or right-click a row here, in the Urgent column or on the Follow-ups tab) moves the item to Dropped and stamps `dropped_at`; Undo in the toast for 5 seconds un-drops it. Dropped items leave every other section and show at the bottom of the To-dos and Follow-ups tabs under "Dropped (N)", most recently dropped first, collapsed on launch (each tab remembers open/closed until you quit). Each row shows the title, when it was dropped, and Restore, which puts it back in its section and priority with `dropped_at` cleared. Items dropped more than 30 days ago are removed from the file for good, at launch and on the hourly backup check. Dropped items are left out of the daily backup and the chat context. An inbox file Chief of Staff resends for a dropped follow-up updates it but keeps it dropped; for a purged item, its id is ignored for 30 days after it was received (the app remembers bot ids that long).
- Urgent holds 3. Items past the third (the newest) show red with "over limit". Nothing ever changes section on its own.
- Drag a row up or down within its section to put it in your own order: a blue line shows where it lands. Only the dragged item gets an `order` (halfway between its new neighbours, on the same scale as `created_at`), so items you never dragged, and new ones, keep their place by age around it. The order is saved in `todos.json`, survives restarts, Drop and Restore, and Chief of Staff resending the item. Done stays oldest first.
- Change priority with the chip on each row, by dragging a row to another section (it lands at its usual place there, not where you dropped it), or with 1, 2, 3 (Urgent, Medium, Later) and 0 or U (Unsorted) on the selected row. Arrow keys move the selection. The checkbox marks it done; uncheck it in Done to reopen.
- Rows show the title, source badge, due flag and priority chip. Clicking or selecting a row shows it in Detail: the title (click to edit; Enter saves, Esc cancels), the done checkbox, priority, due date, source, when it was added (`created_at`), Drop (with Undo), the `why` line, the "Still doing this?" nudge, the description and the links (only those the description doesn't already have: the same URL, ignoring a trailing slash, or a `grok://thread/<threadId>` link to the same thread; repeats show once, and none shows no Links section). The description is Markdown, like chat messages: headings, bold, bullets, `http(s)` links (opened in the browser), ticket file names, and `[label](grok://thread/<threadId>/<messageId>)` links that open that message (the message part is optional). A line that is only a short `Label:` (`Context:`, `Who's waiting:`, `Links:` …) shows bold. Edit turns it into a text box that saves on blur or Cmd+Enter (Ctrl+Enter); Esc cancels.
- Under Links, Comments lists your notes on the item oldest first, each with the date and time you wrote it, today's included ("edited" beside it once changed). Type in the box and press Add or Cmd+Enter (Ctrl+Enter) to add one (multiline; blank ones are ignored). Edit works like the description's (blur or Cmd+Enter saves, Esc cancels); Delete removes it at once. Comments stay with the item through Done, Drop and Restore, and Chief of Staff's resends and `todo_update` / `followup_update` files keep them. They're in the daily backup but not in the chat context.
- Chat is a Chief of Staff chat about to-dos: one persistent thread (`todo-chat`) that never shows in the Chats sidebar, its search, the badge or the Not addressed list. It works like any chat (replies, decisions, retries); what you send carries `"topic": "todo-chat"` (see [Sending to Chief of Staff](#sending-to-chief-of-staff)), and to-dos Chief of Staff adds still arrive as inbox to-do files. Cmd+Shift+C (Ctrl+Shift+C) opens the To-dos tab from anywhere and focuses its composer, scrolling the tab sideways to it if needed. On an open to-do, Detail's **Check Progress** (next to **New chat**) sends a To-do chat message asking Chief of Staff whether that item is done or what its status is, naming its title, id, and source chat link when it has one, and brings the To-do chat into view. Right-click a To-do chat message for **Start a new chat** (instead of Fork thread): it opens a new Chats thread with only that one message copied read-only above the divider, leaves `todo-chat` as it was, and the first message you send there carries that copied message as fork context.
- A flag shows when an open to-do is overdue, due today or due tomorrow.
- Quick Wins holds every open to-do with `quick: true`, whatever its priority; it shows only there (not in its priority section, nor the Urgent column, nor Urgent's 3-limit), with a small badge for its priority (none for Unsorted). Mark or unmark one with ⚡ Quick win in Detail, or drag a row onto Quick Wins (dragging it onto a priority section takes it out). Checking one off keeps it in Quick Wins, struck through, asking "Took more than 10 min?": Yes or No saves `took_over_10: true/false` and tells Chief of Staff (see [Sending to Chief of Staff](#sending-to-chief-of-staff)); × skips (`took_over_10: null`, nothing sent). Either way it then moves to Done.
- Chats has an Urgent column on the right with the same Urgent list, its n/3 count and red overflow. Rows can be checked off and their priority changed there; clicking a row opens it in the To-dos tab. It collapses like the Not addressed column, and stays collapsed across restarts. The Chats columns are listed in `CHATS_PANELS` in `renderer/src/data/tabs.ts`.
- Any chat message can become a to-do: the To-do button on hover, Add to to-dos in its right-click menu, or Cmd+Shift+T on the focused or hovered message. It goes to Unsorted titled with the message's first line (up to about 80 characters), with `source: "noah"` and a link `{ threadId, messageId }` back to it. Its Detail shows that link; clicking it switches to Chats, opens the thread and scrolls to and highlights the message.
- Bots can add to-dos through the inbox; they appear live in their section (see [Adding to-dos](#adding-to-dos-inbox)).
- An open to-do whose `updated_at` is 3 or more days old asks "Still doing this?" on its row, in every section except Later and in the Urgent column: Keep (bumps `updated_at`, so it asks again in 3 days), Move to Later, or Drop (to Dropped; Undo in the toast for 5 seconds). A Later item waits 30 days instead, and Keep there asks again in 30 days. Any other edit also counts as touching it. A count of these shows under the add box.
- A to-do has `id`, `title`, `description?`, `priority` (`unsorted`, `urgent`, `medium` or `later`), `due?` (`YYYY-MM-DD`), `created_at`, `updated_at`, `done_at` (null while open), `source?` (`noah` or a bot name, shown as a badge for bots), `why?` (shown under the title in Detail), `quick?` (boolean), `took_over_10?` (true, false, or null when skipped; absent until asked), `person?` (when set, the same to-do also shows on Follow-ups under that person), `order?` (set by dragging within a section; see above) and `links?` (`{ label, url }` or `{ label?, threadId, messageId? }`). The logic is in `renderer/src/data/todos.ts`; each section is a `TodoSection` that can be shown on its own. Right-click a to-do for **Also show in Follow-ups...** (pick an existing person or type a new name) or **Remove from Follow-ups**. Detail shows the person as a small chip.

## Follow-ups

The Follow-ups tab (third on the rail, Cmd+3) lists what Noah wants to raise next time he meets someone. It is the To-dos tab grouped by person: the same rows (title, source badge, due flag, priority chip), the same Detail (why, description, source, priority, due, added time, links including the link back to the source chat) from the same component, list | Detail | Chat columns (with Detail collapsing on its own here), resizing, arrow keys (and 1/2/3/0 for priority), drag, checkbox and collapsed Done (N). Priority is shown and editable but doesn't change the grouping. Only Quick Wins and the "Still doing this?" nudge are to-dos only (a follow-up waits for the next meeting); Detail adds a "With" field for the person.

- Each person with something open gets a large header with their name and open count; people are ordered by their newest open item, and each person's items newest first. People with nothing open are hidden. Names match ignoring case and extra spaces.
- Check one off and it moves to Done (shared by everyone, most recently done first); uncheck it there to reopen. Drop in Detail moves it to Dropped, with Undo.
- Drag a row onto another person to move it to them, or change the person in Detail ("With"). Dragging it within its own person reorders it, as on To-dos (newest first until you do); an inbox file that replaces a follow-up keeps its `order` and whether it's done.
- The two boxes at the top add one by hand: a person (suggesting people already listed) and the follow-up, added on Enter.
- Chat is the to-do chat's twin for follow-ups, in the same place and the same component: one persistent thread (`followup-chat`) that never shows in Chats, its search, the badge or the Not addressed list, where Noah tells Chief of Staff to add, change or explain follow-ups. What you send carries `"topic": "followup-chat"`. Cmd+Shift+C (Ctrl+Shift+C) focuses its composer while you're on the Follow-ups tab (anywhere else it goes to the to-do chat). Right-click a Follow-up chat message for **Start a new chat** (instead of Fork thread): same as the To-do chat, it opens a new Chats thread seeded with only that one message.
- "Schedule call" in a follow-up's Detail, and "Schedule meeting" on each person's header (covering all their open follow-ups), send a message as Noah in the follow-up chat and focus its composer. It asks Chief of Staff to propose a few times that work for Noah and the person between 9:30 AM and 6 PM ET, guessing a length of 15, 30, 45 or 60 minutes from the topic, and to create the event and invite them only after Noah OKs a slot. The subject is the follow-up's title (or the person and all titles), and the meeting description is each follow-up's full content: title, why, description, links and source. It's a normal send (hold, Retry, Not sent), with the structured request in the POST (see [Sending to Chief of Staff](#sending-to-chief-of-staff)). Noah changes the time or length by chatting as usual.
- "Calendar" (in the follow-up chat's header) opens Google Calendar's week view in the default browser. If the latest Chief of Staff reply in the follow-up chat mentions a date (`2026-12-16`, `Dec 16`, `December 16th, 2027`; the first one wins, a date with no year means this year unless that was over 60 days ago), it opens that week (`https://calendar.google.com/calendar/r/week/2026/12/16`); otherwise `https://calendar.google.com/calendar/r/week`. dev.log gets `calendar: opening <url>`.
- Chief of Staff adds and updates them through the inbox (see [Adding follow-ups](#adding-follow-ups-inbox)). The logic is in `renderer/src/data/followups.ts`; a follow-up is a to-do with a `person`, kept in `followups.json`. A to-do with `person` also appears here; it is still the `todos.json` record, tagged To-do. A shared item counts once on each board it shows on. The red mention time shows only when that item has `needs_attention`, and the Follow-ups tab count includes each such open item once.

## Markdown drawer

Clicking one of the file names below opens the proposed file (the `proposed-versions/` one, never the backup) in a drawer docked on the right of the chat, formatted and editable with [MDXEditor](https://mdxeditor.dev). A file name whose proposed file isn't on disk is tinted red ("File not found on disk"). Clicking it sends a message as you asking Chief of Staff to save the file to its proposed path and reply, for example `ROWS-4999: ticket-4999-proposed-rewrite.md isn't on disk (app: proposed file missing). Please save it to ~/rows/grok/tickets/proposed-versions/ticket-4999-proposed-rewrite.md and reply here. Don't open Cursor; the app opens it in its panel.` Each bot reply in that thread over the next 15 minutes makes the app look for the file once (nothing polls). When it's there, the link turns back to normal and the file opens in the drawer, as long as you're still in that thread and no other file is open in the drawer. Other failures (no desktop app, an unreadable name) fall back to opening in Cursor as described in the next section.

A small "diff" chip after a file name opens it straight in the drawer's diff view. It shows only where the drawer offers "See the diff": every ticket rewrite and a PR body whose backup is on disk (not new tickets, and not a file that isn't on disk). It comes from the same cached check as the red tint. For a ticket rewrite whose backup is missing, the chip asks Chief of Staff for it exactly like the drawer's button: the drawer opens on "Fetching current version…" and switches to the diff when the file lands, and the chip and the button share one request. Clicking the chip while the file is already open switches the drawer to the diff in place.

- Toolbar: undo/redo, block type (Paragraph, Heading 1–4, Quote), bold, italic, underline, inline code, lists, link, table, code block. Markdown shortcuts such as `# ` and `- ` work while typing
- The drawer is a column of the Chats tab (`file` in `CHATS_PANELS`), not an overlay: the thread and composer shrink beside it, so you can keep typing in the chat while it stays open. It takes the Urgent column's place while it's open, and Urgent comes back as you left it when the drawer closes. It starts 460 px wide; when the window is too narrow the drawer and the thread list give way (down to 260 px and 180 px), and the conversation keeps at least 300 px
- Drag the drawer's left edge to resize it (the width is saved in localStorage). Close it with ×, the thin strip with the › arrow along its left edge (also reachable with Tab), Cmd+] (Ctrl+]), or Escape while focus is inside the drawer (an open editor popup takes Escape first). Clicking in the chat never closes it, and Escape and Cmd+F in the chat belong to the chat
- "See the diff" in the header (for files with a backup, the same pair "Open diff in Cursor" uses, and for every ticket rewrite; not for new tickets) swaps the drawer to a side-by-side [Monaco](https://microsoft.github.io/monaco-editor/) diff: the backup on the left, read-only, and the proposed file on the right, editable, with the same saving as below. "Back to file" returns to the formatted view. Both buttons save first, and the diff shows the file exactly as on disk. Escape closes Monaco's find or suggest widget before it closes the drawer. Monaco is bundled with the app and loads when you first open a diff, so it works offline
- A ticket rewrite whose backup is missing still shows "See the diff". Clicking it sends a message as you in the link's thread: `The backup for ROWS-4999 is missing. Please fetch the current ROWS-4999 description from Linear and save it, unchanged, to /Users/you/rows/grok/tickets/backups/ticket-4999-current.md, then reply in this thread when it's saved.` (the exact absolute path). The button then reads "Fetching current version…" and is disabled, even if you close and reopen the drawer, so it asks only once. The app checks for the file once a second while it waits, and switches the drawer to the diff as soon as the file appears. After 3 minutes without it, the button goes back to "See the diff" with a note, and clicking it asks again. PR bodies still need their backup for the diff
- "Aa" in the header sets the drawer's background and text colors (both views; borders, toolbar and muted text are shaded from the two), with "Reset to default". Changes apply live and are saved in localStorage. A light background switches the diff to Monaco's light base theme so its red/green highlights and syntax colors stay readable. While the popover is open, Escape or a click outside closes only the popover
- "Open in Cursor" in the header, and "Open diff in Cursor" when you right-click the file name in a message, do exactly what clicking the link used to do, fallback message included
- Saving: every 10 seconds while there are unsaved edits, at once with Cmd+S (Ctrl+S), and when the drawer closes or another file replaces it. The header shows Saved, Unsaved changes, Saving… or Save failed. If saving fails on close, the app asks before discarding the edits
- While a file is open, the main process watches it (`electron/fileWatch.js`; re-attached after editors' and bots' temp-file-and-rename saves) and, 150 ms after the last change, sends the new text. The drawer reloads it in place at the same scroll position (clamped if it got shorter), unless you have unsaved edits: those are kept, with a note that they'll be saved over the change. A deleted file shows "File was removed" until it comes back. The watcher stops when the drawer closes or switches files
- The main process only writes files that were opened in the drawer during this run, and builds the path itself from the file name, the same way as for Cursor
- MDXEditor rewrites the file in its own Markdown style when it saves (`-` bullets are kept, the file still ends with a newline)
- Linear issue mentions (`<issue id="…" label="ROWS-123" href="…" />`) show as links labeled with the issue and are written back as the exact original tag; if you change a mention's text or URL it's saved as a normal link. Links written as `[text](<url>)` keep their angle brackets
- Linear's own tags are shown formatted and saved back byte for byte. Text inside `<linear-comment …>…</linear-comment>` gets a soft highlight (resolved ones only a faint underline) and stays editable. A `<linear-embed …>{json}</linear-embed>` shows as a small card linking to its `href`, titled with its `title`, or with the raw text when the body isn't JSON. Any other unknown tag keeps its text editable with a dotted underline, or shows as `<name>` when it has none. A bare `<` (`a < b`, `<5 days`) shows as itself. Code spans and code blocks are left alone. Only the tags' own text can be edited; their attributes and embeds are kept exactly as in the file
- If MDXEditor still can't parse the file (images, footnotes, or tags nested across formatting such as `**a <x>b** c</x>`), the drawer shows the raw text in a plain textarea instead, with the same saving

## Opening proposed files in Cursor

These file names become clickable anywhere in a message, including inside inline code and after a folder such as `proposed-versions/` (`<name>` is letters, digits and dashes):

| File name | Opens in Cursor |
| --- | --- |
| `ticket-<name>-proposed-rewrite.md` | `cursor --diff ~/rows/grok/tickets/backups/ticket-<name>-current.md ~/rows/grok/tickets/proposed-versions/ticket-<name>-proposed-rewrite.md` |
| `pr-<name>-body-proposed.md` | `cursor --diff ~/rows/grok/pr-descriptions/backups/pr-<name>-body-current.md ~/rows/grok/pr-descriptions/proposed-versions/pr-<name>-body-proposed.md` |
| `ticket-<name>-new.md` | `cursor ~/rows/grok/tickets/proposed-versions/ticket-<name>-new.md` (brand-new ticket, opened alone; no backup is looked for) |
| `~/rows/grok/feature-plans/<name>.md` (or `.html`), or just `<name>.md` | `cursor ~/rows/grok/feature-plans/<name>.md` (a feature plan, opened alone) |

Feature plans are any `.md` file directly in `~/rows/grok/feature-plans/`, with a name that starts with a letter or digit and uses only letters, digits, `.`, `_` and `-` (for example `qa-roundtable-pay-breakdown-2026-12-14.md`). Bots should write the full path, `~/rows/grok/feature-plans/<name>.md`, which always links and turns red with the usual fetch request if the file is missing. A bare `<name>.md` links only once the app has checked that the file exists in that folder, so other `.md` mentions (`README.md`, `notes.md`) stay plain text. A name after any other folder (`docs/x.md`) never links. Ticket and PR names always mean their own kind, even if a plan with that name exists. Plans open in the drawer like the others: editing, saving, live reload and the close strip all work the same, and there's no diff. The main process only resolves names inside that folder, so `..` or subfolders are refused.

HTML feature plans (`<name>.html`, same naming and linking rules) open read-only in the drawer, labelled "Read-only HTML", with no editor or save. The page is shown in an iframe with `sandbox="allow-scripts"` only (no same-origin access, popups, forms or top navigation), so `<details>` and inline scripts work. A Content Security Policy is put ahead of everything in the page (`default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:`), so it can't load anything from outside: no remote images, fonts, scripts or `fetch()`. The blocked requests show up as CSP errors in DevTools. Links in the page do nothing except `#anchors`. The main window also refuses to let any frame navigate away. When the file changes on disk the page reloads where you'd scrolled to, and a deleted file shows "File was removed". Cmd+F (Ctrl+F) opens the drawer's usual find bar over the page, whether focus is in the page or elsewhere in the drawer, with the page's selected text prefilled; Esc closes it from the page too. The drawer can't reach into the sandboxed frame, so a small script injected with the guard sends the page's visible text to the drawer, which matches it like the Markdown view (same options and counter), and the script highlights the matches and scrolls the current one into view. Text in closed `<details>` or otherwise hidden isn't counted.

The main process re-checks the name and builds the paths itself from those fixed folders, then starts Cursor detached, without a shell. When that works, nothing else happens and Chief of Staff isn't contacted.

If it can't open locally (the backup or proposed file is missing, the `cursor` command isn't found, or it fails to start or exits with an error), the app sends a normal message as you in that thread, for example `/diff-tickets-and-pr-descriptions ROWS-4999 (app: backup missing)`. The reference is `ROWS-<name>` for ticket rewrites, `PR-<name>` for PR bodies, and the file name for new tickets. The file name's suffix decides its kind, so `ticket-new-proposed-rewrite.md` is a rewrite of ticket `new`. The message doesn't count as answering open decisions and leaves your composer draft alone. Repeat clicks on the same link within 5 seconds are ignored, so a double click can't send it twice.

The `cursor` command is looked up on `PATH`, then in `/Applications/Cursor.app/Contents/Resources/app/bin/cursor`, `/usr/local/bin/cursor` and `/opt/homebrew/bin/cursor`, since apps opened from Finder don't get your shell's `PATH`.

## Sending to Chief of Staff

With no `webhookUrl` saved, the app uses the built-in default, `https://api2.cursor.sh/automations/webhook/96d26888-31ba-5683-8d64-c05ee709975a`. A URL saved in `config.json` always wins.

When you send a message, the main process POSTs to `webhookUrl` with `Authorization: Bearer <webhookKey>` and `Content-Type: application/json`:

```json
{
  "thread_id": "t1796245573077",
  "message": "Text you sent",
  "context": {
    "thread_title": "New discussion",
    "recent": [{ "role": "assistant", "text": "..." }, { "role": "user", "text": "..." }]
  }
}
```

`recent` holds up to the last 10 earlier messages in the thread. `role` is `user` for your messages and `assistant` for bot messages.

Sends are held for 10 seconds so back-to-back messages that mean one request reach the bot together. The bubble shows right away; under the thread's newest held message are a small light-blue Unsend chip, a "Sending in 7s" countdown and a small "Send now" link. Each keystroke in that thread's composer restarts its 10 seconds (each thread has its own), and everything sent in the window goes as one POST: `message` joins the texts in order with a blank line between, and `"message_ids": ["m…", "m…"]` lists every message in it, oldest first (one id for a single message). Decision answers are held the same way; quick-win feedback, sync and backup POSTs aren't. Held messages are saved with `delivery: "held"`, so a quit or reload sends them on the next launch. "Send now" skips the wait; Retry on a failed message resends everything unsent in that thread together. Unsend cancels the held send: every held message in that thread leaves the thread and store.json (main logs `unsend: N held message(s) removed`), nothing goes to Chief of Staff, and their texts go back into the composer, oldest first, one per line, after anything typed there since, with the cursor at the end. A reply quote or schedule request on an unsent message isn't restored, only its text.

A send never disappears: the composer clears only once the message is in the thread (with no thread open, as right after launch, it starts a new one), and any error keeps the text in the composer. The new message is written to store.json at once, not after the usual 300 ms save, so a reload or restart right after Enter keeps it (and sends it on the next launch). A failed POST (non-2xx, network error or the 15 s timeout) turns the bubble red with Retry and Copy. A failed chat POST, or two failed syncs in a row, shows a banner at the top, "Can't reach Chief of Staff, messages will retry", with Retry now; it goes away after the next successful POST or sync. While it's up, messages that failed since launch retry on their own after 5 s, doubling up to 5 min, and at once when a sync gets through. Older failed messages wait for their own Retry. An exception in the send path marks the batch failed and writes `[Renderer] error in send: …` to dev.log.

If Noah's earlier messages in the thread were sent and the bot hasn't replied since, the POST adds `"continues": { "message_ids": ["m…"], "text": "the earlier text(s), blank-line separated" }`, so the bot can treat it as a follow-up; `message` still reads on its own. Any bot reply in the thread ends that. The main process logs `send: thread t1 (…), 2 message(s), continues -> HTTP 200`.

Messages from the Follow-ups tab's chat look the same with `"thread_id": "followup-chat"`, `"thread_title": "Follow-up chat"` and `"topic": "followup-chat"`: Noah wants Chief of Staff to add, change or explain follow-ups. Like the to-do chat, `context.recent` holds only that chat's last 10 messages; the follow-ups go along as ids and titles in `context.items` (below), and in full only with a schedule request. Reply with that `thread_id`, and add or update follow-ups with inbox follow-up files (see [Adding follow-ups](#adding-follow-ups-inbox)). Example (fake values):

```json
{
  "thread_id": "followup-chat",
  "message": "Fake: add a follow-up for Alex Example about the sample budget review",
  "message_ids": ["m1797280459452"],
  "context": {
    "thread_title": "Follow-up chat",
    "recent": [{ "role": "assistant", "text": "Fake: added \"Fake: review the sample budget with Alex\"." }]
  },
  "topic": "followup-chat"
}
```

Messages from the To-do and Follow-up chats also carry `context.items`, the tab's items with their ids, so Chief of Staff can act on one Noah names (for example check it off; see [Checking off to-dos and follow-ups](#checking-off-and-editing-to-dos-and-follow-ups-inbox)): `open` lists every open item, and `recently_done` the 10 most recently done, newest first. To-dos give `priority` (and `quick: true` for quick wins), follow-ups give `person`. Example (fake values):

```json
"items": {
  "open": [
    { "id": "todo-1797000000000", "title": "Fake: call the sample vendor", "priority": "urgent" },
    { "id": "fake-bot-todo-0001", "title": "Fake: reply to the demo invite", "priority": "unsorted", "quick": true }
  ],
  "recently_done": [{ "id": "fake-bot-todo-0002", "title": "Fake: book the sample room", "done_at": "2026-12-15T03:40:00.000Z" }]
}
```

For the Follow-up chat each item has `person` (e.g. `{ "id": "fake-followup-0001", "title": "Fake: ask how the sample launch retro went", "person": "Alex Example" }`) instead of `priority`.

A "Schedule call" or "Schedule meeting" send adds a top-level `schedule` with the person, the follow-up ids and `scope` (`"item"` for one follow-up, `"person"` for all of that person's open ones), and the full follow-up objects (as in the backup) in `context.followups`. If a held batch has several, the last one is used. The main process logs `send: thread followup-chat (topic followup-chat), 1 message(s), schedule item for Alex Example (1 follow-up(s)) -> HTTP 200`. Example (fake values, `message` and `recent` shortened):

```json
{
  "thread_id": "followup-chat",
  "message": "Please propose a few available times that work for me and Alex Example, between 9:30 AM and 6 PM ET. Guess the meeting length (15, 30, 45 or 60 minutes) from the topic. Create the event and invite Alex Example only after I OK a slot.\n\nSubject: Fake: ask how the sample launch retro went\n\nMeeting description:\n\n**Fake: ask how the sample launch retro went**\n\nWhy: Fake: Alex ran the demo retro\n\n…\n\nSource: Chief of Staff",
  "message_ids": ["m1797280891426"],
  "context": {
    "thread_title": "Follow-up chat",
    "recent": [{ "role": "assistant", "text": "Fake: added \"Fake: review the sample budget with Alex\"." }],
    "followups": [
      {
        "id": "fake-fu-alex-1",
        "title": "Fake: ask how the sample launch retro went",
        "priority": "unsorted",
        "description": "Ask:\nHow did the fake retro go?",
        "created_at": "2026-12-13T14:30:01.785Z",
        "updated_at": "2026-12-14T20:30:02.008Z",
        "done_at": null,
        "source": "Chief of Staff",
        "why": "Fake: Alex ran the demo retro",
        "links": [{ "label": "Fake retro doc", "url": "https://example.com/retro" }],
        "person": "Alex Example"
      }
    ]
  },
  "schedule": { "person": "Alex Example", "followup_ids": ["fake-fu-alex-1"], "scope": "item" },
  "topic": "followup-chat"
}
```

Messages from the To-dos tab's chat have `"thread_id": "todo-chat"`, `"thread_title": "To-do chat"` and a top-level `"topic": "todo-chat"`: Noah is adding or refining to-dos. Add new to-dos with inbox to-do files (see [Adding to-dos](#adding-to-dos-inbox)) and reply with `"thread_id": "todo-chat"`; those replies show only in the To-dos tab's chat and never create a thread in Chats (`title` and `rename` are ignored for it). The main process logs these sends as `send: thread todo-chat (topic todo-chat) -> HTTP 200`.

Answering "Took more than 10 min?" on a quick win sends this on the same webhook, with no chat bubble and no reply expected (it doesn't arm the missed-reply sync):

```json
{
  "thread_id": "todo-chat",
  "message": "Quick win done: \"Fake: rename the sample file\". Took more than 10 min: no.",
  "context": { "thread_title": "To-do chat", "recent": [] },
  "topic": "todo-chat",
  "feedback": { "type": "quick-feedback", "todo_id": "fake-todo-0002", "title": "Fake: rename the sample file", "took_over_10": false }
}
```

Logged as `send: thread todo-chat (topic todo-chat) quick-feedback -> HTTP 200`.

### Attachments

Attach png, jpg, gif, or webp images, PDFs, or mp4, mov, m4v, or webm videos to a message by pasting them (Cmd+V), dropping them on the conversation or composer, or with the paperclip button left of the message box. They show above the box, each with × to remove it; a message can have several files, or only files and no text. Each file goes to the main process as soon as it's attached, which checks its first bytes (not its name) and copies it to `attachments/<uuid>.<ext>` in the app's folder (`~/Library/Application Support/Grok Interface/attachments/`; main logs `attach: saved <name> as <path> (<bytes> bytes)`). Images and PDFs are capped at 25 MB and 50 MB; videos at 500 MB. A refused file shows a short error above the composer. A file removed before sending stays on disk. Picker and drop copies come from the file on disk, so a large video is not read through the renderer.

The message saves the files as `attachments` (see [Data model](#data-model)). Images show as thumbnails; click one for full size, and Esc or a click closes it. A PDF shows as a chip with its filename; click it to open the PDF in the default app. A video shows as an inline player in the bubble and in the composer. A missing image or video says so. Unsend puts a held message's files back above the box along with its text.

The webhook carries JSON only, never file data: the POST lists each file's absolute path on the Mac, for Chief of Staff to read from there. Held messages merged into one POST combine their attachments, oldest first, and a file-only message adds no text to `message`. The main process logs `send: thread t1 (…), 1 message(s), 2 attachment(s) -> HTTP 200`. Example (fake values):

```json
{
  "thread_id": "t1796245573077",
  "message": "Fake: what do you make of these?",
  "message_ids": ["m1797360000000"],
  "context": { "thread_title": "Fake thread", "recent": [] },
  "attachments": [
    { "path": "/Users/noah/Library/Application Support/Grok Interface/attachments/0b6c3f7e-5d1e-4c1a-9a51-2f0f6f1f9a10.png", "name": "Fake chart.png", "mime": "image/png" },
    { "path": "/Users/noah/Library/Application Support/Grok Interface/attachments/9d2e8a41-7b3c-4e5f-8a6d-1c2b3d4e5f60.jpg", "name": "fake-photo.jpg", "mime": "image/jpeg" },
    { "path": "/Users/noah/Library/Application Support/Grok Interface/attachments/1c2d3e4f-5a6b-7c8d-9e0f-1a2b3c4d5e6f.pdf", "name": "Fake brief.pdf", "mime": "application/pdf" },
    { "path": "/Users/noah/Library/Application Support/Grok Interface/attachments/9a8b7c6d-5e4f-3a2b-1c0d-9e8f7a6b5c4d.mp4", "name": "Fake clip.mp4", "mime": "video/mp4" }
  ]
}
```

The renderer never reads files itself: images and videos load through the app's `grok-image://` scheme, which main answers only for allowed files inside `attachments/` or `inbox/` (after resolving symlinks and `..`), with range requests so a video can seek, and refuses anything else (`image: refused <path>`). A PDF chip asks main to open the file with the default app, and only if it is a `.pdf` inside those folders.

Chief of Staff reads a PDF attachment with Read on the user's Mac. For a video attachment, it copies the file into `/workspace` on its own computer and watches it with its video tool.

A reply to an earlier message adds `"reply_to": { "id": "...", "from": "Chief of Staff", "text": "..." }`. `message` always starts with your own text, so a size cap can't cut it off. If the whole outbound text stays within 4,000 characters, a `---` divider and the full quote (`> Chief of Staff wrote:` followed by `> ` lines) follow, and `reply_to.text` is the full replied-to message. If it would be longer, the quote is not inlined or truncated: the full message is written to `<userData>/attachments/reply-<messageId>.md`, the payload has `reply_context_file` with that absolute path, one line after your text says `(Replying to Chief of Staff's message; full text in reply_context_file)`, and `reply_to.text` is the first 300 characters plus that path. The sent bubble in the app still shows the reply chip and quote preview above your text. With no key configured, or on a network error or non-2xx response, the message is marked "Not sent" with a Retry link.

## Receiving replies (inbox)

Chief of Staff (routine `grok-interface-inbox`) writes one file per reply into `inbox/`, as `<id>.json.tmp` renamed to `<id>.json`. The app watches the folder, also scans it at startup and every 5 seconds, and ignores `*.tmp`. Each valid file is merged into `store.json` (duplicates by `id` are skipped) and then deleted. Invalid files move to `inbox/rejected/`.

```json
{
  "id": "uuid",
  "thread_id": "t1796245573077",
  "kind": "decision",
  "text": "Ship it Friday?",
  "options": ["Yes", "No"],
  "from": "Chief of Staff",
  "title": "Names a new thread, or renames this one (see rename)",
  "rename": false,
  "status": "building",
  "created_at": "2026-12-02T21:30:00Z"
}
```

- `kind`: `fyi` is unread until you open the thread, `decision` stays open until answered, `chat` is a plain reply (every non-FYI reply is saved with `unread: true` until you see it)
- `options`: decisions only, array of strings
- `multi`: optional, decisions only. `true` lets you toggle several options (each shows ✓) and send them together with a Send button under the options; the reply reads like `A, C: Option one; Option three`, in option order. Anything other than `true` is ignored, and the decision is a normal single pick.
- `needs_reply`: optional, any non-decision kind. `true` marks the message as asking you something, so it counts toward the needs-attention badge until you send a message later in that thread. Anything other than `true` is ignored. Without the flag, a bot message still counts if one of its lines ends in `?` (code blocks and inline code don't count).
- `from`: optional sender name shown on the message
- `attachments`: optional, images, PDFs, or videos shown in the message bubble like Noah's: `[{ "path": "<absolute path>", "name": "Fake chart.png" }]`, with optional `width` and `height` (images only). Put the file in `inbox/` (any name not ending in `.json`, so the app leaves it alone) or `attachments/`, and give its absolute path, e.g. `/Users/noah/Library/Application Support/Grok Interface/inbox/fake-chart.png`. Only png, jpg, jpeg, gif, webp, pdf, mp4, mov, m4v, and webm files inside those two folders are kept; anything else is dropped (the reply itself still arrives) and main logs `inbox: <id>: ignored N attachment(s) outside the attachments and inbox folders`. `mime` comes from the extension. The app doesn't delete these files.
- `status`: optional, `building` or `researching`. While the thread's last message is a bot message with a status, its sidebar row shows crossed tools, a wrench and screwdriver ("Building"), or an open book with a magnifier ("Researching"); the next bot message without a status clears it. Unknown values are ignored, not rejected. If your own message is last, the row shows the waiting hourglass instead.
- `title`: optional; if `thread_id` doesn't match an existing thread, a new thread is created with this title. If it matches a thread that still has a default name ("New discussion" or "New thread"), that thread is renamed to `title`. Threads with any other name, and threads you renamed yourself (even back to "New discussion"), are never renamed, unless `rename` is `true`. A title can never include "Slack thread" or other source/format labels; it must name the actual subject, for example 'Carry-over removal and punch clearing' rather than "Brachie's Slack thread question". If a rejected title arrives, the app keeps the old title and POSTs the same webhook a `"type": "retitle"` ping with `thread_id`, the rejected `title`, and a short body snippet, asking Chief of Staff to rename the thread with `"rename": true`. At most two such pings are sent per thread while the app is open, and a missing webhook key skips the ping.
- `rename`: optional boolean. Set it to `true` only when Noah asks Chief of Staff to rename the thread: the existing thread's title becomes `title` (trimmed) whatever its current name, including one he set himself, and later auto-titles won't change it. Ignored without a non-empty `title` or when `thread_id` is a new thread. The reply itself still shows in the thread as usual. Example: `{ "id": "fake-reply-42", "thread_id": "t1796245573077", "kind": "chat", "text": "Renamed the thread.", "title": "Fake renamed thread", "rename": true, "created_at": "2026-12-10T04:20:00Z" }`
- `slack_users`: optional, any reply kind. `{ "U0FAKE123": "Alex Example" }`. Merged into `slack-users.json`. Keys must match `^[UW][A-Z0-9]{6,}$` and values must be non-empty strings up to 80 characters; bad entries are ignored. A name Noah set in the app is not replaced by a bot name. Bots should include every user id mentioned in the reply text or a `slack-draft`, using names from Slack's users lookup.
- `file_statuses`: optional, any of `chat`, `decision`, `fyi`. Sets the status pills in the thread header's "See files" list: `[{ "file": "ticket-be-example-new.md", "status": "filed", "linear_key": "ROWS-7105" }, { "file": "ticket-4232-proposed-rewrite.md", "status": "ready" }]`. `status` is `draft`, `waiting`, `ready`, `filed` or `dropped`. `file` is a ticket rewrite, new ticket, PR body or `feature-plans/<name>` file name; a folder in front (`~/rows/grok/tickets/proposed-versions/…`, `~/rows/grok/feature-plans/…`) is dropped. `linear_key` (like `ROWS-1234`) is optional, and an entry without it keeps the saved key. Entries with an unknown status, an unrecognized file name or the wrong shape are skipped without rejecting the reply. Saved on the thread in `store.json` (`fileStatuses`); Noah can change a status himself by clicking its pill, and the next `file_statuses` for that file overrides it again

### Catching up on missed replies (sync)

A reply Chief of Staff fails to write into `inbox/` (Mac asleep or offline, or a failed write while the app is open) never arrives. So the app asks for missed replies, and main POSTs this to the same webhook as chat messages, with the same `Authorization: Bearer <webhookKey>` header:

```json
{
  "type": "sync",
  "reason": "launch",
  "since": "2026-11-25T19:30:23.939Z",
  "knownReplyIds": ["fake-reply-0002", "fake-reply-0003"],
  "knownTodoIds": ["fake-todo-0001"],
  "knownFollowupIds": ["fake-followup-0001"]
}
```

- `type`: always `"sync"`. Chat messages have no `type` field, so this tells them apart. A sync request never shows in any thread.
- `reason`, one per trigger:
  - `"launch"`: the app started.
  - `"resume"`: the Mac woke (`powerMonitor` `resume`) or was unlocked (`unlock-screen`).
  - `"no-reply"`: 3 min after a chat message was sent, no reply has arrived in its thread. One check per sent message; a reply in that thread cancels it.
  - `"timer"`: every 15 min while the app runs.
- `since`: 14 days ago, as ISO 8601 UTC.
- `knownReplyIds`: the `id` (the inbox JSON's `id` field, not the file name) of every Chief of Staff reply in `store.json` created since `since`. CoS should resend each reply from that window whose `id` isn't listed, as a normal inbox file with the same `id` and original `created_at`.
- `knownTodoIds`: the `id` of every bot to-do the app received since `since`, including ones Noah has since completed or deleted. Resend only to-dos whose `id` isn't listed.
- `knownFollowupIds`: the same for follow-ups.
- At most one sync per 5 minutes, and never two at once. A `no-reply` sync skips the 5-minute limit when the last sync started before that message was sent. If the POST fails (for example still offline), it retries after 30 s, 1, 2 and 4 min, then waits for the next trigger.
- For testing, `GROK_SYNC_THROTTLE_MS`, `GROK_SYNC_NO_REPLY_MS` and `GROK_SYNC_TIMER_MS` override the 5 min, 3 min and 15 min.
- An inbox file whose `id` is already in the store is deleted and ignored: no duplicate message and no unread dot. Resending a reply the app already has is harmless.

### Adding to-dos (inbox)

A bot adds a to-do by writing an inbox file with `"kind": "todo"`, in the same folder and the same way as replies. Example (fake values):

```json
{
  "kind": "todo",
  "id": "fake-todo-0001",
  "title": "Fake: renew the demo domain before it lapses",
  "priority": "urgent",
  "why": "Fake reason: the sample domain expires Friday",
  "description": "Fake notes: use the shared sample account.",
  "due": "2026-12-12",
  "from": "Chief of Staff",
  "thread_id": "t1796245573077",
  "links": [
    { "label": "Fake registrar page", "url": "https://example.com/fake-registrar/renew" },
    { "threadId": "t1796245573077", "messageId": "m1796245600000" }
  ],
  "created_at": "2026-12-10T17:30:00Z"
}
```

- `id` (required): dedupe key. A to-do whose `id` the app has already received (in the last 30 days) is skipped, even if Noah has completed or deleted it.
- `title` (required): non-empty text.
- `priority`: `unsorted`, `urgent`, `medium` or `later`; default `unsorted`. Urgent to-dos also show in the Urgent column and count toward its limit of 3.
- `why`: one line shown under the title in Detail. `description`: the to-do's notes, as Markdown (see [To-dos](#to-dos)); the Chief of Staff format is `Ask: …`, `Context:` with bullets or A/B/C options, `Who's waiting:`, `Where it came from:`, `Next step:` and `Links:` with `- [Label](https://…)` lines. `due`: `YYYY-MM-DD`.
- `from`: the bot's name, shown as a badge on the to-do (default `Bot`).
- `quick`: optional boolean; `true` puts it in Quick Wins. A file whose `id` is already in the list changes only its `quick` (everything else is ignored, as for any duplicate), and `{ "kind": "todo", "id": "fake-todo-0001", "quick": true }` alone is enough for that; such a file for an id not in the list is skipped.
- `person`: optional display name. A to-do with `person` stays in `todos.json` and also shows on the Follow-ups board under that person, with a To-do tag. Editing, commenting, or checking it off on either board changes the same record.
- `links`: `{ label, url }` (an `http(s)` URL, opened in the browser) or `{ threadId, messageId? }` (a link in Detail, labeled `label` or "Open chat message", that opens the message). `thread_id` is a shortcut for a thread link.
- `created_at` (required): ISO 8601.
- An invalid `priority`, `due` or `created_at`, a missing `id` or `title`, or a badly shaped field moves the file to `inbox/rejected/`. A to-do never shows in a chat thread; one with a `thread_id` counts as a reply there for the `no-reply` sync.

### Adding follow-ups (inbox)

A follow-up is something to raise with a person next time Noah meets them. Chief of Staff adds one with an inbox file with `"kind": "followup"`, in the same folder and the same way as replies. Example (fake values):

```json
{
  "kind": "followup",
  "id": "fake-followup-0001",
  "person": "Alex Example",
  "title": "Fake: ask how the sample launch retro went",
  "why": "Fake reason: Alex ran the demo retro last week",
  "description": "Ask:\nHow did the fake retro go, and is a second session needed?\n\nContext:\n- Sample notes from the demo thread\n\nLinks:\n- [Fake retro doc](https://example.com/fake-retro)",
  "links": [
    { "label": "Fake retro doc", "url": "https://example.com/fake-retro" },
    { "threadId": "t1796245573077", "messageId": "m1796245600000" }
  ],
  "from": "Chief of Staff",
  "thread_id": "t1796245573077",
  "priority": "medium",
  "due": "2026-12-18",
  "created_at": "2026-12-14T17:30:00Z"
}
```

- `kind` (required): `"followup"`.
- `id` (required): non-empty. A later file with the same `id` replaces that follow-up's fields (person, title, why, description, links, from, priority, due, created_at), keeping whether it's done or dropped; send every field again, since a field left out is removed. A follow-up Noah deleted stays deleted (its `id` is remembered for 30 days).
- `person` (required): the person's display name, e.g. `"Alex Example"`; follow-ups are grouped by it (ignoring case and extra spaces).
- `title` (required): non-empty text. `created_at` (required): ISO 8601; ordering is newest first by it.
- `why`, `description`, `from`, `thread_id`, `links`, `priority`, `due`: optional, exactly as for to-dos (`description` in the same Chief of Staff Markdown format; `from` defaults to `Bot`; `thread_id` adds a link back to that chat; `priority` is `unsorted`, `urgent`, `medium` or `later`, default `unsorted`; `due` is `YYYY-MM-DD`). A follow-up file is a to-do file plus `person`, and shows the same way. `quick` is ignored (Quick Wins are to-dos only).
- `origin` (optional string): where a mention came from, like `Linear`, `Slack` or `GitHub`. Shown as a tag on the row. Separate from `source` / `from`.
- `needs_attention` (optional boolean) and `mentioned_at` (optional ISO time): when someone tagged Noah. The row shows a pink time bubble (`2:01 PM` today, otherwise `Dec 21, 2:01 PM`) until Noah clicks Mark addressed, checks it off, or drops it. Opening the row does not clear it. If `mentioned_at` is omitted, the bubble uses `created_at`. The Follow-ups rail badge counts these open items plus unread / not-addressed follow-up chat messages.
- A missing or badly shaped field moves the file to `inbox/rejected/`. Logs: `inbox: accepted follow-up <id> for <person> from <from>` or `inbox: updated follow-up <id> …`.

### Checking off and editing to-dos and follow-ups (inbox)

When Noah asks Chief of Staff to check off (or reopen) a to-do or follow-up, or to change a to-do, it writes an inbox file with `"kind": "todo_update"` or `"kind": "followup_update"`, in the same folder and the same way as replies. It works for any item in the list, including ones Noah added by hand; messages from the To-do and Follow-up chats carry every item's `id` (see `context.items` in [Sending to Chief of Staff](#sending-to-chief-of-staff)), and so does the daily backup. Examples (fake values):

```json
{
  "kind": "todo_update",
  "id": "todo-1797000000000",
  "done": true,
  "thread_id": "todo-chat",
  "created_at": "2026-12-15T04:00:00Z"
}
```

```json
{
  "kind": "todo_update",
  "id": "todo-1797000000000",
  "title": "Fake: renew the sample domain this week",
  "priority": "urgent",
  "due": "2026-12-19",
  "why": null,
  "add_links": [
    { "label": "Fake renewal page", "url": "https://example.com/fake/renew" },
    { "threadId": "t1797000000000", "messageId": "m1797000000001" }
  ],
  "thread_id": "todo-chat",
  "created_at": "2026-12-15T04:05:00Z"
}
```

- `kind` (required): `"todo_update"` for a to-do, `"followup_update"` for a follow-up.
- `id` (required): the item's `id`.
- `followup_update`: at least one of `done` or `needs_attention` (booleans). `done: true` checks it off and clears `needs_attention`; `needs_attention: false` marks the mention addressed without checking it off.
- `todo_update`: at least one of these, and only the ones present change:
  - `done`: `true` checks it off exactly like Noah's checkbox (it moves to Done with `done_at` set to now; a quick win then asks "Took more than 10 min?" in Quick Wins); `false` reopens it (`done_at: null`).
  - `title`: non-empty string (trimmed).
  - `description`, `why`: string (trimmed); `""` or `null` clears it.
  - `priority`: `unsorted`, `urgent`, `medium` or `later`.
  - `due`: `YYYY-MM-DD`; `""` or `null` clears it.
  - `quick`: `true` makes it a quick win, `false` takes it out of Quick Wins (saved as `quick: false`, like Noah's toggle).
  - `person`: display name, so the to-do also shows under that person on Follow-ups; `null` clears it and removes it from Follow-ups.
  - `links`: replaces all its links (`{ "label", "url" }` with an http(s) URL, or `{ "threadId", "messageId"? }`); `[]` removes them.
  - `add_links`: same shapes, appended after its links, skipping any it already has (a URL link by `url`, a thread link by `threadId` and `messageId` together). Not allowed together with `links`.
- Everything else about the item stays exactly as it was: comments, its place in the list (`order`), `dropped_at`, `created_at`, `source`, and `done_at` unless `done` is given. `updated_at` becomes now only when something actually changed.
- `thread_id`, `created_at`, `from`: optional and ignored, except that `thread_id` counts as a reply in that chat for the missed-reply sync.
- An update that changes nothing (the item already has those values, every `add_links` link is already there) is left alone, so a resent file changes nothing.
- An `id` not in the list (never added, or deleted) moves the file to `inbox/rejected/` (`no to-do with id … (never added, or deleted)`); nothing is created, so a deleted item never comes back. A badly shaped file is rejected the same way, with the reason: `missing id`, `nothing to update (…)`, `done must be true or false`, `title must be a non-empty string`, `description must be a string or null`, `invalid priority "asap"`, `invalid due "…" (YYYY-MM-DD, "" or null)`, `quick must be a boolean`, `links and add_links can't both be set`, `add_links must be an array of …`.
- Several update files in one batch apply in order, after any new to-dos or follow-ups in the same batch, so a file can change an item added alongside it. The open app shows the change at once.
- Logs: `inbox: to-do <id> updated (title, add_links)`, `inbox: to-do <id> already has done, no change`, `inbox: follow-up <id> checked off`, `inbox: follow-up <id> reopened`, `inbox: follow-up <id> already done, no change`.

### To-do backup

Once a day main POSTs the whole `todos.json` and `followups.json` to the same webhook, with the same `Authorization: Bearer <webhookKey>` header:

```json
{
  "type": "todo-backup",
  "created_at": "2026-12-10T17:40:00.000Z",
  "todos": {
    "updated_at": "2026-12-10T17:39:12.000Z",
    "items": [
      { "id": "fake-todo-0001", "title": "Fake: renew the demo domain", "priority": "urgent", "created_at": "2026-12-10T17:30:00Z", "updated_at": "2026-12-10T17:30:00Z", "done_at": null, "source": "Chief of Staff" }
    ],
    "received": [{ "id": "fake-todo-0001", "at": "2026-12-10T17:30:00Z" }]
  },
  "followups": { "updated_at": "2026-12-10T17:38:00.000Z", "items": [], "received": [] }
}
```

- `todos` and `followups` are `todos.json` and `followups.json` as on disk (see [Where data lives](#where-data-lives)), minus dropped items (those with `dropped_at`); the `type` stays `"todo-backup"`.
- On launch it sends one if the last successful backup is 24 h old or more (or there has never been one), then checks hourly. The time of each success is kept in `backup-state.json`. A failed POST retries like sync (30 s, 1, 2, 4 min), then waits for the next hourly check. It runs in main and never blocks the UI. Logs: `backup: todos (N items), followups (M items) -> HTTP <code>`, or `backup: skipped (...)`.
- The bot side saves each backup under `/workspace/grok-interface-todo-backups/` and keeps 14 days of them. That's Chief of Staff's job, not the app's.
- For testing, `GROK_BACKUP_INTERVAL_MS` replaces the 24 h (checks then run that often, at most hourly).

## Draft cards (Slack and other outgoing messages)

The inbox carries only message text, so Grok Bot's native draft cards don't reach the app. Instead, Chief of Staff puts the draft in a fenced block in the reply's `text`; the app shows it as a card. Give Chief of Staff this format:

````markdown
Here's the reply for the widget thread:

```slack-draft
to: @maria
channel: #widget-team
thread: 1712345678.000100
url: https://example.slack.com/archives/C01FAKECHAN/p1712345678000100

Hi Maria, the *export* fix ships Friday.

- CSV first
- XLSX next week
```
````

- Open the block with ```` ```slack-draft ```` on its own line and close it with ```` ``` ````. If the body itself contains a ```` ``` ```` line, use a longer fence (```` ````slack-draft ```` … ```` ```` ````); the block ends at the first line that is exactly the opening fence. `~~~` fences work too.
- Fields come first, one per line: `to:` (person), `channel:`, `thread:` (thread timestamp or link), and optional `url:` (aliases `link:` and `thread_url:`) as the Slack thread permalink. All are optional; give at least `to:` or `channel:`. Unknown lines end the fields, so the body may start right after them; a blank line after the fields is optional and not part of the body. Only `http://` or `https://` values are kept for `url:`.
- When the card has `thread:`, the header's `thread <timestamp>` is a link if a URL can be resolved: `url:` first, then `thread:` if it is already an http(s) URL, then a Slack archive permalink in the same conversation (`https://<host>.slack.com/archives/<channel>/p<digits>`, including a `thread_ts=` match). A matching permalink is normalized to `…/p<timestamp without the dot>`. If none of those exist, the timestamp stays plain text. The app never invents a workspace.
- Everything after the fields is the body, sent exactly as written (Slack formatting included). Leading and trailing blank lines are dropped. The card shows it formatted the way Slack would: `<https://url|label>`, `<https://url>`, `[label](https://url)` and plain URLs as links (http, https and mailto only; anything else stays as typed), `<@U0FAKE123>` mentions as name pills, `*bold*`, `_italic_` (not inside words like `foo_bar`), `~strike~`, `` `code` ``, ```` ``` ```` code blocks, `•` / `-` / `*` bullets and `>` quotes. Edit shows, and Send sends, the raw text, including the raw mention tags. The sent message in the chat ("Send this exact Slack message to …:" with the body quoted) shows the body the same way, in a quote under that line; its stored and sent text is unchanged.
- For other channels use `message-draft` with a `via:` field, for example `via: Email` and `to: ops@example.com`. Without `via:` it reads "outgoing".
- A message can hold several drafts, plus normal text around them. The text renders as usual and the cards follow it, in order. Previews (the "Not addressed" panel, reply quotes) show that text, or "Slack draft to @maria" when the message is only drafts.

The card shows the destination and the body, with:

- **Send**: posts the card's current text (edited or not) as a reply to the bot message (with `reply_to`) reading `Send this exact Slack message to @maria in #widget-team, in thread 1712345678.000100:`, a blank line, then the body with every line quoted as `> line` (an empty line is a bare `>`). Removing one `> ` (or a bare `>`) from each line gives the exact text back. If you edited the draft, the edited text is sent.
- **Edit**: turns the body into a text box. Shift+Enter adds a line; Enter or Done ends editing. The edited text is saved with the message (`draftEdits`, next to the untouched original in `text`) as you type and on blur, so it survives new messages, a restart and a Discard. Until it's sent the card shows "Edited, not sent".
- **Share edit** (only while the edit is unsent and Chief of Staff hasn't seen it): opens a comment box under the buttons (`Explain what you want to change...`). **Send and Share Edit** (or Cmd+Enter / Ctrl+Enter) posts `Current edited version of the draft card, not approved to send yet:`, a blank line and the edited text in a fenced block. A non-empty comment follows a blank line, then `Review this edit, incorporate this feedback, and re-present the updated draft card:` and the comment. An empty comment posts the edited draft only. **Cancel** or Escape closes the box without sending. It never sends anything to Slack. Chief of Staff should review the edit, incorporate any feedback, and re-present the updated draft card.
- Your next normal chat message in the thread starts with that same block for each unsent, unshared edit, then a blank line and your message, exactly as shown in your bubble. A shared edit isn't attached again until you change it.
- **Discard**: posts `Discard this draft.` as a reply to the bot message. When the message has several drafts it names the one: `Discard this draft (to @maria).`

After Send or Discard the card shows "Send requested" or "Discarded" and its buttons are disabled; that is saved on the message (`draftActions`), so it survives restarts. The app never sends anything to Slack itself; Chief of Staff does when it gets the reply. Draft replies don't count as answering open decisions. Acting on the message's last open draft clears a manual "Not addressed" flag on it.

## Data model

**Thread**: id, title, createdAt, named? (true once you rename it; inbox titles then leave it alone), markedUnread? (set by "Mark as unread", removed when you open the thread), pinned? (true while the conversation is pinned), fileStatuses? (by canonical file name: `{ status: 'draft' | 'waiting' | 'ready' | 'filed' | 'dropped', linearKey?, updatedAt? }`, from inbox `file_statuses` or the header's status pills)

**Message**: id, threadId, author ('me' | 'bot'), kind ('fyi' | 'decision' | 'chat'), text, createdAt, status, options?, multi?, needsReply? (from inbox `needs_reply`), from?, delivery? ('sending' | 'sent' | 'failed'), botStatus? ('building' | 'researching', from the inbox `status` field), replyTo? ({ id, from, text } of the message you answered), notAddressed? (true while you have a bot message marked "Not addressed"), markedAddressed? (true after "Mark addressed"; the automatic not-addressed rules skip it), answers? (answers you sent from the question boxes, by list item: `{ i4: "…" }` where `i4` is the 4th top-level item), answersFor? (on your message: the id of the bot message whose question boxes it answered; such messages don't count as a later reply), draftActions? (what you did with each draft card in a bot message, by draft: `{ d1: { action: 'send', text } }` or `{ d2: { action: 'discard' } }`, where `d1` is the first draft), attachments? (images, PDFs, or videos: `[{ path, name, mime, width?, height? }]` with absolute paths in `attachments/` or `inbox/`; see [Attachments](#attachments))

**Status**:
- FYI: `{type: 'fyi', read: boolean}`
- Decision: `{type: 'decision', answered: boolean, choice?: string}`
- Chat: `{type: 'chat'}`

## Scripts

Root `package.json` scripts:

- `npm run setup` installs root, Electron, and renderer dependencies, builds the renderer, and renames the Electron app on macOS
- `npm run dev` starts the Vite renderer and Electron
- `npm run dev:renderer` starts only the renderer
- `npm run dev:electron` starts only Electron
- `npm run build:renderer` builds the renderer
- `npm run typecheck` typechecks Electron and the renderer
- `npm test` runs the Electron and renderer tests
- `npm run install-launcher` installs the macOS Spotlight launcher

Each `scripts/check-*.mjs` file is a standalone check. Run one with `node scripts/check-….mjs`, or run them all after typecheck. `TZ=America/New_York` is the timezone the time-format checks expect.
