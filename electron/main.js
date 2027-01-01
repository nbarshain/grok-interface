const { app, BrowserWindow, clipboard, ipcMain, Menu, powerMonitor, protocol, screen, shell } = require('electron');
const { contextMenuTemplate } = require('./contextMenu');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const crypto = require('crypto');
const { diffTarget, filesExist, findCursorCli, OPEN_RESULT } = require('./diffTargets');
const { restoreWindowState } = require('./windowState');
const { createSyncer, SYNC_NO_REPLY_MS, SYNC_THROTTLE_MS, SYNC_TIMER_MS } = require('./sync');
const { createRetitleGuard, requestRetitle } = require('./retitle');
const { applyDoneUpdates, applyTodoUpdates, isSourceTitle, mergeFileStatuses, mergeInboxFollowups, purgeDropped, mergeInboxTodos, replyTitle, TODO_EDIT_FIELDS, UPDATE_KINDS, validateReply } = require('./inbox');
const { mergeBotSlackUsers, readSlackUsers, setAppSlackUser, slackUserNames } = require('./slackUsers');
const { checkOwner, createSlackSocket, slackPermalink } = require('./slackShortcut');
const { BACKUP_CHECK_MS, BACKUP_EVERY_MS, createBackup } = require('./backup');
const { watchTextFile } = require('./fileWatch');
const { createApprovals } = require('./approvals');
const { writeForkContext, writeReplyContext } = require('./forkContext');
const { Readable } = require('stream');
const { ATTACH_MIME, byteRange, cleanAttachments, extOf, IMAGE_SCHEME, imagePathFromUrl, isInside, maxBytesFor, sniffAttachment } = require('./attachments');

// Attachments reach the renderer only through this scheme, which serves files inside the attachments and inbox folders.
protocol.registerSchemesAsPrivileged([{ scheme: IMAGE_SCHEME, privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } }]);

/**
 * The To-dos and Follow-ups tabs' chats: their messages have no thread record, so they never show in Chats. Same ids
 * as renderer/src/data/todoPane.ts.
 */
const PANE_CHAT_IDS = ['todo-chat', 'followup-chat'];

// The dev script sets --experimental-websocket for the Slack shortcut's socket (slackShortcut.js); child processes don't need it.
if (process.env.NODE_OPTIONS) {
  const rest = process.env.NODE_OPTIONS.replace('--experimental-websocket', '').trim();
  if (rest) process.env.NODE_OPTIONS = rest;
  else delete process.env.NODE_OPTIONS;
}

const isDev = !app.isPackaged;
const RENDERER_PORT = process.env.RENDERER_PORT || 5173;
const BASE_URL = isDev
  ? `http://127.0.0.1:${RENDERER_PORT}`
  : `file://${path.join(__dirname, '../renderer/dist/index.html')}`;

const DEFAULT_WEBHOOK_URL =
  'https://api2.cursor.sh/automations/webhook/96d26888-31ba-5683-8d64-c05ee709975a';
const INBOX_POLL_MS = 5000;

/** @type {BrowserWindow | null} */
let win = null;

/** @type {{ threads: any[], messages: any[] } | null} */
let store = null;

/**
 * todos.json or followups.json as { updated_at, items, received }. The renderer owns the items' shape
 * (data/todos.ts); `received` (bot item ids, kept 30 days) is main's alone.
 * @param {string} name
 */
function listFile(name) {
  /** @type {{ items: any[], received: { id: string, at: string }[] } | null} */
  let data = null;
  const file = () => path.join(app.getPath('userData'), name);
  return {
    file,
    /** Bot items sent to the renderer that no renderer save has included yet; a save that predates them keeps them. */
    pending: /** @type {Set<string>} */ (new Set()),
    load() {
      if (!data) {
        const saved = readJson(file());
        data = { items: Array.isArray(saved?.items) ? saved.items : [], received: Array.isArray(saved?.received) ? saved.received : [] };
      }
      return data;
    },
    /** @param {{ items: any[], received: { id: string, at: string }[] }} next */
    save(next) {
      data = next;
      writeJsonAtomic(file(), { updated_at: new Date().toISOString(), items: next.items, received: next.received });
    },
  };
}
const todoList = listFile('todos.json');
const followupList = listFile('followups.json');
const retitleGuard = createRetitleGuard();

/** @param {string} threadId @param {string} title @param {unknown} text */
function askForTitle(threadId, title, text) {
  const { webhookKey } = readConfig();
  void requestRetitle({
    threadId,
    title,
    text,
    configured: webhookKey !== '',
    guard: retitleGuard,
    send: sendToBot,
    log: (line) => console.log(line),
  });
}

// Replies CoS wrote while the Mac couldn't receive them never reached the inbox; ask it to resend them.
// Resent replies arrive as ordinary inbox files, and ids already in the store are skipped there.
// GROK_SYNC_*_MS override the durations for testing.
const syncMs = (/** @type {string} */ name, /** @type {number} */ fallback) => Number(process.env[`GROK_SYNC_${name}_MS`]) || fallback;
// Two failed syncs in a row tell the renderer Chief of Staff is unreachable; any success tells it it's back.
let syncFailures = 0;
const syncer = createSyncer({
  send: async (payload) => {
    const result = await sendToBot(payload);
    syncFailures = result.ok ? 0 : syncFailures + 1;
    if (result.ok || syncFailures >= 2) win?.webContents.send('connection', result.ok);
    return result;
  },
  getMessages: () => store?.messages ?? [],
  getReceivedTodos: () => todoList.load().received,
  getReceivedFollowups: () => followupList.load().received,
  throttleMs: syncMs('THROTTLE', SYNC_THROTTLE_MS),
  noReplyMs: syncMs('NO_REPLY', SYNC_NO_REPLY_MS),
  log: (line) => console.log(`[Electron] sync: ${line}`),
});

// GROK_BACKUP_INTERVAL_MS replaces the 24 h between backups (for testing); checks run that often, at most hourly.
const backupEveryMs = Number(process.env.GROK_BACKUP_INTERVAL_MS) || BACKUP_EVERY_MS;
const backup = createBackup({
  send: sendToBot,
  getTodos: () => readJson(todoList.file()) ?? { items: [], received: [] },
  getFollowups: () => readJson(followupList.file()) ?? { items: [], received: [] },
  getLastAt: () => Date.parse(readJson(backupStatePath())?.last_backup_at) || 0,
  setLastAt: (at) => writeJsonAtomic(backupStatePath(), { last_backup_at: new Date(at).toISOString() }),
  everyMs: backupEveryMs,
  log: (line) => console.log(`[Electron] backup: ${line}`),
});

const slackUsersPath = () => path.join(app.getPath('userData'), 'slack-users.json');
/** @type {Record<string, { name: string, source: 'app' | 'bot' }> | null} */
let slackUsers = null;

function loadSlackUsers() {
  if (!slackUsers) slackUsers = readSlackUsers(readJson(slackUsersPath()));
  return slackUsers;
}

/** @param {Record<string, { name: string, source: 'app' | 'bot' }>} next */
function saveSlackUsers(next) {
  slackUsers = next;
  writeJsonAtomic(slackUsersPath(), next);
  win?.webContents.send('slack-users-update', slackUserNames(next));
}

/** @param {unknown} incoming */
function applyBotSlackUsers(incoming) {
  if (incoming === undefined) return;
  const merged = mergeBotSlackUsers(loadSlackUsers(), incoming);
  if (merged.ignored) console.log(`[Electron] inbox: ignored ${merged.ignored} slack_users entr${merged.ignored === 1 ? 'y' : 'ies'}`);
  if (merged.changed) saveSlackUsers(merged.users);
}

const storePath = () => path.join(app.getPath('userData'), 'store.json');
const configPath = () => path.join(app.getPath('userData'), 'config.json');
const inboxDir = () => path.join(app.getPath('userData'), 'inbox');
const windowStatePath = () => path.join(app.getPath('userData'), 'window-state.json');
const backupStatePath = () => path.join(app.getPath('userData'), 'backup-state.json');
const rejectedDir = () => path.join(inboxDir(), 'rejected');
const attachmentsDir = () => path.join(app.getPath('userData'), 'attachments');
/** Where message images may live; anything else is ignored or refused. */
const imageDirs = () => [attachmentsDir(), inboxDir()];

/**
 * @param {number} count
 */
function setBadge(count) {
  console.log(`[Electron] Setting badge count to: ${count}`);
  if (app.dock) {
    app.dock.setBadge(count > 0 ? String(count) : '');
  } else {
    app.setBadgeCount(count);
  }
}

/**
 * @param {string} file
 * @returns {any}
 */
function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * @param {string} file
 * @param {unknown} data
 * @param {number} [mode]
 */
function writeJsonAtomic(file, data, mode) {
  writeTextAtomic(file, JSON.stringify(data, null, 2), mode);
}

/**
 * @param {string} file
 * @param {string} text
 * @param {number} [mode]
 */
function writeTextAtomic(file, text, mode) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tempPath = file + '.tmp';
  fs.writeFileSync(tempPath, text, { encoding: 'utf8', mode });
  fs.renameSync(tempPath, file);
}

function loadStore() {
  const data = readJson(storePath());
  if (data && Array.isArray(data.threads) && Array.isArray(data.messages)) {
    store = data;
    console.log(`[Electron] load: ${data.threads.length} threads, ${data.messages.length} messages`);
  } else {
    store = null;
    console.log(`[Electron] load: no usable store at ${storePath()}`);
  }
}

function persistStore() {
  if (!store) return;
  writeJsonAtomic(storePath(), store);
  console.log(`[Electron] save: ${store.threads.length} threads, ${store.messages.length} messages`);
}

/**
 * Incoming items replace existing ones with the same id; existing items absent
 * from `incoming` are kept, so a stale renderer save can't drop inbox replies.
 * @param {any[]} existing
 * @param {any[]} incoming
 */
function mergeById(existing, incoming) {
  const byId = new Map(existing.map((x) => [x.id, x]));
  for (const x of incoming) byId.set(x.id, x);
  return [...byId.values()];
}

function readConfig() {
  const c = readJson(configPath()) || {};
  return {
    webhookUrl: typeof c.webhookUrl === 'string' && c.webhookUrl ? c.webhookUrl : DEFAULT_WEBHOOK_URL,
    webhookKey: typeof c.webhookKey === 'string' ? c.webhookKey : '',
    slackAppToken: typeof c.slackAppToken === 'string' ? c.slackAppToken : '',
    /** @type {{ id: string, name: string } | null} */
    slackUser: typeof c.slackUser?.id === 'string' ? { id: c.slackUser.id, name: typeof c.slackUser.name === 'string' ? c.slackUser.name : '' } : null,
  };
}

/** @param {ReturnType<typeof readConfig>} config */
function writeConfig(config) {
  writeJsonAtomic(configPath(), config, 0o600);
}

/** What Settings may see: never the key or token themselves. */
function publicConfig() {
  const { webhookUrl, webhookKey, slackAppToken, slackUser } = readConfig();
  return { webhookUrl, hasKey: webhookKey !== '', hasSlackToken: slackAppToken !== '', slackUser, slackStatus: slackSocket.status() };
}

/** Shortcut links waiting for the renderer to say it can open them. */
/** @type {string[]} */
const pendingSlackLinks = [];
let slackRendererReady = false;

/** @param {string} channel @param {unknown} value */
function sendToWindow(channel, value) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, value);
}

const slackSocket = createSlackSocket({
  getToken: () => readConfig().slackAppToken,
  onStatus: (status) => sendToWindow('slack-status', status),
  onClick: handleSlackClick,
});

/** @param {any} payload */
function handleSlackClick(payload) {
  const config = readConfig();
  const { action, owner } = checkOwner(config.slackUser, payload.user);
  if (action === 'reject') {
    console.log(`[Electron] slack: ignored shortcut from ${payload.user?.id ?? 'unknown user'} (not the accepted user)`);
    return;
  }
  if (action === 'claim') {
    writeConfig({ ...config, slackUser: owner });
    console.log(`[Electron] slack: accepted user is now ${owner?.id}`);
    sendToWindow('slack-user', owner);
  }
  const link = slackPermalink(payload);
  if (!link) {
    console.log('[Electron] slack: shortcut skipped (payload has no workspace domain)');
    return;
  }
  console.log(`[Electron] slack: shortcut from channel ${payload.channel?.id}`);
  pendingSlackLinks.push(link);
  showWindow();
  flushSlackLinks();
}

function flushSlackLinks() {
  if (!win || win.isDestroyed() || !slackRendererReady) return;
  for (const link of pendingSlackLinks.splice(0)) win.webContents.send('slack-shortcut', link);
}

function showWindow() {
  if (!win || win.isDestroyed()) createWindow();
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  if (process.platform === 'darwin') app.focus({ steal: true });
}

/**
 * A chat message, a sync request (see sync.js) or a to-do backup (see backup.js) on the same webhook.
 * @param {{ thread_id: string, message: string, context: unknown, topic?: string, feedback?: unknown, message_ids?: unknown, continues?: unknown, schedule?: unknown, attachments?: unknown } | ReturnType<typeof import('./sync').syncPayload> | ReturnType<typeof import('./backup').backupPayload> | ReturnType<typeof import('./retitle').retitlePayload>} payload
 */
async function sendToBot(payload) {
  // The renderer saves long fork history itself; never forward the markdown if it is still on the payload.
  if (payload && typeof payload === 'object' && 'forkMarkdown' in payload) delete payload.forkMarkdown;
  if (payload && typeof payload === 'object' && 'replyMarkdown' in payload) delete payload.replyMarkdown;
  const { webhookUrl, webhookKey } = readConfig();
  const what = !('type' in payload)
    ? `send: thread ${payload.thread_id}${'topic' in payload ? ` (topic ${payload.topic})` : ''}${'feedback' in payload ? ' quick-feedback' : ''}${Array.isArray(payload.message_ids) ? `, ${payload.message_ids.length} message(s)` : ''}${'continues' in payload ? ', continues' : ''}${'attachments' in payload && Array.isArray(payload.attachments) ? `, ${payload.attachments.length} attachment(s)` : ''}${'schedule' in payload ? `, schedule ${/** @type {any} */ (payload.schedule)?.scope} for ${/** @type {any} */ (payload.schedule)?.person} (${/** @type {any} */ (payload.schedule)?.followup_ids?.length} follow-up(s))` : ''}`
    : payload.type === 'retitle' && 'thread_id' in payload
      ? `send: retitle (${payload.thread_id})`
      : 'reason' in payload
        ? `send: sync (${payload.reason})`
        : `backup: todos (${'todos' in payload ? payload.todos?.items?.length ?? 0 : 0} items), followups (${'followups' in payload ? payload.followups?.items?.length ?? 0 : 0} items)`;
  if (!webhookKey) {
    console.log(`[Electron] ${what} not sent (no webhook key)`);
    return { ok: false, error: 'No webhook key configured' };
  }
  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { Authorization: `Bearer ${webhookKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });
    console.log(`[Electron] ${what} -> HTTP ${res.status}`);
    return res.ok ? { ok: true } : { ok: false, error: `HTTP ${res.status}` };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    console.log(`[Electron] ${what} failed: ${error}`);
    return { ok: false, error };
  }
}

const BOT_STATUSES = ['building', 'researching'];

/**
 * @param {any} r
 */
function replyToMessage(r) {
  const status =
    r.kind === 'fyi'
      ? { type: 'fyi', read: false }
      : r.kind === 'decision'
        ? { type: 'decision', answered: false }
        : { type: 'chat' };
  return {
    id: r.id,
    threadId: r.thread_id,
    author: 'bot',
    kind: r.kind,
    text: r.text,
    createdAt: Date.parse(r.created_at),
    status,
    ...(r.kind === 'decision' && r.options ? { options: r.options } : {}),
    // Non-boolean multi values are ignored rather than rejecting the reply.
    ...(r.kind === 'decision' && r.options && r.multi === true ? { multi: true } : {}),
    ...(r.from ? { from: r.from } : {}),
    ...(r.needs_reply === true ? { needsReply: true } : {}),
    // Unknown status values are dropped rather than rejecting the reply.
    ...(BOT_STATUSES.includes(r.status) ? { botStatus: r.status } : {}),
    // FYIs track this in status.read; the renderer clears it at once when Noah is looking at the thread.
    ...(r.kind !== 'fyi' ? { unread: true } : {}),
    ...attachmentsOf(r),
  };
}

/** @param {any} r an inbox reply */
function attachmentsOf(r) {
  const { attachments, ignored } = cleanAttachments(r.attachments, imageDirs());
  if (ignored) console.log(`[Electron] inbox: ${r.id}: ignored ${ignored} attachment(s) outside the attachments and inbox folders`);
  return attachments.length ? { attachments } : {};
}

/** @param {string} ext */
function sizeError(ext) {
  const mb = Math.round(maxBytesFor(ext) / (1024 * 1024));
  if (ext === 'pdf') return `pdf is larger than ${mb} MB`;
  if (ext === 'mp4' || ext === 'm4v' || ext === 'mov' || ext === 'webm') return `video is larger than ${mb} MB`;
  return `image is larger than ${mb} MB`;
}

/**
 * @param {unknown} name
 * @param {string} ext
 * @param {number} bytes
 * @param {(file: string) => void} write
 */
function storeAttachment(name, ext, bytes, write) {
  fs.mkdirSync(attachmentsDir(), { recursive: true });
  const file = path.join(attachmentsDir(), `${crypto.randomUUID()}.${ext}`);
  write(file);
  const label = typeof name === 'string' && name.trim() ? name.trim() : path.basename(file);
  console.log(`[Electron] attach: saved ${label} as ${file} (${bytes} bytes)`);
  return { path: file, name: label, mime: ATTACH_MIME[/** @type {keyof ATTACH_MIME} */ (ext)] };
}

/**
 * Copies a file Noah attached into attachments/<uuid>.<ext>, typed by its bytes.
 * @param {unknown} name @param {unknown} bytes
 */
function saveAttachment(name, bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length === 0) return { error: 'no file data' };
  const ext = sniffAttachment(bytes);
  if (!ext) return { error: 'not a png, jpg, gif, webp, pdf, mp4, mov, m4v or webm file' };
  if (bytes.length > maxBytesFor(ext)) return { error: sizeError(ext) };
  return storeAttachment(name, ext, bytes.length, (file) => fs.writeFileSync(file, bytes));
}

/**
 * Copies from disk so a large video is not buffered through the renderer.
 * @param {unknown} name @param {unknown} source
 */
function saveAttachmentPath(name, source) {
  if (typeof source !== 'string' || !path.isAbsolute(source)) return { error: 'no file path' };
  let fd;
  try {
    const stat = fs.statSync(source);
    if (!stat.isFile() || stat.size === 0) return { error: 'no file data' };
    const head = Buffer.alloc(Math.min(32, stat.size));
    fd = fs.openSync(source, 'r');
    fs.readSync(fd, head, 0, head.length, 0);
    fs.closeSync(fd);
    fd = undefined;
    const ext = sniffAttachment(head);
    if (!ext) return { error: 'not a png, jpg, gif, webp, pdf, mp4, mov, m4v or webm file' };
    if (stat.size > maxBytesFor(ext)) return { error: sizeError(ext) };
    return storeAttachment(name, ext, stat.size, (file) => fs.copyFileSync(source, file));
  } catch {
    if (fd !== undefined) fs.closeSync(fd);
    return { error: 'could not read that file' };
  }
}

/** @param {unknown} file */
async function openAttachment(file) {
  if (typeof file !== 'string') return { error: 'missing file' };
  try {
    const real = fs.realpathSync(file);
    const dirs = imageDirs().map((d) => (fs.existsSync(d) ? fs.realpathSync(d) : d));
    if (extOf(real) !== 'pdf' || !isInside(real, dirs)) {
      console.log(`[Electron] open: refused ${real}`);
      return { error: 'refused' };
    }
    const err = await shell.openPath(real);
    return err ? { error: err } : { ok: true };
  } catch {
    return { error: 'file missing' };
  }
}

/** @param {Request} req */
async function serveAttachment(req) {
  try {
    const real = fs.realpathSync(imagePathFromUrl(req.url));
    const dirs = imageDirs().map((d) => (fs.existsSync(d) ? fs.realpathSync(d) : d));
    const mime = ATTACH_MIME[/** @type {keyof ATTACH_MIME} */ (extOf(real))];
    if (!mime || !isInside(real, dirs)) {
      console.log(`[Electron] image: refused ${real}`);
      return new Response(null, { status: 403 });
    }
    const size = fs.statSync(real).size;
    const range = byteRange(req.headers.get('range'), size);
    if (!range) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    const stream = fs.createReadStream(real, { start: range.start, end: range.end });
    return new Response(Readable.toWeb(stream), {
      status: range.partial ? 206 : 200,
      headers: {
        'Content-Type': mime,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(range.end - range.start + 1),
        ...(range.partial ? { 'Content-Range': `bytes ${range.start}-${range.end}/${size}` } : {}),
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}

/**
 * @param {string} file
 * @param {string} reason
 */
function rejectInboxFile(file, reason) {
  fs.mkdirSync(rejectedDir(), { recursive: true });
  fs.renameSync(path.join(inboxDir(), file), path.join(rejectedDir(), file));
  console.log(`[Electron] inbox: rejected ${file} (${reason})`);
}

function processInbox() {
  fs.mkdirSync(inboxDir(), { recursive: true });
  const files = fs.readdirSync(inboxDir()).filter((f) => f.endsWith('.json'));
  if (files.length === 0) return;

  const current = store ?? { threads: [], messages: [] };
  const threads = [...current.threads];
  /** @type {Map<string, any>} new or renamed threads, sent to the renderer */
  const changedThreads = new Map();
  /** @type {any[]} */
  const newMessages = [];
  /** @type {string[]} thread ids CoS renamed because Noah asked */
  const renamed = [];
  /** @type {Record<string, any>} each changed thread's merged fileStatuses, sent to the renderer */
  const fileStatuses = {};
  /** @type {string[]} */
  const consumed = [];
  /** @type {any[]} */
  const todoReplies = [];
  /** @type {any[]} */
  const followupReplies = [];
  /** @type {{ file: string, reply: any }[]} done-state updates, applied once this batch's new items are in */
  const doneUpdates = [];

  for (const file of files) {
    const reply = readJson(path.join(inboxDir(), file));
    const reason = reply === null ? 'invalid JSON' : validateReply(reply);
    if (reason) {
      rejectInboxFile(file, reason);
      continue;
    }
    applyBotSlackUsers(reply.slack_users);
    if (UPDATE_KINDS.includes(reply.kind)) {
      doneUpdates.push({ file, reply });
      if (reply.thread_id) syncer.replyArrived(reply.thread_id);
      continue;
    }
    consumed.push(file);
    if (reply.kind === 'todo' || reply.kind === 'followup') {
      (reply.kind === 'todo' ? todoReplies : followupReplies).push(reply);
      if (reply.thread_id) syncer.replyArrived(reply.thread_id);
      continue;
    }
    const known = (/** @type {any[]} */ list, /** @type {string} */ id) => list.some((x) => x.id === id);
    if (known(current.messages, reply.id) || known(newMessages, reply.id)) {
      console.log(`[Electron] inbox: duplicate ${reply.id}, skipped`);
      continue;
    }
    const index = threads.findIndex((t) => t.id === reply.thread_id);
    if (index === -1 && !PANE_CHAT_IDS.includes(reply.thread_id)) {
      let title = reply.title || 'New thread';
      if (reply.title && isSourceTitle(reply.title)) {
        console.log(`[inbox] rejected source-style title: ${JSON.stringify(reply.title)}`);
        title = 'New thread';
        askForTitle(reply.thread_id, reply.title, reply.text);
      }
      const thread = {
        id: reply.thread_id,
        title,
        createdAt: Date.parse(reply.created_at),
      };
      threads.push(thread);
      changedThreads.set(thread.id, thread);
    } else if (index !== -1) {
      const title = replyTitle(threads[index], reply);
      if (title !== null && isSourceTitle(title)) {
        console.log(`[inbox] rejected source-style title: ${JSON.stringify(title)}`);
        askForTitle(reply.thread_id, title, reply.text);
      } else if (title !== null) {
        threads[index] = { ...threads[index], title, ...(reply.rename === true ? { named: true } : {}) };
        changedThreads.set(reply.thread_id, threads[index]);
        if (reply.rename === true) renamed.push(reply.thread_id);
        console.log(`[Electron] inbox: renamed thread ${reply.thread_id} to ${JSON.stringify(title)}`);
      }
    }
    newMessages.push(replyToMessage(reply));
    const at = threads.findIndex((t) => t.id === reply.thread_id);
    if (reply.file_statuses !== undefined && at !== -1) {
      const merged = mergeFileStatuses(threads[at].fileStatuses, reply.file_statuses, Date.now());
      if (merged.ignored) console.log(`[Electron] inbox: ${reply.id}: ignored ${merged.ignored} malformed file_statuses entr${merged.ignored === 1 ? 'y' : 'ies'}`);
      if (merged.changed.length) {
        threads[at] = { ...threads[at], fileStatuses: merged.fileStatuses };
        fileStatuses[reply.thread_id] = merged.fileStatuses;
        if (changedThreads.has(reply.thread_id)) changedThreads.set(reply.thread_id, threads[at]);
        console.log(`[Electron] inbox: ${reply.id}: file statuses ${merged.changed.map((f) => `${f}=${merged.fileStatuses[f].status}`).join(', ')}`);
      }
    }
    syncer.replyArrived(reply.thread_id);
    console.log(`[Electron] inbox: accepted ${reply.kind} ${reply.id} into thread ${reply.thread_id}`);
  }

  if (todoReplies.length > 0) {
    const { todos: next, added, updated, duplicates } = mergeInboxTodos(todoList.load(), todoReplies, new Date());
    duplicates.forEach((id) => console.log(`[Electron] inbox: duplicate to-do ${id}, skipped`));
    if (added.length > 0 || updated.length > 0) {
      todoList.save(next);
      added.forEach((t) => todoList.pending.add(t.id));
      win?.webContents.send('todos-update', [...added, ...updated]);
      added.forEach((t) => console.log(`[Electron] inbox: accepted to-do ${t.id} (${t.priority}${t.quick ? ', quick' : ''}) from ${t.source}`));
      updated.forEach((t) => console.log(`[Electron] inbox: to-do ${t.id} quick=${t.quick}`));
    }
  }

  if (followupReplies.length > 0) {
    const { list, added, updated, duplicates, changed } = mergeInboxFollowups(followupList.load(), followupReplies, new Date());
    duplicates.forEach((id) => console.log(`[Electron] inbox: follow-up ${id} was deleted, skipped`));
    if (changed.length > 0) {
      followupList.save(list);
      added.forEach((id) => followupList.pending.add(id));
      win?.webContents.send('followups-update', changed);
      changed.forEach((f) => console.log(`[Electron] inbox: ${added.includes(f.id) ? 'accepted' : 'updated'} follow-up ${f.id} for ${f.person} from ${f.source}`));
    }
  }

  /** @type {[string, string, ReturnType<typeof listFile>, string, typeof applyDoneUpdates][]} */
  const updateTargets = [['todo_update', 'to-do', todoList, 'todos-update', applyTodoUpdates], ['followup_update', 'follow-up', followupList, 'followups-update', applyDoneUpdates]];
  for (const [kind, noun, list, channel, apply] of updateTargets) {
    const batch = doneUpdates.filter((u) => u.reply.kind === kind);
    if (batch.length === 0) continue;
    const { list: next, changed, unchanged, unknown } = apply(list.load(), batch.map((u) => u.reply), new Date());
    const edited = (/** @type {string} */ id) => batch.filter((u) => u.reply.id === id).flatMap((u) => TODO_EDIT_FIELDS.filter((k) => u.reply[k] !== undefined));
    for (const { file, reply } of batch) {
      if (unknown.includes(reply.id)) rejectInboxFile(file, `no ${noun} with id ${reply.id} (never added, or deleted)`);
      else consumed.push(file);
    }
    unchanged.forEach((id) =>
      console.log(`[Electron] inbox: ${noun} ${id} ${kind === 'todo_update' ? `already has ${[...new Set(edited(id))].join(', ')}` : `already ${batch.find((u) => u.reply.id === id)?.reply.done ? 'done' : 'open'}`}, no change`),
    );
    if (changed.length > 0) {
      list.save(next);
      win?.webContents.send(channel, changed);
      changed.forEach((t) => console.log(`[Electron] inbox: ${noun} ${t.id} ${kind === 'todo_update' ? `updated (${[...new Set(edited(t.id))].join(', ')})` : t.done_at ? 'checked off' : 'reopened'}`));
    }
  }

  if (newMessages.length > 0) {
    store = { threads, messages: [...current.messages, ...newMessages] };
    persistStore();
    win?.webContents.send('inbox-update', { threads: [...changedThreads.values()], messages: newMessages, renamed, fileStatuses });
  }
  for (const file of consumed) {
    fs.rmSync(path.join(inboxDir(), file), { force: true });
    console.log(`[Electron] inbox: deleted ${file}`);
  }
}

/** Items dropped over 30 days ago go for good; the renderer is told which. */
function purgeDroppedItems() {
  /** @type {[ReturnType<typeof listFile>, string, string][]} */
  const lists = [[todoList, 'todos-update', 'to-do'], [followupList, 'followups-update', 'follow-up']];
  for (const [list, channel, noun] of lists) {
    const { list: next, purged } = purgeDropped(list.load(), new Date());
    if (purged.length === 0) continue;
    list.save(next);
    win?.webContents.send(channel, [], purged);
    purged.forEach((id) => console.log(`[Electron] purge: ${noun} ${id} dropped over 30 days ago, removed`));
  }
}

function safeProcessInbox() {
  try {
    processInbox();
  } catch (err) {
    console.error('[Electron] inbox: processing failed:', err);
  }
}

function watchInbox() {
  fs.mkdirSync(inboxDir(), { recursive: true });
  /** @type {NodeJS.Timeout | undefined} */
  let pending;
  fs.watch(inboxDir(), () => {
    clearTimeout(pending);
    pending = setTimeout(safeProcessInbox, 100);
  });
  setInterval(safeProcessInbox, INBOX_POLL_MS);
}

const EXTERNAL_PROTOCOLS = ['http:', 'https:', 'mailto:'];

/** @param {string} url */
function openExternalLink(url) {
  let protocol;
  try {
    protocol = new URL(url).protocol;
  } catch {
    return;
  }
  if (!EXTERNAL_PROTOCOLS.includes(protocol)) {
    console.log(`[Electron] link blocked (${protocol})`);
    return;
  }
  console.log(`[Electron] openExternal: ${url}`);
  shell.openExternal(url).catch((err) => console.error('[Electron] openExternal failed:', err.message));
}

/** @param {string} file */
function isExecutable(file) {
  try {
    fs.accessSync(file, fs.constants.X_OK);
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

/** The cursor CLI hands off to the app and exits quickly; one still running after this counts as launched. */
const LAUNCH_WAIT_MS = 5000;

/**
 * @param {string} cli
 * @param {string[]} args
 * @returns {Promise<string | null>} error, or null once launched
 */
function launchDetached(cli, args) {
  return new Promise((resolve) => {
    const child = spawn(cli, args, { detached: true, stdio: 'ignore' });
    const timer = setTimeout(() => resolve(null), LAUNCH_WAIT_MS);
    const done = (/** @type {string | null} */ error) => {
      clearTimeout(timer);
      resolve(error);
    };
    child.once('error', (err) => done(err.message));
    child.once('exit', (code, signal) => done(code === 0 ? null : `exited with ${code ?? signal}`));
    child.unref();
  });
}

/**
 * @param {unknown} fileName
 * @returns {Promise<{ code: number, missing?: 'backup' | 'proposed' }>}
 */
async function openDiff(fileName) {
  const target = diffTarget(fileName, os.homedir());
  if (!target) {
    console.log('[Electron] openDiff: rejected file name');
    return { code: OPEN_RESULT.INVALID };
  }
  if (!fs.existsSync(target.proposed)) {
    console.log(`[Electron] openDiff: missing ${target.proposed}`);
    return { code: OPEN_RESULT.MISSING, missing: 'proposed' };
  }
  if (target.current !== null && !fs.existsSync(target.current)) {
    console.log(`[Electron] openDiff: missing ${target.current}`);
    return { code: OPEN_RESULT.MISSING, missing: 'backup' };
  }
  const cli = findCursorCli(process.env.PATH, isExecutable);
  if (!cli) {
    console.log('[Electron] openDiff: cursor CLI not found');
    return { code: OPEN_RESULT.NO_CLI };
  }
  const args = target.current !== null ? ['--diff', target.current, target.proposed] : [target.proposed];
  console.log(`[Electron] openDiff: ${cli} ${args.join(' ')}`);
  const error = await launchDetached(cli, args);
  if (error) {
    console.log(`[Electron] openDiff: launch failed: ${error}`);
    return { code: OPEN_RESULT.LAUNCH_FAILED };
  }
  return { code: OPEN_RESULT.OK };
}

/** Files opened in the Markdown drawer this session; save-markdown writes nowhere else. @type {Set<string>} */
const openedMarkdown = new Set();

/**
 * Opens the proposed file (the one Noah edits), never the backup.
 * @param {unknown} fileName
 * @returns {{ code: number, missing?: 'proposed', text?: string, current?: string, backupPath?: string }}
 */
function readMarkdown(fileName) {
  const target = diffTarget(fileName, os.homedir());
  if (!target) {
    console.log('[Electron] markdown: rejected file name');
    return { code: OPEN_RESULT.INVALID };
  }
  let text;
  try {
    text = fs.readFileSync(target.proposed, 'utf8');
  } catch {
    console.log(`[Electron] markdown: missing ${target.proposed}`);
    return { code: OPEN_RESULT.MISSING, missing: 'proposed' };
  }
  openedMarkdown.add(target.proposed);
  console.log(`[Electron] markdown: opened ${target.proposed}`);
  // The same pair as "Open diff in Cursor"; the drawer offers its diff view only when the backup exists.
  let current;
  try {
    if (target.current !== null) current = fs.readFileSync(target.current, 'utf8');
  } catch {}
  // A ticket rewrite still offers the diff without its backup: the drawer asks the bot to save it here.
  const backupPath = current === undefined && target.kind === 'ticket' ? target.current : undefined;
  return { code: OPEN_RESULT.OK, text, ...(current !== undefined && { current }), ...(backupPath && { backupPath }) };
}

/** The drawer's open file, watched so a bot's edits show up; one drawer, so one watcher. */
/** @type {{ fileName: string, path: string, stop: () => void } | null} */
let drawerWatch = null;

/** @param {unknown} fileName */
function watchMarkdown(fileName) {
  const target = diffTarget(fileName, os.homedir());
  if (typeof fileName !== 'string' || !target || !openedMarkdown.has(target.proposed)) return;
  unwatchMarkdown(drawerWatch?.fileName);
  const file = target.proposed;
  const stop = watchTextFile(file, (text) => {
    console.log(text === null ? `[Electron] markdown: removed on disk ${file}` : `[Electron] markdown: changed on disk ${file} (${text.length} chars), reloading`);
    win?.webContents.send('markdown-changed', { fileName, text });
  });
  drawerWatch = { fileName, path: file, stop };
  console.log(`[Electron] markdown: watching ${file}`);
}

/** @param {unknown} fileName only stops the watcher if it's still for this file */
function unwatchMarkdown(fileName) {
  if (!drawerWatch || drawerWatch.fileName !== fileName) return;
  drawerWatch.stop();
  console.log(`[Electron] markdown: stopped watching ${drawerWatch.path}`);
  drawerWatch = null;
}

const BACKUP_POLL_MS = 1000;
const BACKUP_WAIT_MAX_MS = 10 * 60_000;

/**
 * Resolves true once the ticket rewrite's backup exists, or false after waitMs. Checks only while someone waits.
 * @param {unknown} fileName
 * @param {unknown} waitMs
 * @returns {Promise<boolean>}
 */
function waitForBackup(fileName, waitMs) {
  const target = diffTarget(fileName, os.homedir());
  const backup = target?.kind === 'ticket' ? target.current : null;
  if (!backup) return Promise.resolve(false);
  const until = Date.now() + Math.min(Math.max(Number(waitMs) || 0, 0), BACKUP_WAIT_MAX_MS);
  return new Promise((resolve) => {
    const check = () => {
      if (fs.existsSync(backup)) return resolve(true);
      if (Date.now() >= until) return resolve(false);
      setTimeout(check, BACKUP_POLL_MS);
    };
    check();
  });
}

/**
 * @param {unknown} fileName
 * @param {unknown} text
 */
function saveMarkdown(fileName, text) {
  const target = diffTarget(fileName, os.homedir());
  // HTML plans are shown read-only.
  if (!target || !openedMarkdown.has(target.proposed) || typeof text !== 'string' || target.proposed.endsWith('.html')) {
    console.log('[Electron] markdown: save refused (not an editable file opened in the drawer)');
    return { ok: false };
  }
  try {
    writeTextAtomic(target.proposed, text, fs.statSync(target.proposed).mode);
  } catch (err) {
    console.log(`[Electron] markdown: save failed: ${err instanceof Error ? err.message : err}`);
    return { ok: false };
  }
  console.log(`[Electron] markdown: saved ${target.proposed} (${text.length} chars)`);
  return { ok: true };
}

/** userData depends on the app name, which start() sets; the store keeps no state between calls. */
const approvals = () => createApprovals(app.getPath('userData'));
const APPROVAL_CHECK_MAX = 500;

/** Markdown drawer files only (HTML plans are read-only and never approved). @param {unknown} fileName */
function approvalFile(fileName) {
  const target = diffTarget(fileName, os.homedir());
  return target && !target.proposed.endsWith('.html') ? target.proposed : null;
}

/** @param {string} what @param {() => unknown} run */
function approvalCall(what, run) {
  try {
    return run();
  } catch (err) {
    console.log(`[Electron] approvals: ${what} failed: ${err instanceof Error ? err.message : err}`);
    return { error: 'failed' };
  }
}

/** @param {unknown} fileName */
function approveFile(fileName) {
  const file = approvalFile(fileName);
  if (typeof fileName !== 'string' || !file) return { error: 'invalid' };
  return approvalCall('approve', () => {
    const result = approvals().approve(fileName, file);
    console.log(result ? `[Electron] approvals: approved ${fileName}` : `[Electron] approvals: can't approve missing ${file}`);
    return result ?? { error: 'missing' };
  });
}

/** @param {unknown} fileName */
function unapproveFile(fileName) {
  if (typeof fileName !== 'string' || !approvalFile(fileName)) return { error: 'invalid' };
  return approvalCall('unapprove', () => {
    console.log(`[Electron] approvals: unapproved ${fileName}`);
    return approvals().unapprove(fileName);
  });
}

/** Names that aren't drawer Markdown files are left out. @param {unknown} fileNames */
function approvalStates(fileNames) {
  if (!Array.isArray(fileNames)) return {};
  /** @type {[string, string][]} */
  const entries = [];
  for (const fileName of fileNames.slice(0, APPROVAL_CHECK_MAX)) {
    const file = approvalFile(fileName);
    if (file) entries.push([fileName, file]);
  }
  return approvalCall('check', () => approvals().check(entries));
}

/** @param {unknown} fileName */
function approvalDiff(fileName) {
  const file = approvalFile(fileName);
  if (typeof fileName !== 'string' || !file) return null;
  return approvalCall('diff', () => approvals().diffSince(fileName, file));
}

const WINDOW_SAVE_DELAY_MS = 500;

/** Saves the window's normal (unmaximized) bounds plus whether it's maximized or full screen. */
function saveWindowState(/** @type {BrowserWindow} */ w) {
  if (w.isDestroyed() || w.isMinimized()) return;
  const state = { ...w.getNormalBounds(), maximized: w.isMaximized(), fullScreen: w.isFullScreen() };
  try {
    writeJsonAtomic(windowStatePath(), state);
    console.log(`[Electron] window: saved ${JSON.stringify(state)}`);
  } catch (err) {
    console.log(`[Electron] window: save failed: ${err instanceof Error ? err.message : err}`);
  }
}

function createWindow() {
  const restored = restoreWindowState(
    readJson(windowStatePath()),
    screen.getAllDisplays().map((d) => d.workArea),
    screen.getPrimaryDisplay().workArea,
  );
  console.log(`[Electron] window: restoring ${JSON.stringify(restored)}`);
  win = new BrowserWindow({
    x: restored.x,
    y: restored.y,
    width: restored.width,
    height: restored.height,
    title: 'Grok Interface',
    backgroundColor: '#0f0f14',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  if (restored.maximized) win.maximize();
  if (restored.fullScreen) win.setFullScreen(true);

  const w = win;
  /** @type {NodeJS.Timeout | undefined} */
  let saveTimer;
  const saveSoon = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveWindowState(w), WINDOW_SAVE_DELAY_MS);
  };
  w.on('resize', saveSoon);
  w.on('move', saveSoon);
  w.on('maximize', saveSoon);
  w.on('unmaximize', saveSoon);
  w.on('enter-full-screen', saveSoon);
  w.on('leave-full-screen', saveSoon);
  w.on('close', () => {
    clearTimeout(saveTimer);
    saveWindowState(w);
  });

  win.on('page-title-updated', (e) => e.preventDefault());
  // Shortcut links wait until this page says it's ready (see slack-shortcut-ready).
  slackRendererReady = false;
  win.webContents.on('did-start-loading', () => {
    slackRendererReady = false;
  });

  // Only fires where the page didn't open its own menu (those add Copy and Copy link themselves).
  win.webContents.on('context-menu', (_event, params) => {
    const template = contextMenuTemplate(params, (text) => clipboard.writeText(text));
    if (template.length) Menu.buildFromTemplate(template).popup({ window: w });
  });

  // The app window never navigates away or opens child windows; links go to the system browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternalLink(url);
    return { action: 'deny' };
  });
  // Frames (HTML feature plans in the drawer) stay on their srcdoc.
  win.webContents.on('will-frame-navigate', (event) => {
    if (!event.isMainFrame && event.url !== 'about:srcdoc') event.preventDefault();
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (url === BASE_URL || url.startsWith(`${BASE_URL}/`) || url.startsWith(`${BASE_URL}#`)) return;
    event.preventDefault();
    openExternalLink(url);
  });

  if (isDev) {
    win.loadURL(BASE_URL);
  } else {
    win.loadFile(path.join(__dirname, '../renderer/dist/index.html'));
  }
}

function start() {
  app.setName('Grok Interface');

  // One app per data folder: a second launch (launcher, Spotlight, terminal) focuses this window and exits.
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }
  app.on('second-instance', () => showWindow());

  ipcMain.on('set-badge', (_event, count) => setBadge(count));
  ipcMain.on('renderer-error', (_event, where, message) => console.log(`[Renderer] error in ${String(where)}: ${String(message)}`));

  ipcMain.handle('load-state', () => store);

  ipcMain.handle('load-slack-users', () => slackUserNames(loadSlackUsers()));

  ipcMain.handle('save-slack-user', (_event, id, name) => {
    const next = setAppSlackUser(loadSlackUsers(), id, name);
    if (!next) return null;
    saveSlackUsers(next);
    return slackUserNames(next);
  });

  /** @type {[string, ReturnType<typeof listFile>][]} */
  const lists = [['todos', todoList], ['followups', followupList]];
  for (const [name, list] of lists) {
    ipcMain.handle(`load-${name}`, () => {
      list.pending.clear();
      return list.load().items;
    });
    ipcMain.handle(`save-${name}`, (_event, items) => {
      if (!Array.isArray(items)) return;
      const saved = new Set(items.map((t) => t?.id));
      for (const id of list.pending) if (saved.has(id)) list.pending.delete(id);
      const current = list.load();
      list.save({ ...current, items: [...items, ...current.items.filter((t) => list.pending.has(t.id))] });
    });
  }

  // The Follow-ups tab's calendar button: Google Calendar's week view, at a proposed date's week if there is one.
  ipcMain.handle('open-calendar-week', (_event, date) => {
    const m = typeof date === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(date) : null;
    const url = `https://calendar.google.com/calendar/r/week${m ? `/${+m[1]}/${+m[2]}/${+m[3]}` : ''}`;
    console.log(`[Electron] calendar: opening ${url}`);
    return shell.openExternal(url);
  });

  ipcMain.handle('save-state', (_event, data) => {
    store = {
      threads: mergeById(store?.threads ?? [], data.threads),
      messages: mergeById(store?.messages ?? [], data.messages),
    };
    persistStore();
  });

  // Unsend: only messages still held, so a message already sent stays.
  ipcMain.handle('unsend-messages', (_event, ids) => {
    if (!store) return;
    const unsent = store.messages.filter((m) => ids.includes(m.id) && m.delivery === 'held');
    store = { ...store, messages: store.messages.filter((m) => !unsent.includes(m)) };
    persistStore();
    console.log(`[Electron] unsend: ${unsent.length} held message(s) removed`);
  });

  // Only empty threads can be deleted, so this never removes messages.
  ipcMain.handle('delete-thread', (_event, threadId) => {
    if (!store) return { ok: false };
    if (store.messages.some((m) => m.threadId === threadId)) {
      console.log(`[Electron] delete: thread ${threadId} refused (has messages)`);
      return { ok: false };
    }
    store = { ...store, threads: store.threads.filter((t) => t.id !== threadId) };
    persistStore();
    console.log(`[Electron] delete: thread ${threadId} removed`);
    return { ok: true };
  });

  ipcMain.handle('get-config', () => publicConfig());

  ipcMain.handle('save-config', (_event, input) => {
    const current = readConfig();
    const slackAppToken = typeof input?.slackAppToken === 'string' && input.slackAppToken.trim()
      ? input.slackAppToken.trim()
      : current.slackAppToken;
    const next = {
      ...current,
      webhookUrl: typeof input?.webhookUrl === 'string' && input.webhookUrl.trim()
        ? input.webhookUrl.trim()
        : DEFAULT_WEBHOOK_URL,
      webhookKey: typeof input?.webhookKey === 'string' && input.webhookKey
        ? input.webhookKey
        : current.webhookKey,
      slackAppToken,
    };
    writeConfig(next);
    console.log(`[Electron] config: saved webhookUrl=${next.webhookUrl} hasKey=${next.webhookKey !== ''} hasSlackToken=${slackAppToken !== ''}`);
    if (slackAppToken !== current.slackAppToken) slackSocket.restart();
    return publicConfig();
  });

  ipcMain.handle('reset-slack-user', () => {
    writeConfig({ ...readConfig(), slackUser: null });
    console.log('[Electron] slack: accepted user cleared');
    return publicConfig();
  });

  ipcMain.handle('slack-shortcut-ready', () => {
    slackRendererReady = true;
    flushSlackLinks();
  });

  ipcMain.handle('save-fork-context', (_event, threadId, markdown) => writeForkContext(attachmentsDir(), threadId, markdown));
  ipcMain.handle('save-reply-context', (_event, messageId, markdown) => writeReplyContext(attachmentsDir(), messageId, markdown));

  ipcMain.handle('send-to-bot', async (_event, payload) => {
    const result = await sendToBot(payload);
    // Quick-win feedback expects no reply, so it doesn't wait for one like a chat message.
    if (result.ok && !payload.feedback) syncer.messageSent(payload.thread_id);
    return result;
  });

  ipcMain.handle('open-diff', (_event, fileName) => openDiff(fileName));

  ipcMain.handle('read-markdown', (_event, fileName) => readMarkdown(fileName));
  ipcMain.handle('watch-markdown', (_event, fileName) => watchMarkdown(fileName));
  ipcMain.handle('unwatch-markdown', (_event, fileName) => unwatchMarkdown(fileName));

  ipcMain.handle('wait-for-backup', (_event, fileName, waitMs) => waitForBackup(fileName, waitMs));

  ipcMain.handle('copy-text', (_event, text) => {
    if (typeof text === 'string') clipboard.writeText(text);
  });

  ipcMain.handle('read-clipboard-text', () => clipboard.readText());

  // File links name a ticket or PR file; copy the proposed file's real path, resolved like openDiff.
  ipcMain.handle('copy-file-path', (_event, fileName) => {
    const target = diffTarget(fileName, os.homedir());
    if (!target) return null;
    clipboard.writeText(target.proposed);
    return target.proposed;
  });

  ipcMain.handle('files-exist', (_event, fileNames) => filesExist(fileNames, os.homedir()));

  ipcMain.handle('save-markdown', (_event, fileName, text) => saveMarkdown(fileName, text));

  ipcMain.handle('approve-file', (_event, fileName) => approveFile(fileName));
  ipcMain.handle('unapprove-file', (_event, fileName) => unapproveFile(fileName));
  ipcMain.handle('approval-states', (_event, fileNames) => approvalStates(fileNames));
  ipcMain.handle('approval-diff', (_event, fileName) => approvalDiff(fileName));

  ipcMain.handle('save-attachment', (_event, name, bytes) => saveAttachment(name, bytes));
  ipcMain.handle('save-attachment-path', (_event, name, source) => saveAttachmentPath(name, source));
  ipcMain.handle('open-attachment', (_event, file) => openAttachment(file));

  app.whenReady().then(() => {
    protocol.handle(IMAGE_SCHEME, serveAttachment);
    loadStore();
    purgeDroppedItems();
    safeProcessInbox();
    watchInbox();
    createWindow();

    syncer.request('launch');
    setInterval(() => syncer.request('timer'), syncMs('TIMER', SYNC_TIMER_MS));
    powerMonitor.on('resume', () => syncer.request('resume'));
    powerMonitor.on('unlock-screen', () => syncer.request('resume'));

    slackSocket.restart();
    // A connection that went quiet during sleep may never report closing; start a fresh one.
    powerMonitor.on('resume', () => slackSocket.restart());
    app.on('before-quit', () => slackSocket.stop());

    backup.check();
    setInterval(() => {
      purgeDroppedItems();
      backup.check();
    }, Math.min(BACKUP_CHECK_MS, backupEveryMs));

    // Dock click, `open`, Logi "Bring to foreground": also restore a minimized or hidden window.
    app.on('activate', () => showWindow());
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}

start();
