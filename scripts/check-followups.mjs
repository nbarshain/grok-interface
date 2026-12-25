// Run: node scripts/check-followups.mjs
import { createRequire } from 'node:module';
import { groupFollowups, newFollowup, proposedDate, scheduleMessage } from '../renderer/src/data/followups.ts';
import { batchPayload } from '../renderer/src/data/sendHold.ts';
import { chatItems, newChatDraft } from '../renderer/src/data/todoPane.ts';
import { dropTodo, parseTodos, reorder } from '../renderer/src/data/todos.ts';

const require = createRequire(import.meta.url);
const { applyDoneUpdates, DROPPED_KEEP_MS, mergeInboxFollowups, mergeInboxTodos, purgeDropped, validateReply } = require('../electron/inbox.js');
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

const ordered = { ...first.list, items: [{ ...item, order: 123 }] };
const resent = mergeInboxFollowups(ordered, [file('fake-f1', { title: 'Fake f1, resent' })], later).list.items[0];
const alex = [f('n3', 'Alex Example', 30), f('n2', 'Alex Example', 20), f('n1', 'Alex Example', 10)];
const alexMove = reorder(alex, 'n1', 0, true);
const alexAfter = groupFollowups(alex.map((t) => ({ ...t, ...alexMove.find((c) => c.id === t.id) }))).people[0].items.map((t) => t.id);
const alexNew = groupFollowups([...alex.map((t) => ({ ...t, ...alexMove.find((c) => c.id === t.id) })), f('n4', 'Alex Example', 40)]).people[0].items.map((t) => t.id);

// Done-state updates (todo_update / followup_update).
const handAdded = { id: 'todo-1797000000000', title: 'Fake hand-added', priority: 'medium', created_at: at(1), updated_at: at(1), done_at: null, source: 'noah' };
const botTodo = { id: 'fake-bot-todo', title: 'Fake from CoS', priority: 'urgent', created_at: at(2), updated_at: at(2), done_at: null, source: 'Chief of Staff', quick: true };
const doneTodo = { id: 'fake-done', title: 'Fake done one', priority: 'later', created_at: at(3), updated_at: at(3), done_at: at(9) };
const tlist = { items: [handAdded, botTodo, doneTodo], received: [{ id: 'fake-deleted', at: at(0) }] };
const upd = (id, done, extra = {}) => ({ kind: 'todo_update', id, done, ...extra });
const applied = applyDoneUpdates(tlist, [upd(handAdded.id, true), upd(botTodo.id, true), upd(doneTodo.id, false)], later);
const twice = applyDoneUpdates(applied.list, [upd(handAdded.id, true), upd(doneTodo.id, false)], new Date('2026-12-14T22:00:00.000Z'));
const missing = applyDoneUpdates(tlist, [upd('fake-deleted', true), upd('fake-never', false)], later);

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
  ['same fields as the to-do built from the same file', (() => { const t = mergeInboxTodos(empty, [{ ...full, kind: 'todo', due: '2026-12-20', priority: 'medium' }], now).todos.items[0]; const fo = mergeInboxFollowups(empty, [{ ...full, due: '2026-12-20', priority: 'medium' }], now).list.items[0]; const { person: todoPerson, ...todoRest } = t; const { person, ...rest } = fo; return [JSON.stringify(rest) === JSON.stringify(todoRest), person, todoPerson]; })(), [true, 'Alex Example', 'Alex Example']],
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
  ['inbox resend replaces the fields but keeps the manual order', [resent.title, resent.order], ['Fake f1, resent', 123]],
  ['reorder a person (newest first): dragging the oldest to the top', [alexMove.length, alexAfter], [1, ['n1', 'n3', 'n2']]],
  ['reorder a person: a newer follow-up still goes on top', alexNew, ['n4', 'n1', 'n3', 'n2']],
  ['update: valid todo_update / followup_update', [validateReply(upd('x', true)), validateReply({ kind: 'followup_update', id: 'x', done: false, thread_id: 'followup-chat' }), validateReply({ kind: 'followup_update', id: 'x', needs_attention: false })], [null, null, null]],
  ['mention: origin, needs_attention and mentioned_at are kept; omitted mentioned_at falls back to created_at', (() => { const m = mergeInboxFollowups(empty, [file('fake-m1', { origin: 'Linear', needs_attention: true, mentioned_at: '2026-12-21T19:01:00.000Z', from: 'Chief of Staff' }), file('fake-m2', { origin: 'Slack', needs_attention: true })], now).list.items; return m.map((x) => [x.origin, x.needs_attention, x.mentioned_at, x.source]); })(), [['Linear', true, '2026-12-21T19:01:00.000Z', 'Chief of Staff'], ['Slack', true, at(0), 'Bot']]],
  ['mention: rejects a bad origin, needs_attention or mentioned_at', [validateReply(file('x', { origin: 1 })), validateReply(file('x', { needs_attention: 'yes' })), validateReply(file('x', { mentioned_at: 'soon' }))], ['origin must be a string', 'needs_attention must be true or false', 'invalid mentioned_at']],
  ['mention: needs_attention false clears it; done true also clears it', (() => { const list = mergeInboxFollowups(empty, [file('fake-m3', { origin: 'GitHub', needs_attention: true })], now).list; const cleared = applyDoneUpdates(list, [{ kind: 'followup_update', id: 'fake-m3', needs_attention: false }], later).list.items[0]; const checked = applyDoneUpdates(list, [{ kind: 'followup_update', id: 'fake-m3', done: true }], later).list.items[0]; return [cleared.needs_attention, cleared.done_at, checked.needs_attention, checked.done_at]; })(), [false, null, false, later.toISOString()]],
  ['mention: dropping clears needs_attention', dropTodo([f('fake-m4', 'Alex Example', 1, { needs_attention: true })], 'fake-m4', later)[0].needs_attention, false],
  ['update: rejects a missing id or a non-boolean done', [validateReply(upd(' ', true)), validateReply(upd('x', 'yes')), validateReply({ kind: 'followup_update', id: 'x' })], ['missing id', 'done must be true or false', 'done or needs_attention is required']],
  ['update: done checks off a hand-added and a bot to-do like the checkbox (done_at and updated_at now)', [applied.changed.map((t) => t.id), applied.list.items[0].done_at, applied.list.items[0].updated_at, applied.list.items[1].done_at, applied.list.items[1].quick], [[handAdded.id, botTodo.id, doneTodo.id], later.toISOString(), later.toISOString(), later.toISOString(), true]],
  ['update: done false reopens', [applied.list.items[2].done_at, applied.list.items[2].updated_at], [null, later.toISOString()]],
  ['update: applying it again changes nothing (keeps the first done_at)', [twice.changed, twice.unchanged, twice.list.items[0].done_at, twice.list.items[0].updated_at], [[], [handAdded.id, doneTodo.id], later.toISOString(), later.toISOString()]],
  ['update: unknown or deleted ids are unknown and create nothing', [missing.unknown, missing.changed, missing.list.items.length], [['fake-deleted', 'fake-never'], [], 3]],
  ['update: other fields and the list\'s received are untouched', [applied.list.items[1].title, applied.list.items[1].priority, applied.list.received], ['Fake from CoS', 'urgent', tlist.received]],
  ['chat context: to-do ids, titles, priority and quick for open ones; recently done newest first', chatItems(applied.list.items.concat([{ ...doneTodo, id: 'fake-older', done_at: at(4) }]), false), { open: [{ id: doneTodo.id, title: 'Fake done one', priority: 'later' }], recently_done: [{ id: handAdded.id, title: 'Fake hand-added', done_at: later.toISOString() }, { id: botTodo.id, title: 'Fake from CoS', done_at: later.toISOString() }, { id: 'fake-older', title: 'Fake done one', done_at: at(4) }] }],
  ['chat context: follow-ups carry the person instead of priority; at most 10 recently done', [chatItems([f('o1', 'Alex Example', 1)], true).open, chatItems(Array.from({ length: 12 }, (_, i) => f(`d${i}`, 'Alex Example', i, { done_at: at(20 + i) })), true).recently_done.length], [[{ id: 'o1', title: 'Fake o1', person: 'Alex Example' }], 10]],
  ['new chat draft: the to-do quoted with its description, then a blank line', newChatDraft({ title: 'Fake: renew the demo domain', description: 'Fake: registrar is Example Inc\n\nFake: expires Friday' }), '> To-do: Fake: renew the demo domain\n> Fake: registrar is Example Inc\n>\n> Fake: expires Friday\n\n'],
  ['new chat draft: a follow-up names the person; no description, just the title', newChatDraft(f('n1', 'Alex Example', 1)), '> Follow-up with Alex Example: Fake n1\n\n'],
  ...(() => {
    const ids = (xs) => xs.map((t) => t.id);
    const ago = (ms) => new Date(now.getTime() - ms).toISOString();
    const list = { updated_at: at(0), items: [f('keep', 'Alex Example', 1), f('edge', 'Alex Example', 2, { dropped_at: ago(DROPPED_KEEP_MS) }), f('old', 'Alex Example', 3, { dropped_at: ago(DROPPED_KEEP_MS + 1) })], received: [{ id: 'old', at: at(3) }] };
    const purged = purgeDropped(list, now);
    const resent = mergeInboxFollowups({ items: [f('fake-f9', 'Alex Example', 1, { dropped_at: at(9) })], received: [] }, [file('fake-f9', { title: 'Fake f9, reworded' })], later).list.items[0];
    const backup = backupPayload({ items: list.items }, now.getTime(), { items: list.items, received: [] });
    return [
      ['purge: dropped exactly 30 days ago stays, a millisecond more goes; received untouched', [ids(purged.list.items), purged.purged, purged.list.received], [['keep', 'edge'], ['old'], list.received]],
      ['purge: nothing old enough leaves the list as it was', purgeDropped({ items: [f('a', 'Alex Example', 1)], received: [] }, now).purged, []],
      ['dropped follow-ups: their own list, out of people and done', (({ people, done, dropped }) => [people.map((p) => ids(p.items)), ids(done), ids(dropped)])(groupFollowups([f('o', 'Alex Example', 1), f('x', 'Alex Example', 2, { dropped_at: at(9) }), f('y', 'Blake Sample', 3, { done_at: at(8), dropped_at: at(10) })])), [[['o']], [], ['y', 'x']]],
      ['dropped follow-ups: a resend from Chief of Staff keeps it dropped', [resent.title, resent.dropped_at], ['Fake f9, reworded', at(9)]],
      ['backup and chat context leave dropped items out', [ids(backup.todos.items), ids(backup.followups.items), chatItems(list.items, true).open.map((t) => t.id), chatItems([f('d', 'Alex Example', 1, { done_at: at(5), dropped_at: at(6) })], true).recently_done], [['keep'], ['keep'], ['keep'], []]],
      ...(() => {
        const comments = [{ id: 'fake-c1', text: 'Fake: asked in standup', created_at: at(7) }];
        const resent = mergeInboxFollowups({ items: [f('fake-f8', 'Alex Example', 1, { comments })], received: [] }, [file('fake-f8', { title: 'Fake f8, reworded' })], later).list.items[0];
        const updatedTodo = applyDoneUpdates({ items: [{ ...handAdded, comments }], received: [] }, [upd(handAdded.id, true)], later).list.items[0];
        return [
          ['comments: a resend from Chief of Staff keeps them', [resent.title, resent.comments], ['Fake f8, reworded', comments]],
          ['comments: a todo_update checks it off and keeps them', [updatedTodo.done_at, updatedTodo.comments], [later.toISOString(), comments]],
          ['comments: in the daily backup', backupPayload({ items: [{ ...handAdded, comments }] }, now.getTime()).todos.items[0].comments, comments],
        ];
      })(),
      ['sync carries received ids only, no open-item lists', Object.keys(syncPayload([], 'launch', now.getTime(), list.received)), ['type', 'reason', 'since', 'knownReplyIds', 'knownTodoIds', 'knownFollowupIds']],
    ];
  })(),
];

const fa = f('s1', 'Alex Example', 1, { why: 'Fake why', description: 'Ask:\nFake ask', source: 'Chief of Staff', links: [{ label: 'Fake doc', url: 'https://example.com/doc' }, { threadId: 'fake-t', messageId: 'fake-m' }] });
const fb = f('s2', 'Alex Example', 2, { source: 'noah' });
const one = scheduleMessage('item', 'Alex Example', [fa]);
const person = scheduleMessage('person', 'Alex Example', [fb, fa]);
const msg = (id, extra = {}) => ({ id, threadId: 'followup-chat', author: 'me', kind: 'chat', text: `Fake ${id}`, createdAt: Number(id.slice(1)), status: { type: 'chat' }, delivery: 'held', ...extra });
const thread = { id: 'followup-chat', title: 'Follow-up chat', createdAt: 0 };
const withSchedule = batchPayload(thread, [msg('m1'), msg('m2', { schedule: one.schedule })], [msg('m2', { schedule: one.schedule })]);
const plain = batchPayload(thread, [msg('m1')], [msg('m1')]);
const dec = new Date(2026, 11, 14, 12);
cases.push(
  ['schedule item: asks for times 9:30-6 ET, 15/30/45/60 min, invite only after OK', [/9:30 AM and 6 PM ET/.test(one.text), /15, 30, 45 or 60 minutes/.test(one.text), /only after I OK a slot/.test(one.text)], [true, true, true]],
  ['schedule item: subject is the title', one.text.includes('Subject: Fake s1\n'), true],
  ['schedule item: description has why, description, links, source', ['Why: Fake why', 'Ask:\nFake ask', '- Fake doc: https://example.com/doc', '- Chat message: grok://thread/fake-t/fake-m', 'Source: Chief of Staff'].map((x) => one.text.includes(x)), [true, true, true, true, true]],
  ['schedule item: structured request', (({ followups, ...rest }) => [rest, followups.map((x) => x.id)])(one.schedule), [{ person: 'Alex Example', followup_ids: ['s1'], scope: 'item' }, ['s1']]],
  ['schedule person: subject covers all, each block, Noah as source', [person.text.includes('Subject: Alex Example: Fake s2; Fake s1'), person.text.split('\n\n---\n\n').length, person.text.includes('Source: Noah'), person.schedule.scope, person.schedule.followup_ids], [true, 2, true, 'person', ['s2', 's1']]],
  ['POST: schedule field and full follow-ups in context', [withSchedule.schedule, withSchedule.context.followups.map((x) => x.id), withSchedule.context.followups[0].description], [{ person: 'Alex Example', followup_ids: ['s1'], scope: 'item' }, ['s1'], 'Ask:\nFake ask']],
  ['POST: plain chat has neither', ['schedule' in plain, 'followups' in plain.context], [false, false]],
  ['calendar date: ISO', proposedDate('How about 2026-12-16 at 10:00 ET?', dec), '2026-12-16'],
  ['calendar date: "Tue, Dec 16 at 2:30 PM"', proposedDate('Options: Tue, Dec 16 at 2:30 PM or Wed Dec 17', dec), '2026-12-16'],
  ['calendar date: "January 5th" in December is next year', proposedDate('Earliest is January 5th, 30 min', dec), '2027-01-05'],
  ['calendar date: explicit year, first mention wins', proposedDate('Either March 3, 2027 or 2027-03-10', dec), '2027-03-03'],
  ['calendar date: none or impossible', [proposedDate('Any time works, 30 minutes', dec), proposedDate('Feb 30', dec), proposedDate('may I suggest 3pm?', dec)], [null, null, null]],
);

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(60)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
