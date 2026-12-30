# Bot instructions for grok-interface

Copy this file into your Grok Bot's instructions (and its webhook routine's prompt). It's the contract between the bot and the app: what the app sends, what the bot writes back, and how to format replies so the app's cards work. [AGENTS.md](AGENTS.md) has the full technical reference; everything here matches it and the code (`electron/inbox.js`, `electron/main.js`, `renderer/src/data/questionItems.ts`).

All examples use fake values. `<userData>` is the app's data folder: on macOS, `~/Library/Application Support/Grok Interface/`.

## 1. Setup

1. **Webhook routine.** Create a webhook routine on your bot. In the app, open Settings (the gear button) and save the routine's URL as **Webhook URL** and its secret as **Webhook key**; they're stored in `<userData>/config.json` (mode 600). Every POST carries `Authorization: Bearer <webhook key>` and `Content-Type: application/json`.
2. **File access on the user's computer.** The bot needs:
   - read/write on `<userData>/inbox/`, where it drops replies (macOS: `~/Library/Application Support/Grok Interface/inbox/`);
   - read on `<userData>/attachments/`, where the user's images, PDFs, and videos are;
   - read/write on the folders for proposed files and plans (section 5), if it writes those.

## 2. What the webhook receives

Tell POSTs apart by their fields. A body with no `type` is a chat message. A body with `"type": "retitle"` means the app rejected a thread title: use `thread_id`, the rejected `title`, and the `text` snippet to choose a 2-6 word subject title, then update that thread through the inbox with `"rename": true`.

### Chat messages

```json
{
  "thread_id": "t1797000000000",
  "message": "Fake: can you draft the sample release notes?",
  "message_ids": ["m1797000000100"],
  "context": {
    "thread_title": "Fake release notes",
    "recent": [{ "role": "assistant", "text": "..." }, { "role": "user", "text": "..." }]
  }
}
```

- `context.recent` is up to the last 10 earlier messages in the thread (`user` / `assistant`).
- The app holds each send for 10 seconds, so messages typed back to back arrive as one POST: `message` joins them with blank lines and `message_ids` lists them all. If the user's earlier messages in the thread haven't had a reply yet, `continues: { message_ids, text }` holds them; treat the new POST as a follow-up to them.
- **Newer-message rule:** keep track of active runs per thread. Before an older run posts its reply, it checks whether a newer message arrived in the same thread; if one did, it folds the new message into its answer (or hands off to the newer run) instead of posting a stale reply.
- A message whose text is exactly `/bro`, sent on its own or as a reply, means: Restate your last message (or the replied-to message). Stop using jargon and speak coherently. State it more simply and concisely, like one human talking to another.
- `reply_to: { id, from, text }` means the user is answering that message. `message` always starts with the user's own text. If the whole outbound text stays within 4,000 characters, a `---` divider and a `> … wrote:` quote of the replied-to message follow. If it would be longer, the quote is not inlined or truncated: `reply_context_file` is the absolute path of a markdown file in `<userData>/attachments/` with the full replied-to message, a line after the user's text points at that file, and `reply_to.text` is a short preview plus that path. Read `reply_context_file` when it is present.
- The first message in a forked thread puts the user's new message first. `forked_from: { thread_id, title }` names the original thread. If the copied history is short, it follows the message after a `---` line. If it is long, `fork_context_file` is the absolute path of a markdown file in `<userData>/attachments/` with the full prior conversation, and a line after the message points at that file. Read that file; the webhook body does not contain the long history. A chat started from the To-do or Follow-up chat (`Start a new chat`) copies only that one message; `forked_from.thread_id` is `todo-chat` or `followup-chat`.
- Answers to a decision card arrive as text like `Answer to "<question>": B) Label` (or `Other: <typed text>`). Answers to an Open Questions card arrive as `Answers to your questions:` (`Answer to your question:` for one) followed by a bold `**N.** <question>` label and the answer for each.
- `thread_id: "todo-chat"` (with `topic: "todo-chat"`) is the To-dos tab's chat; `thread_id: "followup-chat"` (with `topic: "followup-chat"`) is the Follow-ups tab's chat. Both carry `context.items` (`open` and `recently_done`, with each item's `id`), so the bot can act on an item the user names. Reply with the same `thread_id`. A message that starts `Check progress on this to-do:` names one open item by title and id (and a source chat link when it has one); reply with whether it looks done or what its current status is.

### Attachments

The webhook carries text only, never file data. When a POST has `attachments`, each entry is a file on the user's computer; read it from there:

```json
"attachments": [
  { "path": "<userData>/attachments/0b6c3f7e-fake.png", "name": "Fake chart.png", "mime": "image/png" },
  { "path": "<userData>/attachments/1c2d3e4f-fake.pdf", "name": "Fake brief.pdf", "mime": "application/pdf" },
  { "path": "<userData>/attachments/9a8b7c6d-fake.mp4", "name": "Fake clip.mp4", "mime": "video/mp4" }
]
```

- An image: open the path with Read, as before.
- A PDF (`application/pdf`): open the path on the user's Mac with Read.
- A video (`video/mp4`, `video/quicktime`, or `video/webm`): copy the file into `/workspace` on your own computer, then watch it with your video tool.

### Sync (`type: "sync"`)

```json
{
  "type": "sync",
  "reason": "resume",
  "since": "2026-12-04T19:30:00.000Z",
  "knownReplyIds": ["fake-reply-0002"],
  "knownTodoIds": ["fake-todo-0001"],
  "knownFollowupIds": ["fake-followup-0001"]
}
```

A reply the bot failed to write (computer asleep or offline) never arrives, so the app asks. Resend every reply, to-do and follow-up from the `since` window whose `id` isn't in the matching `known…Ids` list, as a normal inbox file with the **same `id` and original `created_at`**. Resending something the app already has is harmless. If nothing is missing, do nothing: never post a reply to a sync.

### To-do backup (`type: "todo-backup"`)

Once a day the app POSTs `{ "type": "todo-backup", "created_at", "todos", "followups" }` (the user's whole to-do and follow-up lists). Save it silently, for example as one file per day in a backup folder that keeps the last 14 days. Never reply.

### Quick-win feedback (`feedback.type: "quick-feedback"`)

```json
{
  "thread_id": "todo-chat",
  "message": "Quick win done: \"Fake: rename the sample file\". Took more than 10 min: no.",
  "context": { "thread_title": "To-do chat", "recent": [] },
  "topic": "todo-chat",
  "feedback": { "type": "quick-feedback", "todo_id": "fake-todo-0002", "title": "Fake: rename the sample file", "took_over_10": false }
}
```

Use it to calibrate future `quick: true` flags (a quick win should take 10 minutes or less). No reply is expected.

### Missing-file requests

When the user clicks a file link that isn't on disk (shown red), the app sends a message in that thread like:

> `<file reference> isn't on disk (app: proposed file missing). Please save it to <path> and reply here. Don't open Cursor; the app opens it in its panel.`

Save the file at exactly that path, then reply in the thread; the app opens it in its side panel when the reply lands. A missing backup for a ticket rewrite asks for the current description to be saved, unchanged, at the given backup path.

### Scheduling follow-ups (`schedule`)

A "Schedule call" / "Schedule meeting" send has a top-level `schedule: { person, followup_ids, scope }` and the full follow-ups in `context.followups`. Propose a few times, and create the event only after the user OKs a slot. Include a video-conference link (for example Google Meet) on the event, and check it's attached before confirming.

## 3. Writing replies to the inbox

Write one JSON file per reply into `<userData>/inbox/`: write `<id>.json.tmp`, then rename it to `<id>.json` (the app ignores `*.tmp`, so it never reads a half-written file). Use a fresh unique `id` per reply. If the computer is asleep or offline and the write fails, post the reply in the bot's main chat instead; the next sync asks for it again.

```json
{
  "id": "fake-reply-0001",
  "thread_id": "t1797000000000",
  "kind": "chat",
  "text": "Fake: here are the sample release notes.",
  "from": "Chief of Staff",
  "created_at": "2026-12-18T06:00:00Z"
}
```

- **Required:** `id`, `thread_id`, `kind` (`"chat"`, `"decision"` or `"fyi"`), `text`, `created_at` (ISO 8601). A file missing one is moved to `inbox/rejected/`.
- `from`: the sender name shown on the message.
- `options`: decisions only, an array of strings (one button each). `multi: true` lets the user pick several.
- `needs_reply: true`: any non-decision kind; the message counts as waiting on the user until they reply.
- `status`: `"building"` or `"researching"` on interim progress updates; leave it off the final reply (that clears the indicator).
- `title`: names a new thread, or renames one still called "New discussion" / "New thread". A title names the thread's subject: what the user is asking about or deciding, e.g. "Angelo's remote punch acknowledge ticket" or "Timecard acknowledge button". Keep it short (about 2-6 words). A title can never include "Slack thread" or other source/format labels such as "Slack question", "Linear ticket", "Pasted link" or "Question". Read what the link or paste is about and name that subject, for example 'Carry-over removal and punch clearing' rather than "Brachie's Slack thread question". If a rejected title arrives, the app keeps the old title and POSTs a webhook ping with `"type": "retitle"`, `thread_id`, the rejected `title`, and a short `text` snippet; reply by updating that thread through the inbox with a subject title and `"rename": true`. Threads the user renamed are left alone unless the user asked the bot to rename it; then add `"rename": true`.
- `attachments`: images, PDFs, or videos to show in the message, `[{ "path": "<absolute path>", "name": "Fake chart.png" }]`. Put the file in `<userData>/inbox/` (any name not ending in `.json`) or `<userData>/attachments/`. Allowed: png, jpg, gif, webp, pdf, mp4, mov, m4v, and webm.
- `file_statuses`: see section 5.
- `slack_users`: optional object of Slack user id to display name, e.g. `{ "U0FAKE123": "Alex Example" }`. On every reply whose `text` or `slack-draft` mentions a user as `<@U…>` or `<@U…|label>`, include `slack_users` for each of those ids, with the name from Slack's users lookup. Keys must match `^[UW][A-Z0-9]{6,}$`. Values must be non-empty names of at most 80 characters. Bad entries are ignored and the reply still arrives. The app stores the map in `<userData>/slack-users.json` and shows `@Name` in place of the raw tag. A name the user typed in the app is kept when a later reply sends a different one. Leave the raw `<@U…>` tags in the draft body: Send, Edit, and Share edit pass that text through unchanged so Slack still notifies the person.
- Replies in `todo-chat` and `followup-chat` show only in those tabs' chats.

## 4. Formatting so the app's cards work

### Open Questions: end every question with `?`

The app turns a message's questions into answer boxes, one per item, when they're:

- top-level list items (numbered or bulleted),
- numbered sections, a paragraph opening with bold `**1. Title**` or a heading `### 1. Title` (the section includes the paragraphs and bullets under it),
- any other paragraph that asks something (a `?`, lettered options or a clear indirect question), with or without a list.

Write every decision or action item that needs the user's input as a real question ending in `?`, including inside numbered sections. Don't leave it as indirect or conditional prose ("If you want, I can…"); the app only catches a few clear indirect phrasings. For multiple choice, put each choice on its own lettered line: `A) …`, `B) …` (or `A.`, `(a)`); two or more make it a choice question with an optional "Other" box. Each paragraph that asks gets its own box, so keep one question per paragraph and don't end statements or rhetorical asides with `?`. Everything under a numbered section belongs to it until the next one, so a closing question only gets its own box after a list or outside a section.

```markdown
1. Should the fake release go out Friday or Monday?
2. Which banner copy should we use?
   A) Short version
   B) Long version

Want me to publish the fake draft after that?
```

```markdown
**1. Release date**
Should the fake release go out Friday or Monday?

**2. Banner copy**
Which version should we use?
A) Short version
B) Long version
```

### Draft cards: `slack-draft` blocks

Put every outgoing Slack (or other external) message in a fenced block so the app shows it with Send / Edit / Discard:

````markdown
Here's the reply for the sample thread:

```slack-draft
to: @sample-user
channel: #sample-channel
thread: 1712345678.000100
url: https://example.slack.com/archives/C01FAKECHAN/p1712345678000100

Hi, the *export* fix ships Friday.
```
````

- Header fields first, one per line: `to:`, `channel:`, `thread:` (all optional; give at least `to:` or `channel:`). The body follows and uses Slack formatting. Mention people with raw Slack tags such as `<@U0FAKE123>`, and send their names in the reply's `slack_users`.
- Optional `url:` (aliases `link:` and `thread_url:`) is the Slack thread permalink, `https://…`. The card's `thread <timestamp>` then opens that thread. If `url:` is omitted, the app also auto-links `thread:` from any Slack archive permalink already in the same conversation.
- If the body contains a ```` ``` ```` line, use a longer fence (```` ````slack-draft ```` … ```` ```` ````).
- For email or other channels use `message-draft` with a `via:` field (for example `via: Email`).
- Never send a draft until the user presses Send. Send posts back `Send this exact Slack message to …:` with the body quoted line by line (`> `); send exactly that text, which is the user's edited version if they edited it. Discard posts `Discard this draft.`
- **Send and Share Edit** is not a send. The user opens Share edit, may type feedback, then posts the edited draft as `Current edited version of the draft card, not approved to send yet:` plus the edited text in a fenced block. If they wrote feedback, a blank line follows, then `Review this edit, incorporate this feedback, and re-present the updated draft card:` and the comment. An empty comment posts the edited draft only, with no extra blank section. Review the edit, incorporate the feedback, and reply with a new draft card of the updated text. Do not send that draft to Slack or email until the user presses Send.

### Code

Use standard fenced code blocks (```` ``` ````) for anything the user may copy; the app adds a copy button to each.

## 5. Plans, tickets and their statuses

### File names

The app links these names anywhere in a message (clicking one opens it in the side panel, with a diff when there's a baseline). They live in fixed folders:

| File | Folder | Baseline for the diff |
| --- | --- | --- |
| `ticket-<name>-proposed-rewrite.md` | `~/rows/grok/tickets/proposed-versions/` | `~/rows/grok/tickets/backups/ticket-<name>-current.md` |
| `ticket-<name>-new.md` | `~/rows/grok/tickets/proposed-versions/` | none (a new ticket) |
| `pr-<name>-body-proposed.md` | `~/rows/grok/pr-descriptions/proposed-versions/` | `~/rows/grok/pr-descriptions/backups/pr-<name>-body-current.md` |
| `<name>.md` or `<name>.html` (feature plan) | `~/rows/grok/feature-plans/` | none |

`<name>` is letters, digits and dashes (plans may also use `.` and `_`). Write plans with their full path (`~/rows/grok/feature-plans/<name>.md`) so they always link. Save the current text as the `*-current.md` baseline before writing a rewrite, so the diff works.

### `file_statuses`

Each thread's header lists the files it mentions under "See files", with a status pill per ticket. A ticket that isn't Filed or Dropped shows on a darker-blue document badge (sidebar and See files), separate from the pink not-addressed count, so mark it Filed or Dropped once it's done. Add `file_statuses` to a reply (`chat`, `decision` or `fyi`) whenever you create, update, mark waiting or ready, file, or drop a tracked file:

```json
"file_statuses": [
  { "file": "ticket-fake-export-new.md", "status": "filed", "linear_key": "ABC-123" },
  { "file": "ticket-4242-proposed-rewrite.md", "status": "ready" }
]
```

- `status`: `draft`, `waiting`, `ready`, `filed` or `dropped`.
- `file`: one of the file names above (a folder in front is fine; plans as `feature-plans/<name>.md`).
- `linear_key` (optional, like `ABC-123`): the filed ticket's key; leave it off later and the saved key stays.
- Bad entries are skipped without rejecting the reply. The user can change a status by hand; your next status for that file wins.

## 6. To-dos and follow-ups

All of these are inbox files too, written the same way (`<id>.json.tmp` then `<id>.json`).

### Adding a to-do (`kind: "todo"`)

```json
{
  "kind": "todo",
  "id": "fake-todo-0001",
  "title": "Fake: renew the sample domain",
  "priority": "unsorted",
  "why": "Fake: the sample domain lapses next week",
  "description": "Ask: Renew the sample domain.\n\nContext:\n- Fake registrar account\n\nWho's waiting: Fake Team\n\nWhere it came from: the fake release thread\n\nNext step: log in and renew",
  "links": [
    { "label": "Fake registrar page", "url": "https://example.com/fake/registrar" },
    { "threadId": "t1797000000000", "messageId": "m1797000000100" }
  ],
  "from": "Chief of Staff",
  "thread_id": "t1797000000000",
  "created_at": "2026-12-18T06:00:00Z"
}
```

- **Required:** `id`, `title`, `created_at`.
- `id`: fresh and unique; never reuse one. An `id` the app has seen in the last 30 days is skipped, even if the user deleted that to-do.
- `priority`: `unsorted` (when unsure), `medium`, `later`, or `urgent` only for genuinely important or blocking items.
- Always include `why` (one line) and the relevant `links` (`{ label, url }` with an http(s) URL, or `{ threadId, messageId? }`).
- `due`: `YYYY-MM-DD`, only for an explicit date.
- `quick: true` for tasks of 10 minutes or less (they go to Quick Wins).
- `person`: set this when the to-do is about connecting with or raising something with a specific person, so it also shows under them in Follow-ups. It is the same to-do, not a second follow-up.
- `description`: Markdown in this shape: `Ask:`, `Context:`, `Who's waiting:`, `Where it came from:`, `Next step:`.

### Editing or checking off a to-do (`kind: "todo_update"`)

Never resend `kind: "todo"` to change a to-do. Send a partial edit; only the fields you include change, so the user's comments, order, dropped state and everything else stay intact:

```json
{
  "kind": "todo_update",
  "id": "fake-todo-0001",
  "priority": "urgent",
  "due": "2026-12-20",
  "add_links": [{ "label": "Fake renewal checklist", "url": "https://example.com/fake/checklist" }],
  "thread_id": "todo-chat",
  "created_at": "2026-12-18T06:10:00Z"
}
```

- `id` (required) plus at least one of: `done` (true checks it off, false reopens), `title`, `description`, `why`, `priority`, `due`, `quick`, `person`, `links` (replaces all), `add_links` (appends ones it doesn't have).
- `""` or `null` clears `description`, `why` or `due`; `person: null` removes it from Follow-ups; `links: []` removes the links.
- Never send `links` and `add_links` together (the file is rejected).
- An `id` that isn't in the list is rejected; nothing is created.

### Follow-ups (`kind: "followup"`, `kind: "followup_update"`)

A follow-up is something to raise with a person next time the user meets them:

```json
{
  "kind": "followup",
  "id": "fake-followup-0001",
  "person": "Sample Person",
  "title": "Fake: ask how the sample retro went",
  "why": "Fake: they ran the demo retro",
  "description": "Ask: How did the fake retro go?\n\nContext:\n- Fake notes",
  "links": [{ "label": "Fake retro doc", "url": "https://example.com/fake/retro" }],
  "from": "Chief of Staff",
  "thread_id": "t1797000000000",
  "created_at": "2026-12-18T06:00:00Z"
}
```

- The app requires `id`, `person`, `title` and `created_at`; always include `why`, `description`, `links`, `from` and `thread_id` too.
- Optional mention fields: `origin` (where the conversation happened, like `"Linear"`, `"Slack"`, `"GitHub"`, or any other source string; this is separate from `from` / `source`, which name the author or bot), `needs_attention` (`true` when someone tagged the user and it still needs a look), and `mentioned_at` (ISO time that mention came through). If `needs_attention` is `true` and `mentioned_at` is omitted, the app uses `created_at`.
- When someone tags the user in a conversation (Linear, Slack, GitHub, or anywhere else), store it as a `kind: "followup"` under that person's name with `origin`, `needs_attention: true`, and `mentioned_at`.
- A later `followup` file with the same `id` replaces all its fields (a field left out is removed), so send every field again. A follow-up the user deleted stays deleted.
- To check one off, reopen it, or clear needs attention without touching anything else: `{ "kind": "followup_update", "id": "fake-followup-0001", "done": true, "created_at": "2026-12-18T06:20:00Z" }` or `{ "kind": "followup_update", "id": "fake-followup-0001", "needs_attention": false }`. At least one of `done` or `needs_attention` is required. Checking off (`done: true`) or dropping a follow-up also clears `needs_attention`. Opening the follow-up does not.
