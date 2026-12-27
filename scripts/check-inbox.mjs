// Run: node scripts/check-inbox.mjs
import { createRequire } from 'node:module';

const { isSourceTitle, mergeInboxTodos, replyTitle, validateReply } = createRequire(import.meta.url)('../electron/inbox.js');

const reply = (extra = {}) => ({ id: 'fake-r1', thread_id: 't1', kind: 'chat', text: 'Fake text.', created_at: '2026-12-10T04:00:00Z', ...extra });
const custom = { title: 'My custom name', named: true };
const fresh = { title: 'New discussion' };

const todo = (extra = {}) => ({ kind: 'todo', id: 'fake-todo-1', title: 'Fake: renew the demo domain', created_at: '2026-12-10T04:00:00Z', ...extra });
const now = new Date('2026-12-10T12:00:00Z');
const full = todo({ priority: 'urgent', why: 'Fake: expires Friday', description: 'Fake notes', due: '2026-12-12', from: 'Chief of Staff', thread_id: 't1', links: [{ label: 'Fake ticket', url: 'https://example.com/fake-ticket/1' }, { threadId: 't2', messageId: 'm2' }] });
const merged = mergeInboxTodos({ items: [{ id: 'existing' }], received: [{ id: 'deleted-earlier', at: '2026-12-01T00:00:00Z' }, { id: 'ancient', at: '2026-10-01T00:00:00Z' }] }, [full, todo({ id: 'existing' }), todo({ id: 'deleted-earlier' }), todo({ id: 'fake-todo-2' }), todo({ id: 'fake-todo-2', title: 'again' })], now);

const quickBase = { items: [{ id: 'q1', title: 'Fake quick', updated_at: 'old' }, { id: 'q2', title: 'Fake quick 2', quick: true, updated_at: 'old' }], received: [] };
const quickMerged = mergeInboxTodos(quickBase, [{ kind: 'todo', id: 'q1', quick: true }, { kind: 'todo', id: 'q2', quick: true }, { kind: 'todo', id: 'q-unknown', quick: true }, todo({ id: 'fake-quick-new', quick: true })], now);

const cases = [
  ['to-do: quick must be boolean; { kind, id, quick } alone is a valid update', [validateReply(todo({ quick: 'yes' })), validateReply({ kind: 'todo', id: 'q1', quick: false }), validateReply({ kind: 'todo', id: 'q1' })], ['quick must be a boolean', null, 'missing title']],
  ['merge quick: sets it on an existing to-do; same value or unknown id is a duplicate; new quick to-do keeps it', [quickMerged.updated, quickMerged.duplicates, quickMerged.added.map((t) => [t.id, t.quick])], [[{ id: 'q1', title: 'Fake quick', updated_at: now.toISOString(), quick: true }], ['q2', 'q-unknown'], [['fake-quick-new', true]]]],
  ['merge quick: the update is in the saved items', quickMerged.todos.items.map((t) => [t.id, !!t.quick]), [['q1', true], ['q2', true], ['fake-quick-new', true]]],
  ['to-do: minimal valid', validateReply(todo()), null],
  ['to-do: all fields valid', validateReply(full), null],
  ['to-do: no thread_id or text needed', validateReply(todo({ thread_id: undefined, text: undefined })), null],
  ['to-do: bad priority rejected', [validateReply(todo({ priority: 'high' })), validateReply(todo({ priority: 1 }))], ['invalid priority "high"', 'invalid priority 1']],
  ['to-do: bad due rejected', [validateReply(todo({ due: '12/12/2026' })), validateReply(todo({ due: '2026-02-30' })), validateReply(todo({ due: '2026-12-12T10:00' }))], ['invalid due "12/12/2026" (YYYY-MM-DD)', 'invalid due "2026-02-30" (YYYY-MM-DD)', 'invalid due "2026-12-12T10:00" (YYYY-MM-DD)']],
  ['to-do: missing id, title or created_at rejected', [validateReply(todo({ id: '' })), validateReply(todo({ title: '  ' })), validateReply(todo({ created_at: 'soon' }))], ['missing id', 'missing title', 'invalid created_at']],
  ['to-do: bad links rejected', [validateReply(todo({ links: [{ url: 'https://example.com' }] })), validateReply(todo({ links: [{ label: 'x', url: 'javascript:alert(1)' }] })), validateReply(todo({ links: 'x' })), validateReply(todo({ links: [{ messageId: 'm' }] }))].every((r) => r?.startsWith('links must')), true],
  ['to-do: why/from must be strings', [validateReply(todo({ why: 5 })), validateReply(todo({ from: ['x'] }))], ['why must be a string', 'from must be a string']],
  ['merge: new ids added; existing, earlier-received (deleted) and in-batch duplicate ids skipped', [merged.added.map((t) => t.id), merged.duplicates], [['fake-todo-1', 'fake-todo-2'], ['existing', 'deleted-earlier', 'fake-todo-2']]],
  ['merge: from -> source, thread_id -> thread link, fields kept', merged.added[0], { id: 'fake-todo-1', title: 'Fake: renew the demo domain', priority: 'urgent', description: 'Fake notes', due: '2026-12-12', created_at: '2026-12-10T04:00:00.000Z', updated_at: now.toISOString(), done_at: null, source: 'Chief of Staff', why: 'Fake: expires Friday', links: [{ label: 'Fake ticket', url: 'https://example.com/fake-ticket/1' }, { threadId: 't2', messageId: 'm2' }, { threadId: 't1' }] }],
  ['merge: defaults are unsorted and source Bot', (({ priority, source, links }) => [priority, source, links])(merged.added[1]), ['unsorted', 'Bot', undefined]],
  ['merge: received remembers new ids, drops ones past 30 days', merged.todos.received.map((r) => r.id), ['deleted-earlier', 'fake-todo-1', 'fake-todo-2']],
  ['merge: items appended', merged.todos.items.map((t) => t.id), ['existing', 'fake-todo-1', 'fake-todo-2']],
  ['valid reply passes', validateReply(reply()), null],
  ['rename: true / false are valid', [validateReply(reply({ rename: true, title: 'X' })), validateReply(reply({ rename: false }))], [null, null]],
  ['rename must be a boolean', [validateReply(reply({ rename: 'yes' })), validateReply(reply({ rename: 1 }))], ['rename must be a boolean', 'rename must be a boolean']],
  ['title must still be a string', validateReply(reply({ title: 5 })), 'title must be a string'],
  ['no rename: a name Noah set is kept', replyTitle(custom, { title: 'Fake renamed thread' }), null],
  ['no rename: a non-default name is kept even if not named', replyTitle({ title: 'Earlier auto title' }, { title: 'Fake renamed thread' }), null],
  ['no rename: a default name takes the title', [replyTitle(fresh, { title: 'Fake topic' }), replyTitle({ title: 'New thread' }, { title: 'Fake topic' })], ['Fake topic', 'Fake topic']],
  ['rename: false behaves like no rename', replyTitle(custom, { title: 'Fake renamed thread', rename: false }), null],
  ['rename: true replaces a name Noah set', replyTitle(custom, { title: 'Fake renamed thread', rename: true }), 'Fake renamed thread'],
  ['rename: true replaces any name, trimmed', replyTitle({ title: 'Earlier auto title' }, { title: '  Fake renamed thread ', rename: true }), 'Fake renamed thread'],
  ['rename: true without a usable title does nothing', [replyTitle(custom, { rename: true }), replyTitle(custom, { title: '   ', rename: true })], [null, null]],
  ['rename: true to the same name is no change', replyTitle(custom, { title: 'My custom name', rename: true }), null],
  ['source title: flagged', [
    "Brachie's Slack thread question",
    'Carry-over Slack thread',
    'Slack thread about punches',
    'Slack thread',
    'Slack question',
    'Linear ticket',
    'Pasted link',
    'Question',
    "Ari's Slack message",
    'GitHub PR link',
  ].map(isSourceTitle), [true, true, true, true, true, true, true, true, true, true]],
  ['source title: allowed', [
    'Carry-over icon removal and punch clearing',
    'Punch request gaps on timecards',
    'Slack follow-ups routine schedule',
    'Slack draft card colors',
    "Angelo's remote punch acknowledge",
  ].map(isSourceTitle), [false, false, false, false, false]],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(56)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
