// Run: node scripts/check-shared-todos.mjs
import { createRequire } from 'node:module';
import { followupAttentionCount, followupBoard, followupPeople, groupFollowups, sharedTodos } from '../renderer/src/data/followups.ts';
import { groupTodos, updateTodo } from '../renderer/src/data/todos.ts';

const require = createRequire(import.meta.url);
const { applyTodoUpdates, mergeInboxTodos, validateReply } = require('../electron/inbox.js');

const now = new Date('2026-12-25T03:00:00.000Z');
const todo = (id, extra = {}) => ({
  id,
  title: `Fake ${id}`,
  priority: 'medium',
  created_at: '2026-12-20T00:00:00.000Z',
  updated_at: '2026-12-20T00:00:00.000Z',
  done_at: null,
  ...extra,
});
const shared = todo('todo-alex', { title: 'Connect with Alex on timecard approval', person: 'Alex Example' });
const plain = todo('todo-plain', { title: 'Fake plain to-do' });
const followup = todo('followup-alex', { title: 'Fake follow-up', person: 'Alex Example' });
const other = todo('followup-sam', { title: 'Fake other', person: 'Sam Sample', needs_attention: true });
const mentionedShared = { ...shared, id: 'todo-mentioned', needs_attention: true };

const board = followupBoard([followup, other], [plain, shared]);
const grouped = groupFollowups(board);
const todosOnly = groupTodos([plain, shared]);

const added = mergeInboxTodos({ items: [], received: [] }, [{
  kind: 'todo',
  id: 'fake-todo-person',
  title: 'Connect with Alex on timecard approval',
  person: '  Alex Example  ',
  created_at: '2026-12-25T02:00:00Z',
}], now);
const cleared = applyTodoUpdates({ items: [added.added[0]], received: [] }, [{ kind: 'todo_update', id: 'fake-todo-person', person: null }], now);
const renamed = applyTodoUpdates({ items: [added.added[0]], received: [] }, [{ kind: 'todo_update', id: 'fake-todo-person', person: 'Sam Sample' }], now);
const uiCleared = updateTodo([shared], shared.id, { person: null }, now)[0];

const cases = [
  ['shared to-dos are the ones with a person', sharedTodos([plain, shared]).map((t) => t.id), ['todo-alex']],
  ['Follow-ups board is follow-ups plus shared to-dos, not plain to-dos', board.map((t) => t.id), ['followup-alex', 'followup-sam', 'todo-alex']],
  ['a shared to-do groups under its person with the follow-up', grouped.people.find((p) => p.person === 'Alex Example')?.items.map((t) => t.id).sort(), ['followup-alex', 'todo-alex']],
  ['To-dos board still lists the shared to-do and not the follow-up', [...todosOnly.medium].map((t) => t.id).sort(), ['todo-alex', 'todo-plain']],
  ['people list includes follow-up people and shared to-do people once', followupPeople([followup, other], [shared]).sort(), ['Alex Example', 'Sam Sample']],
  ['attention counts a shared to-do once, and a follow-up once', followupAttentionCount([other], [mentionedShared, other]), 2],
  ['clearing person on the to-do record drops the key', ['person' in uiCleared, uiCleared.title], [false, shared.title]],
  ['inbox add accepts person', [validateReply({ kind: 'todo', id: 'x', title: 'T', created_at: '2026-12-25T02:00:00Z', person: 'Alex Example' }), added.added[0].person], [null, 'Alex Example']],
  ['inbox add rejects an empty person', validateReply({ kind: 'todo', id: 'x', title: 'T', created_at: '2026-12-25T02:00:00Z', person: '  ' }), 'person must be a non-empty string'],
  ['inbox update can set person', [validateReply({ kind: 'todo_update', id: 'fake-todo-person', person: 'Sam Sample' }), renamed.list.items[0].person], [null, 'Sam Sample']],
  ['inbox update person null clears it', ['person' in cleared.list.items[0], cleared.changed.map((t) => t.id)], [false, ['fake-todo-person']]],
  ['inbox update rejects a blank person', validateReply({ kind: 'todo_update', id: 'x', person: '' }), 'person must be a non-empty string or null'],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
