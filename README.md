# grok-interface

Desktop app for managing Grok Bot conversations. A front end that organizes conversation threads into a queue with open decisions at the top.

## What it does

- Two-pane layout: thread queue on the left, conversation on the right
- Open decisions appear first in the queue with a count badge
- Click a thread to view its messages
- Create new discussions with the "New discussion" button
- Send messages in the composer at the bottom
- Answer decision messages by clicking option buttons
- FYI messages automatically mark as read when you open their thread
- Dock/taskbar badge shows total open decisions

## Current state

This is the first PR: a minimal working app with fake data in memory only. No backend or Grok Bot integration yet. The data model has a clear seam where a backend will plug in later.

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

Or run just the renderer in a browser:

```bash
npm run dev:renderer
```

Then open http://127.0.0.1:5173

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
  main.js           Window setup, dock badge
  package.json
  tsconfig.json

renderer/           React + Vite renderer
  src/
    data/           Data model and state
      types.ts      Thread, Message, AppState types
      store.ts      Initial data and helpers
    components/     React components
      ThreadList.tsx
      ThreadView.tsx
    App.tsx         Main app component
    App.css         Styles
    main.tsx        Entry point
  index.html
  package.json
  vite.config.ts
  tsconfig.json
```

## Data model

**Thread**: id, title, createdAt

**Message**: id, threadId, author ('me' | 'bot'), kind ('fyi' | 'decision' | 'chat'), text, createdAt, status

**Status**:
- FYI: `{type: 'fyi', read: boolean}`
- Decision: `{type: 'decision', answered: boolean}`
- Chat: `{type: 'chat'}`

State lives in memory only. The store module provides `createInitialState()` with example data.

## Where data lives

**macOS:** `~/Library/Application Support/Grok Interface/store.json`

Your threads and messages are saved to this JSON file. To reset the app to its initial state, quit the app and delete this file.

## What's next

- Backend service to persist threads and messages
- Grok Bot webhook integration to receive decisions and FYI notices
- Send answers back to Grok Bot
- Real notifications for new messages
- Multi-select decision options
- Better dock badge logic based on actual state changes
