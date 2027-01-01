# Grok Interface

Desktop app that gathers Grok Bot conversations in one place so you can see what needs you, answer it, and keep track of the rest.

## The problem

If you run several Grok Bots, their messages, decisions, questions, to-dos, follow-ups, and ticket drafts get scattered across chats and are easy to lose track of. A thread that still needs an answer can sit next to one that is already done, and a ticket draft or an outgoing Slack reply can disappear into a long conversation.

## The solution

Grok Interface collects those bot conversations into one queue, puts what needs your attention first, and lets you answer, review files, and track to-dos and follow-ups from there. It talks to Chief of Staff, which sends replies back into the app.

The app runs on your desktop. What you send goes out through Chief of Staff, and replies come back into the same threads.

## Main areas

**Left rail.** Three tabs: To-dos, Chats, and Follow-ups. A count on a tab means something there is waiting on you.

**Chats queue.** Threads that need you sit at the top. Unread replies are marked. You can search messages, start a new discussion, rename a thread, and pin a conversation so it stays in a Pinned section at the top.

**Conversation.** The open thread, with replies, decisions, question cards, and draft cards. Type a message, attach images, PDFs, or videos, or reply to an earlier one.

**Not addressed.** A panel beside the conversation lists the messages in this thread that still need you. Click one to jump to it.

**To-dos.** A list by priority, with detail and a chat for asking the bot to add or update items. Urgent items also show beside Chats.

**Follow-ups.** The same kind of list, grouped by person, for things to raise next time you meet them. Its chat can ask the bot to schedule a call.

**Files and tickets.** Ticket, PR, and plan names in a chat open in a side panel. You can edit them, compare a rewrite with the current version, and see which tickets are still unfinished.

## How it's built

Grok Interface is a desktop app. Electron runs the window and the main process. The screens are React, built with Vite.

There is no app server and no cloud database. Threads, to-dos, follow-ups, settings, and attachments stay on this computer as files in the app's user data folder, mostly JSON.

When you send a message, the app posts it to Chief of Staff's webhook. The bot writes replies as files in an inbox folder in that same data folder, and the app picks them up. If a reply never arrived, the app can ask Chief of Staff to send missed ones again.

## Features by pane

### Chats

- Threads that need an answer stay at the top until you reply or mark them addressed.
- Open decisions and question lists get answer cards, so you can reply without rewriting the question.
- Slack and other outgoing drafts show as cards you can edit, send, or discard.
- Reply to an earlier message, fork a thread, or turn a message into a to-do.
- Search across chats, and find text inside the open thread.
- Ticket and plan files open beside the chat. See files lists every file that thread mentions, with a status for each ticket.
- The composer keeps a draft per thread, and a short undo window lets you take back a send before it goes out.
- Right-click a message for Reply, or for bro when you want the last answer restated in simpler words. Cmd+B does the same in the open chat.
- Failed sends stay in the thread so you can retry or copy them.

### To-dos

- Add items, set priority, due dates, and quick wins, and drag to reorder.
- Detail shows notes, links, comments, and a link back to the chat the item came from.
- The to-do chat is where you ask the bot to add, change, or check an item.
- Old open items ask whether you are still doing them.
- From a to-do chat message, Start a new chat opens a Chats thread seeded with just that message.

### Follow-ups

- Items are grouped by person. Mentions that tagged you stay marked until you address them.
- Schedule a call or meeting from an item or a person's header.
- Calendar opens the week of a date the bot last mentioned.
- The follow-up chat is where you ask the bot to add or change follow-ups.
- Start a new chat works here the same way as in the to-do chat.

### Files

- Click a ticket, PR, or plan name to open it in the side panel and edit it.
- See the diff against the saved current version when there is one.
- Open the file or its diff in Cursor when you want the editor instead.
- If a file is not on disk yet, clicking it asks the bot to save it, then the panel opens when it arrives.
- Approve a ticket or plan from the side panel. If the file changes afterward, the app shows that it changed since you approved it.

You can also change message colors and chat width from the Aa button, and the dock badge shows how many messages still need you.

## Installation

You need Node.js and npm. This repo does not pin a Node version. The Spotlight launcher and the menu-bar rename are macOS-only.

```bash
git clone https://github.com/nbarshain/grok-interface.git
cd grok-interface
npm run setup
npm run dev
```

`npm run setup` installs dependencies and builds the UI. `npm run dev` starts the app. There is no script that packages a standalone app; `npm run build:renderer` only builds the UI.

On a Mac, `npm run install-launcher` adds a `Grok Interface.app` launcher. Opening it from Spotlight, the Dock or a Logi Options+ **Open application** action starts the app from this repo, or brings its window to the front if it's already running.

For the bot, create a webhook routine on Chief of Staff and save its URL and secret in the app's Settings. Copy [BOT_INSTRUCTIONS.md](BOT_INSTRUCTIONS.md) into the bot. The full setup is in [AGENTS.md](AGENTS.md).

Optional: a Slack app made from [slack-app-manifest.json](slack-app-manifest.json) adds a **Send to Grok Interface** message shortcut. It opens a new discussion with a link to that message, over Socket Mode, so no server or public URL is needed. See [Slack message shortcut](AGENTS.md#slack-message-shortcut).

## For bots

The full technical reference is [AGENTS.md](AGENTS.md). The copy-paste bot contract is [BOT_INSTRUCTIONS.md](BOT_INSTRUCTIONS.md).
