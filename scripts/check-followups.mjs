// Run: node scripts/check-followups.mjs
import { createRequire } from 'node:module';
import { groupFollowups, newFollowup } from '../renderer/src/data/followups.ts';
import { parseTodos } from '../renderer/src/data/todos.ts';

const require = createRequire(import.meta.url);
const { mergeInboxFollowups, mergeInboxTodos, validateReply } = require('../electron/inbox.js');
const { backupPayload } = require('../electron/backup.js');
const { syncPayload } = require('../electron/sync.js');

const now = new Date('2026-12-14T20:00:00.000Z');
const at = (min) => new Date(Date.UTC(2026, 11, 14, 12, min)).toISOString();
const file = (id, extra = {}) => ({ kind: 'followup', id, person: 'Alex Example', title: `Fake ${id}`, created_at: at(0), ...extra });
const empty = { items: [], received: [] };

const full = file('fake-f1', {
  why: 'Fake: came up in the sample sync',
  description: 'Ask:\nFake question for the demo\n\nContext:\n- Sample point',
  links: [{ label: 'Fake doc', url: 'https://example.com/doc' }],
  from: 'Chief of Staff',
  thread_id: 'fake-thread-1',
});
const first = mergeInboxFollowups(empty, [full], now);
const item = first.list.items[0];

const later = new Date('2026-12-14T21:00:00.000Z');
const doneList = { ...first.list, items: [{ ...item, done_at: at(30) }] };
const updated = mergeInboxFollowups(doneList, [file('fake-f1', { person: 'Blake Sample', title: 'Fake f1, reworded', created_at: at(5) })], later);

const deleted = mergeInboxFollowups({ items: [], received: first.list.received }, [file('fake-f1')], later);
const batch = mergeInboxFollowups(empty, [file('fake-f2'), file('fake-f2', { title: 'Fake f2 v2' })], now);
const old = mergeInboxFollowups({ items: [], received: [{ id: 'fake-gone', at: '2026-10-01T00:00:00.000Z' }] }, [file('fake-f3')], now);

const f = (id, person, min, extra = {}) => ({ id, title: `Fake ${id}`, priority: 'unsorted', person, created_at: at(min), updated_at: at(min), done_at: null, ...extra });
const groups = groupFollowups([
  f('a1', 'Alex Example', 10), f('b1', 'Blake Sample', 50), f('a2', 'Alex  Example', 40), f('a0', 'alex example', 2), f('c1', 'Casey Placeholder', 30),
  f('c0', 'Casey Placeholder', 5), f('d1', 'Drew Demo', 60, { done_at: at(70) }), f('b0', 'Blake Sample', 1, { done_at: at(80) }),
]);

const cases = [
  ['valid: a full follow-up', validateReply(full), null],
  ['valid: only id, person, title, created_at are required', validateReply(file('fake-min')), null],
  ['reject: missing person', validateReply(file('x', { person: ' ' })), 'missing person'],
  ['reject: missing title', validateReply(file('x', { title: undefined })), 'missing title'],
  ['reject: missing id', validateReply(file('', {})), 'missing id'],
  ['reject: bad created_at', validateReply(file('x', { created_at: 'soon' })), 'invalid created_at'],
  ['reject: why not a string', validateReply(file('x', { why: 3 })), 'why must be a string'],
  ['reject: bad links', validateReply(file('x', { links: [{ label: 'x', url: 'javascript:alert(1)' }] })), 'links must be an array of { label, url } or { threadId, messageId? }'],
  ['add: list shape (from -> source, thread_id -> link)', item, {
    id: 'fake-f1', title: 'Fake fake-f1', priority: 'unsorted', description: full.description, created_at: at(0), updated_at: now.toISOString(), done_at: null,
    source: 'Chief of Staff', why: full.why, links: [...full.links, { threadId: 'fake-thread-1' }], person: 'Alex Example',
  }],
  ['add: priority and due kept like a to-do; quick is to-dos only', (({ priority, due, quick }) => ({ priority, due, quick }))(mergeInboxFollowups(empty, [file('x', { due: '2026-12-20', quick: true, priority: 'urgent' })], now).list.items[0]), { priority: 'urgent', due: '2026-12-20' }],
  ['add: priority defaults to unsorted', mergeInboxFollowups(empty, [file('x')], now).list.items[0].priority, 'unsorted'],
  ['reject: bad priority or due, as for to-dos', [validateReply(file('x', { priority: 'asap' })), validateReply(file('x', { due: '2026-02-30' }))], ['invalid priority "asap"', 'invalid due "2026-02-30" (YYYY-MM-DD)']],
  ['same fields as the to-do built from the same file', (() => { const t = mergeInboxTodos(empty, [{ ...full, kind: 'todo', due: '2026-12-20', priority: 'medium' }], now).todos.items[0]; const fo = mergeInboxFollowups(empty, [{ ...full, due: '2026-12-20', priority: 'medium' }], now).list.items[0]; const { person, ...rest } = fo; return [JSON.stringify(rest) === JSON.stringify(t), person]; })(), [true, 'Alex Example']],
  ['add: reported and remembered', [first.added, first.changed.length, first.list.received], [['fake-f1'], 1, [{ id: 'fake-f1', at: now.toISOString() }]]],
  ['update by id: fields replaced, stays done', [updated.updated, updated.added, updated.list.items.length, updated.list.items[0].person, updated.list.items[0].title, updated.list.items[0].done_at, updated.list.items[0].created_at], [['fake-f1'], [], 1, 'Blake Sample', 'Fake f1, reworded', at(30), at(5)]],
  ['update by id: dropped fields go away', 'why' in updated.list.items[0] || 'description' in updated.list.items[0], false],
  ['update by id: sent once to the renderer', updated.changed.map((x) => x.title), ['Fake f1, reworded']],
  ['deleted locally: a resend stays deleted', [deleted.duplicates, deleted.list.items.length, deleted.changed.length], [['fake-f1'], 0, 0]],
  ['same id twice in one batch: added once, last wins', [batch.added, batch.updated, batch.list.items.map((x) => x.title), batch.changed.length], [['fake-f2'], [], ['Fake f2 v2'], 1]],
  ['received ids older than 30 days are forgotten', old.list.received.map((r) => r.id), ['fake-f3']],
  ['group: people by newest open item, hidden when none open', groups.people.map((p) => p.person), ['Blake Sample', 'Alex Example', 'Casey Placeholder']],
  ['group: newest first within a person', groups.people.map((p) => p.items.map((x) => x.id)), [['b1'], ['a2', 'a1', 'a0'], ['c1', 'c0']]],
  ['group: same name ignoring case/spacing, newest spelling shown', groups.people[1].person, 'Alex Example'],
  ['group: done, most recently done first', groups.done.map((x) => x.id), ['b0', 'd1']],
  ['group: missing person', groupFollowups([f('n1', undefined, 1)]).people.map((p) => p.person), ['No person']],
  ['add by hand: person and title trimmed', (({ person, title, priority, source, done_at }) => ({ person, title, priority, source, done_at }))(newFollowup('  Alex   Example ', ' Fake  ask ', now)), { person: 'Alex Example', title: 'Fake ask', priority: 'unsorted', source: 'noah', done_at: null }],
  ['add by hand: needs both', [newFollowup('', 'x', now), newFollowup('Alex', ' ', now)], [null, null]],
  ['load: person kept', parseTodos([f('a1', 'Alex Example', 1)])[0].person, 'Alex Example'],
  ['backup: followups go along', backupPayload({ items: [] }, now.getTime(), { items: [item] }), { type: 'todo-backup', created_at: now.toISOString(), todos: { items: [] }, followups: { items: [item] } }],
  ['sync: knownFollowupIds from the last 14 days', syncPayload([], 'timer', now.getTime(), [], [{ id: 'fake-f1', at: at(0) }, { id: 'fake-old', at: '2026-11-01T00:00:00.000Z' }]).knownFollowupIds, ['fake-f1']],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(60)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
