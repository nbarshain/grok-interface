// Run: node scripts/check-todo-updates.mjs
import { createRequire } from 'node:module';

const { applyDoneUpdates, applyTodoUpdates, mergeInboxTodos, validateReply } = createRequire(import.meta.url)('../electron/inbox.js');

const now = new Date('2026-12-18T03:00:00.000Z');
const later = new Date('2026-12-18T04:00:00.000Z');
const upd = (fields) => ({ kind: 'todo_update', id: 'fake-1', ...fields });
const comments = [{ id: 'c1', text: 'Fake comment', created_at: '2026-12-17T10:00:00.000Z' }];
const base = {
  id: 'fake-1',
  title: 'Fake: renew the sample domain',
  priority: 'medium',
  description: 'Fake notes',
  why: 'Fake: expires soon',
  due: '2026-12-20',
  created_at: '2026-12-10T00:00:00.000Z',
  updated_at: '2026-12-10T00:00:00.000Z',
  done_at: null,
  source: 'Chief of Staff',
  links: [{ label: 'Fake ticket', url: 'https://example.com/fake/1' }, { threadId: 't1', messageId: 'm1' }, { threadId: 't2' }],
  comments,
  order: 3,
};
const done = { ...base, id: 'fake-done', done_at: '2026-12-15T00:00:00.000Z' };
const dropped = { ...base, id: 'fake-dropped', dropped_at: '2026-12-16T00:00:00.000Z', quick: true };
const list = { items: [base, done, dropped], received: [{ id: 'fake-old', at: '2026-12-01T00:00:00.000Z' }] };
const apply = (...updates) => applyTodoUpdates(list, updates, now);
const one = (fields) => apply(upd(fields)).list.items[0];
const { id, title, updated_at, ...untouched } = base;
const keep = (item) => Object.fromEntries(Object.keys(untouched).map((k) => [k, item[k]]));

const added = apply(
  upd({
    add_links: [
      { label: 'Same url, new label', url: 'https://example.com/fake/1' },
      { threadId: 't1', messageId: 'm1' },
      { threadId: 't2' },
      { threadId: 't1' },
      { threadId: 't2', messageId: 'm9' },
      { label: 'Fake doc', url: 'https://example.com/fake/doc' },
      { label: 'Fake doc again', url: 'https://example.com/fake/doc' },
    ],
    title: 'Fake: renew the sample domain today',
  }),
);
const resent = applyTodoUpdates(added.list, [upd({ add_links: [{ label: 'Fake doc', url: 'https://example.com/fake/doc' }, { threadId: 't1' }], title: 'Fake: renew the sample domain today' })], later);
const doneTwice = applyTodoUpdates(list, [{ kind: 'todo_update', id: 'fake-done', done: true }, upd({ done: true }), upd({ done: true })], now);
const reopened = applyTodoUpdates(list, [{ kind: 'todo_update', id: 'fake-done', done: false }], now).list.items[1];
const unknown = applyTodoUpdates(list, [{ kind: 'todo_update', id: 'fake-deleted', title: 'Fake' }, { kind: 'todo_update', id: 'fake-old', done: true }], now);
const followupDone = applyDoneUpdates({ items: [{ ...base, person: 'Fake Person' }], received: [] }, [{ kind: 'followup_update', id: 'fake-1', done: true }], now).list.items[0];
const quickTodo = mergeInboxTodos({ items: [{ ...base, quick: true }], received: [] }, [{ kind: 'todo', id: 'fake-1', quick: false }], now);
const editedQuick = one({ quick: true });
const clearedQuick = applyTodoUpdates({ items: [dropped], received: [] }, [{ kind: 'todo_update', id: 'fake-dropped', quick: false }], now).list.items[0];

const cases = [
  // Validation
  ['valid: done only (todo_update and followup_update), with thread_id', [validateReply(upd({ done: true, thread_id: 'todo-chat' })), validateReply({ kind: 'followup_update', id: 'x', done: false })], [null, null]],
  ['valid: each edit field alone, clears included', [{ title: 'T' }, { description: null }, { description: '' }, { why: 'W' }, { why: null }, { priority: 'urgent' }, { due: '2026-12-31' }, { due: '' }, { due: null }, { quick: false }, { links: [] }, { add_links: [{ threadId: 't9' }] }].map((f) => validateReply(upd(f))), Array(12).fill(null)],
  ['followup_update needs done or needs_attention; edit fields don\'t count for it', [validateReply({ kind: 'followup_update', id: 'x', title: 'T' }), validateReply({ kind: 'followup_update', id: 'x', done: 'yes' }), validateReply({ kind: 'followup_update', id: 'x', needs_attention: false })], ['done or needs_attention is required', 'done must be true or false', null]],
  ['rejects: missing id, no updatable field', [validateReply({ kind: 'todo_update', id: ' ', done: true }), validateReply({ kind: 'todo_update', id: 'x', thread_id: 't' })], ['missing id', 'nothing to update (done, title, description, why, priority, due, quick, person, links, add_links)']],
  ['rejects: links and add_links together', validateReply(upd({ links: [], add_links: [] })), "links and add_links can't both be set"],
  ['rejects: bad priority, due, title, done, quick', [upd({ priority: 'asap' }), upd({ due: '2026-02-30' }), upd({ due: 'tomorrow' }), upd({ title: '  ' }), upd({ title: null }), upd({ done: 'yes' }), upd({ quick: 1 })].map(validateReply), ['invalid priority "asap"', 'invalid due "2026-02-30" (YYYY-MM-DD, "" or null)', 'invalid due "tomorrow" (YYYY-MM-DD, "" or null)', 'title must be a non-empty string', 'title must be a non-empty string', 'done must be true or false', 'quick must be a boolean']],
  ['rejects: wrong types for description, why, links, add_links, thread_id', [upd({ description: 5 }), upd({ why: false }), upd({ links: 'x' }), upd({ add_links: [{ url: 'https://example.com' }] }), upd({ add_links: [{ label: 'L', url: 'ftp://x' }] }), upd({ done: true, thread_id: 5 })].map(validateReply), ['description must be a string or null', 'why must be a string or null', 'links must be an array of { label, url } or { threadId, messageId? }', 'add_links must be an array of { label, url } or { threadId, messageId? }', 'add_links must be an array of { label, url } or { threadId, messageId? }', 'thread_id must be a string']],
  ['kind "todo" { id, quick } update still valid and still applies', [validateReply({ kind: 'todo', id: 'fake-1', quick: false }), quickTodo.updated.map((t) => [t.id, t.quick])], [null, [['fake-1', false]]]],

  // Partial edits
  ['title, description, why, priority, due: only those change, trimmed, updated_at now', [one({ title: '  Fake: new title ' }).title, one({ description: ' Fake new notes ' }).description, one({ why: 'Fake: new reason' }).why, one({ priority: 'urgent' }).priority, one({ due: '2026-12-31' }).due, one({ priority: 'later' }).updated_at], ['Fake: new title', 'Fake new notes', 'Fake: new reason', 'urgent', '2026-12-31', now.toISOString()]],
  ['an edit keeps every other field exactly (comments, order, links, done_at, created_at, source…)', keep(one({ title: 'Fake: other title' })), untouched],
  ['clearing: due null, description "", why null drop the keys; the rest stays', (() => { const t = one({ due: null, description: '', why: null }); return ['due', 'description', 'why'].map((k) => k in t).concat([t.title === base.title, t.comments === comments]); })(), [false, false, false, true, true]],
  ['clearing a field that is already absent is a no-op', applyTodoUpdates({ items: [{ ...base, due: undefined }].map(({ due, ...t }) => t), received: [] }, [upd({ due: '' })], now).unchanged, ['fake-1']],
  ['quick: true sets it; quick: false on a quick win sets false (like the toggle) and keeps dropped_at', [editedQuick.quick, clearedQuick.quick, clearedQuick.dropped_at], [true, false, dropped.dropped_at]],
  ['quick: false on a never-quick to-do changes nothing', apply(upd({ quick: false })).unchanged, ['fake-1']],

  // Links
  ['add_links: appends only new links, in order; same url or same thread+message is a duplicate', added.list.items[0].links, [...base.links, { threadId: 't1' }, { threadId: 't2', messageId: 'm9' }, { label: 'Fake doc', url: 'https://example.com/fake/doc' }]],
  ['add_links with an edit: both applied, comments and order kept', [added.changed.map((t) => t.id), added.list.items[0].title, added.list.items[0].comments, added.list.items[0].order], [['fake-1'], 'Fake: renew the sample domain today', comments, 3]],
  ['resending the same update changes nothing (unchanged, updated_at kept)', [resent.changed, resent.unchanged, resent.list.items[0].updated_at], [[], ['fake-1'], now.toISOString()]],
  ['links replaces them all; [] clears (key dropped)', [one({ links: [{ threadId: 't5' }] }).links, 'links' in one({ links: [] })], [[{ threadId: 't5' }], false]],

  // Done
  ['done: true checks off an open one, leaves an already done one (its done_at kept)', [doneTwice.changed.map((t) => [t.id, t.done_at]), doneTwice.unchanged, doneTwice.list.items[1].done_at], [[['fake-1', now.toISOString()]], ['fake-done', 'fake-1'], done.done_at]],
  ['done: false reopens; omitting done keeps done_at', [reopened.done_at, applyTodoUpdates(list, [{ kind: 'todo_update', id: 'fake-done', title: 'Fake: still done' }], now).list.items[1].done_at], [null, done.done_at]],
  ['followup_update done still works the old way', [followupDone.done_at, followupDone.comments, followupDone.person], [now.toISOString(), comments, 'Fake Person']],

  // Unknown
  ['unknown id (never added, or deleted but still in received) creates nothing', [unknown.unknown, unknown.list.items.length, unknown.changed], [['fake-deleted', 'fake-old'], 3, []]],
  ['the input list is not mutated', [list.items[0].title, list.items[0].links.length, list.items.length], [base.title, 3, 3]],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(100)} → ${JSON.stringify(actual).slice(0, 100)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
