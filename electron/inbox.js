const { PATTERNS } = require('./diffTargets');

const KINDS = ['fyi', 'decision', 'chat'];
const DEFAULT_THREAD_TITLES = ['New discussion', 'New thread'];
const TODO_PRIORITIES = ['unsorted', 'urgent', 'medium', 'later'];
/** Received bot to-do ids are remembered this long, past the 14-day sync window, so resends are recognized. */
const RECEIVED_KEEP_MS = 30 * 24 * 60 * 60 * 1000;

/** Check an existing item off (or reopen it) when Noah asks Chief of Staff to. */
const UPDATE_KINDS = ['todo_update', 'followup_update'];

const nonEmpty = (/** @type {unknown} */ v) => typeof v === 'string' && v.trim() !== '';

/**
 * @param {any} r
 * @returns {string | null} reason the reply is invalid, or null if valid
 */
function validateReply(r) {
  if (!r || typeof r !== 'object') return 'not an object';
  if (r.kind === 'todo') return validateTodo(r);
  if (r.kind === 'followup') return validateFollowup(r);
  if (UPDATE_KINDS.includes(r.kind)) return validateUpdate(r);
  if (!nonEmpty(r.id)) return 'missing id';
  if (!nonEmpty(r.thread_id)) return 'missing thread_id';
  if (!KINDS.includes(r.kind)) return `invalid kind ${JSON.stringify(r.kind)}`;
  if (!nonEmpty(r.text)) return 'missing text';
  if (!nonEmpty(r.created_at) || Number.isNaN(Date.parse(r.created_at))) return 'invalid created_at';
  if (r.options !== undefined && (!Array.isArray(r.options) || !r.options.every(nonEmpty))) {
    return 'options must be an array of strings';
  }
  if (r.from !== undefined && typeof r.from !== 'string') return 'from must be a string';
  if (r.title !== undefined && typeof r.title !== 'string') return 'title must be a string';
  if (r.rename !== undefined && typeof r.rename !== 'boolean') return 'rename must be a boolean';
  return null;
}

/**
 * A bot to-do: `kind: "todo"` in the inbox, deduped by id like replies.
 * @param {any} r
 * @returns {string | null}
 */
function validateTodo(r) {
  if (!nonEmpty(r.id)) return 'missing id';
  if (r.quick !== undefined && typeof r.quick !== 'boolean') return 'quick must be a boolean';
  // `{ kind, id, quick }` alone only updates a to-do already in the list.
  if (r.title === undefined && r.quick !== undefined) return null;
  if (!nonEmpty(r.title)) return 'missing title';
  if (!nonEmpty(r.created_at) || Number.isNaN(Date.parse(r.created_at))) return 'invalid created_at';
  return validateDetails(r);
}

/** What a `todo_update` can change; at least one is required. */
const TODO_EDIT_FIELDS = ['done', 'title', 'description', 'why', 'priority', 'due', 'quick', 'person', 'links', 'add_links'];
const LINKS_SHAPE = 'an array of { label, url } or { threadId, messageId? }';

/**
 * `kind: "followup_update"`: `{ id, done }`. `kind: "todo_update"`: `{ id }` plus any of TODO_EDIT_FIELDS, for an
 * item already in the list.
 * @param {any} r
 * @returns {string | null}
 */
function validateUpdate(r) {
  if (!nonEmpty(r.id)) return 'missing id';
  if (r.thread_id !== undefined && typeof r.thread_id !== 'string') return 'thread_id must be a string';
  if (r.kind === 'followup_update') {
    if (r.done !== undefined && typeof r.done !== 'boolean') return 'done must be true or false';
    if (r.needs_attention !== undefined && typeof r.needs_attention !== 'boolean') return 'needs_attention must be true or false';
    if (r.done === undefined && r.needs_attention === undefined) return 'done or needs_attention is required';
    return null;
  }
  if (!TODO_EDIT_FIELDS.some((k) => r[k] !== undefined)) return `nothing to update (${TODO_EDIT_FIELDS.join(', ')})`;
  if (r.done !== undefined && typeof r.done !== 'boolean') return 'done must be true or false';
  if (r.title !== undefined && !nonEmpty(r.title)) return 'title must be a non-empty string';
  for (const key of ['description', 'why']) {
    if (r[key] !== undefined && r[key] !== null && typeof r[key] !== 'string') return `${key} must be a string or null`;
  }
  if (r.priority !== undefined && !TODO_PRIORITIES.includes(r.priority)) return `invalid priority ${JSON.stringify(r.priority)}`;
  if (r.due !== undefined && r.due !== null && r.due !== '' && !validDate(r.due)) return `invalid due ${JSON.stringify(r.due)} (YYYY-MM-DD, "" or null)`;
  if (r.quick !== undefined && typeof r.quick !== 'boolean') return 'quick must be a boolean';
  if (r.person !== undefined && r.person !== null && (typeof r.person !== 'string' || !r.person.trim())) return 'person must be a non-empty string or null';
  if (r.links !== undefined && r.add_links !== undefined) return 'links and add_links can\'t both be set';
  for (const key of ['links', 'add_links']) {
    if (r[key] !== undefined && (!Array.isArray(r[key]) || !r[key].every(validLink))) return `${key} must be ${LINKS_SHAPE}`;
  }
  return null;
}

/**
 * A bot follow-up: `kind: "followup"`, something to raise with `person` next time. A later file with the same id
 * replaces it.
 * @param {any} r
 * @returns {string | null}
 */
function validateFollowup(r) {
  if (!nonEmpty(r.id)) return 'missing id';
  if (!nonEmpty(r.person)) return 'missing person';
  if (!nonEmpty(r.title)) return 'missing title';
  if (!nonEmpty(r.created_at) || Number.isNaN(Date.parse(r.created_at))) return 'invalid created_at';
  if (r.origin !== undefined && typeof r.origin !== 'string') return 'origin must be a string';
  if (r.needs_attention !== undefined && typeof r.needs_attention !== 'boolean') return 'needs_attention must be true or false';
  if (r.mentioned_at !== undefined && (typeof r.mentioned_at !== 'string' || Number.isNaN(Date.parse(r.mentioned_at)))) return 'invalid mentioned_at';
  return validateDetails(r);
}

/**
 * The optional fields to-dos and follow-ups share.
 * @param {any} r
 * @returns {string | null}
 */
function validateDetails(r) {
  if (r.priority !== undefined && !TODO_PRIORITIES.includes(r.priority)) return `invalid priority ${JSON.stringify(r.priority)}`;
  if (r.due !== undefined && !validDate(r.due)) return `invalid due ${JSON.stringify(r.due)} (YYYY-MM-DD)`;
  for (const key of ['why', 'description', 'from', 'thread_id']) {
    if (r[key] !== undefined && typeof r[key] !== 'string') return `${key} must be a string`;
  }
  if (r.person !== undefined && (typeof r.person !== 'string' || !r.person.trim())) return 'person must be a non-empty string';
  if (r.links !== undefined && (!Array.isArray(r.links) || !r.links.every(validLink))) {
    return `links must be ${LINKS_SHAPE}`;
  }
  return null;
}

/** @param {unknown} v */
function validDate(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  return new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);
}

/** @param {any} l */
function validLink(l) {
  if (!l || typeof l !== 'object') return false;
  if (l.label !== undefined && typeof l.label !== 'string') return false;
  if ('url' in l) return nonEmpty(l.label) && typeof l.url === 'string' && /^https?:\/\//.test(l.url);
  return nonEmpty(l.threadId) && (l.messageId === undefined || nonEmpty(l.messageId));
}

/**
 * A validated inbox to-do in the list's shape (renderer/src/data/todos.ts); `from` becomes `source`, and
 * `thread_id` a thread link unless `links` already has one to that thread.
 * @param {any} r
 * @param {Date} now
 */
function inboxTodo(r, now) {
  const links = [...(r.links ?? [])];
  if (nonEmpty(r.thread_id) && !links.some((l) => l.threadId === r.thread_id)) links.push({ threadId: r.thread_id });
  return {
    id: r.id,
    title: r.title.trim(),
    priority: r.priority ?? 'unsorted',
    ...(nonEmpty(r.description) ? { description: r.description.trim() } : {}),
    ...(r.due ? { due: r.due } : {}),
    created_at: new Date(r.created_at).toISOString(),
    updated_at: now.toISOString(),
    done_at: null,
    source: nonEmpty(r.from) ? r.from.trim() : 'Bot',
    ...(nonEmpty(r.why) ? { why: r.why.trim() } : {}),
    ...(links.length ? { links } : {}),
    ...(r.quick === true ? { quick: true } : {}),
    ...(nonEmpty(r.person) ? { person: r.person.trim().replace(/\s+/g, ' ') } : {}),
  };
}

/**
 * Adds inbox to-dos whose id is new: not in the list, not received before (even if since deleted), not earlier
 * in this batch. `received` remembers bot to-do ids for RECEIVED_KEEP_MS. A file for a to-do already in the list
 * only changes its `quick`; anything else about it is a duplicate.
 * @param {{ items: any[], received: { id: string, at: string }[] }} todos
 * @param {any[]} replies validated `kind: "todo"` inbox files
 * @param {Date} now
 */
function mergeInboxTodos(todos, replies, now) {
  const seen = new Set([...todos.items.map((t) => t.id), ...todos.received.map((r) => r.id)]);
  const items = [...todos.items];
  /** @type {any[]} */
  const added = [];
  /** @type {Map<string, any>} */
  const updated = new Map();
  /** @type {string[]} */
  const duplicates = [];
  for (const r of replies) {
    const index = items.findIndex((t) => t.id === r.id);
    if (index !== -1 && typeof r.quick === 'boolean' && !!items[index].quick !== r.quick) {
      items[index] = { ...items[index], quick: r.quick, updated_at: now.toISOString() };
      updated.set(r.id, items[index]);
      continue;
    }
    if (seen.has(r.id) || r.title === undefined) {
      duplicates.push(r.id);
      continue;
    }
    seen.add(r.id);
    added.push(inboxTodo(r, now));
  }
  const keepAfter = now.getTime() - RECEIVED_KEEP_MS;
  const received = [
    ...todos.received.filter((r) => Date.parse(r.at) >= keepAfter),
    ...added.map((t) => ({ id: t.id, at: now.toISOString() })),
  ];
  return { todos: { items: [...items, ...added], received }, added, updated: [...updated.values()], duplicates };
}

/**
 * A validated inbox follow-up: a to-do with a `person` (renderer/src/data/followups.ts). Quick Wins are to-dos only.
 * @param {any} r
 * @param {Date} now
 */
function inboxFollowup(r, now) {
  const mentioned = r.needs_attention === true ? new Date(r.mentioned_at || r.created_at).toISOString() : r.mentioned_at ? new Date(r.mentioned_at).toISOString() : undefined;
  return {
    ...inboxTodo({ ...r, quick: undefined }, now),
    person: r.person.trim(),
    ...(nonEmpty(r.origin) ? { origin: r.origin.trim() } : {}),
    ...(r.needs_attention === true ? { needs_attention: true } : {}),
    ...(mentioned ? { mentioned_at: mentioned } : {}),
  };
}

/**
 * Adds new follow-ups and replaces ones already in the list (keeping whether they're done and their manual order). An id received before
 * but no longer in the list was deleted, so it stays deleted. `changed` is every added or replaced item, once.
 * @param {{ items: any[], received: { id: string, at: string }[] }} list
 * @param {any[]} replies validated `kind: "followup"` inbox files
 * @param {Date} now
 */
function mergeInboxFollowups(list, replies, now) {
  const items = [...list.items];
  const received = new Set(list.received.map((r) => r.id));
  /** @type {string[]} */
  const added = [];
  /** @type {string[]} */
  const updated = [];
  /** @type {string[]} */
  const duplicates = [];
  for (const r of replies) {
    const index = items.findIndex((f) => f.id === r.id);
    if (index !== -1) {
      // Noah's own state survives the resend: whether it's done or dropped, where he dragged it, and his comments.
      const { done_at = null, order, dropped_at, comments } = items[index];
      items[index] = { ...inboxFollowup(r, now), done_at, ...(order !== undefined ? { order } : {}), ...(dropped_at ? { dropped_at } : {}), ...(comments ? { comments } : {}) };
      if (!added.includes(r.id)) updated.push(r.id);
    } else if (received.has(r.id)) {
      duplicates.push(r.id);
    } else {
      items.push(inboxFollowup(r, now));
      added.push(r.id);
    }
  }
  const keepAfter = now.getTime() - RECEIVED_KEEP_MS;
  const next = {
    items,
    received: [...list.received.filter((r) => Date.parse(r.at) >= keepAfter), ...added.map((id) => ({ id, at: now.toISOString() }))],
  };
  const changed = items.filter((f) => added.includes(f.id) || updated.includes(f.id));
  return { list: next, added, updated, duplicates, changed };
}

/**
 * Applies `todo_update` / `followup_update` files in order, like Noah's checkbox: done sets `done_at` (and
 * `updated_at`) to now, not done clears it. One already in that state is left alone, so a resend changes nothing.
 * An id not in the list (never there, or deleted) is `unknown`, and nothing is created for it.
 * @param {{ items: any[], received: { id: string, at: string }[] }} list
 * @param {{ id: string, done?: boolean, needs_attention?: boolean }[]} updates
 * @param {Date} now
 */
function applyDoneUpdates(list, updates, now) {
  const items = [...list.items];
  /** @type {Map<string, any>} */
  const changed = new Map();
  /** @type {string[]} */
  const unchanged = [];
  /** @type {string[]} */
  const unknown = [];
  for (const u of updates) {
    const index = items.findIndex((t) => t.id === u.id);
    if (index === -1) unknown.push(u.id);
    else {
      const cur = items[index];
      const doneSame = u.done === undefined || !!cur.done_at === u.done;
      const attentionSame = u.needs_attention === undefined || !!cur.needs_attention === u.needs_attention;
      if (doneSame && attentionSame && !(u.done === true && cur.needs_attention)) unchanged.push(u.id);
      else {
        const done = u.done === undefined ? !!cur.done_at : u.done;
        items[index] = {
          ...cur,
          ...(u.done !== undefined ? { done_at: u.done ? now.toISOString() : null } : {}),
          ...(done || u.needs_attention === false ? { needs_attention: false } : u.needs_attention === true ? { needs_attention: true } : {}),
          updated_at: now.toISOString(),
        };
        changed.set(u.id, items[index]);
      }
    }
  }
  return { list: { ...list, items }, changed: [...changed.values()], unchanged, unknown };
}

/** A URL link is the same link by its url; a thread link by its thread and message. @param {any} l */
const linkKey = (l) => ('url' in l ? `url ${l.url}` : `thread ${l.threadId} ${l.messageId ?? ''}`);

/**
 * A to-do with a validated `todo_update`'s fields applied; anything the update leaves out is kept as is. Returns
 * the same object when nothing changes, else a copy with `updated_at` now.
 * @param {any} todo
 * @param {any} u
 * @param {Date} now
 */
function editTodo(todo, u, now) {
  const next = { ...todo };
  const set = (/** @type {string} */ key, /** @type {unknown} */ value) => {
    if (value === undefined) delete next[key];
    else next[key] = value;
  };
  if (u.done !== undefined && !!todo.done_at !== u.done) next.done_at = u.done ? now.toISOString() : null;
  if (u.title !== undefined) next.title = u.title.trim();
  for (const key of ['description', 'why']) if (u[key] !== undefined) set(key, nonEmpty(u[key]) ? u[key].trim() : undefined);
  if (u.priority !== undefined) next.priority = u.priority;
  if (u.due !== undefined) set('due', u.due || undefined);
  // Like Noah's toggle: an explicit false rather than a dropped key; absent already means not quick.
  if (u.quick !== undefined && !!todo.quick !== u.quick) next.quick = u.quick;
  if (u.person !== undefined) set('person', u.person === null ? undefined : u.person.trim().replace(/\s+/g, ' '));
  if (u.links !== undefined) set('links', u.links.length ? u.links : undefined);
  if (u.add_links !== undefined) {
    const have = new Set((todo.links ?? []).map(linkKey));
    const added = u.add_links.filter((/** @type {any} */ l) => !have.has(linkKey(l)) && have.add(linkKey(l)));
    if (added.length) next.links = [...(todo.links ?? []), ...added];
  }
  return JSON.stringify(next) === JSON.stringify(todo) ? todo : { ...next, updated_at: now.toISOString() };
}

/**
 * Applies `todo_update` files in order. An id not in the list (never there, or deleted) is `unknown`, and nothing is
 * created for it; one that changes nothing (a resend) is `unchanged`.
 * @param {{ items: any[], received: { id: string, at: string }[] }} list
 * @param {any[]} updates validated `todo_update` files
 * @param {Date} now
 */
function applyTodoUpdates(list, updates, now) {
  const items = [...list.items];
  /** @type {Map<string, any>} */
  const changed = new Map();
  /** @type {string[]} */
  const unchanged = [];
  /** @type {string[]} */
  const unknown = [];
  for (const u of updates) {
    const index = items.findIndex((t) => t.id === u.id);
    if (index === -1) {
      unknown.push(u.id);
      continue;
    }
    const next = editTodo(items[index], u, now);
    if (next === items[index]) unchanged.push(u.id);
    else changed.set(u.id, (items[index] = next));
  }
  return { list: { ...list, items }, changed: [...changed.values()], unchanged, unknown };
}

/**
 * The title an inbox reply gives its existing thread, or null to leave it. `rename: true` means Noah asked CoS to
 * rename it, so it wins over any name; otherwise `title` only replaces a default name he hasn't set himself.
 * @param {{ title: string, named?: boolean }} thread
 * @param {{ title?: string, rename?: boolean }} reply
 * @returns {string | null}
 */
function replyTitle(thread, reply) {
  if (reply.rename === true) {
    const title = reply.title?.trim();
    return title && title !== thread.title ? title : null;
  }
  return reply.title && !thread.named && DEFAULT_THREAD_TITLES.includes(thread.title) ? reply.title : null;
}

const SOURCE_WORD = 'slack|linear|github|gmail|email|wispr|meeting';
const FORMAT_WORD = 'thread|message|msg|question|link|ticket|post|dm|ask|note|mention|reply';
/** Source, then a format word within the next two words: "Slack thread", "GitHub PR link". */
const SOURCE_THEN_FORMAT = new RegExp(`\\b(?:${SOURCE_WORD})\\b(?:[^\\w]+[\\w'-]+){0,2}[^\\w]+(?:${FORMAT_WORD})\\b`, 'i');
const BARE_SOURCE_TITLE = /^(?:question|pasted link|new question|quick question|.+['’]s question)$/i;

/**
 * True when a thread title names a source or format instead of a subject.
 * @param {unknown} title
 */
function isSourceTitle(title) {
  if (typeof title !== 'string') return false;
  const text = title.trim();
  return /slack\s+thread/i.test(text) || BARE_SOURCE_TITLE.test(text) || SOURCE_THEN_FORMAT.test(text);
}

const FILE_STATUSES = ['draft', 'waiting', 'ready', 'filed', 'dropped'];
const LINEAR_KEY = /^[A-Za-z][A-Za-z0-9]*-\d+$/;

/**
 * The canonical name (renderer/src/data/diffFiles.ts) of a `file_statuses` file, which may carry its folder
 * (`~/rows/grok/tickets/proposed-versions/…`, `~/rows/grok/feature-plans/…`), or null when it isn't one.
 * @param {unknown} file
 */
function statusFileName(file) {
  if (!nonEmpty(file)) return null;
  const parts = /** @type {string} */ (file).trim().split(/[\\/]/);
  const base = parts[parts.length - 1];
  const name = parts[parts.length - 2] === 'feature-plans' ? `feature-plans/${base}` : base;
  return PATTERNS.some(([, re]) => re.test(name)) ? name : null;
}

/**
 * Merges a reply's optional `file_statuses` into its thread's; malformed entries and unknown statuses are skipped
 * (counted in `ignored`), never rejecting the reply. An entry without `linear_key` keeps the saved one.
 * @param {Record<string, { status: string, linearKey?: string, updatedAt?: number }> | undefined} existing
 * @param {unknown} entries
 * @param {number} now
 */
function mergeFileStatuses(existing, entries, now) {
  const fileStatuses = { ...existing };
  /** @type {string[]} */
  const changed = [];
  let ignored = 0;
  for (const e of Array.isArray(entries) ? entries : entries === undefined ? [] : [null]) {
    const file = e && typeof e === 'object' ? statusFileName(e.file) : null;
    if (!file || !FILE_STATUSES.includes(e.status)) {
      ignored++;
      continue;
    }
    const linearKey = typeof e.linear_key === 'string' && LINEAR_KEY.test(e.linear_key.trim()) ? e.linear_key.trim().toUpperCase() : fileStatuses[file]?.linearKey;
    fileStatuses[file] = { status: e.status, ...(linearKey ? { linearKey } : {}), updatedAt: now };
    changed.push(file);
  }
  return { fileStatuses, changed, ignored };
}

const DROPPED_KEEP_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Removes items dropped more than 30 days ago; `received` is left alone.
 * @param {{ items: any[], received: { id: string, at: string }[] }} list
 * @param {Date} now
 */
function purgeDropped(list, now) {
  const old = (/** @type {any} */ t) => !!t.dropped_at && now.getTime() - Date.parse(t.dropped_at) > DROPPED_KEEP_MS;
  return { list: { ...list, items: list.items.filter((t) => !old(t)) }, purged: list.items.filter(old).map((t) => t.id) };
}

module.exports = { applyDoneUpdates, applyTodoUpdates, DROPPED_KEEP_MS, TODO_EDIT_FIELDS, isSourceTitle, mergeFileStatuses, purgeDropped, mergeInboxFollowups, mergeInboxTodos, replyTitle, UPDATE_KINDS, validateReply };
