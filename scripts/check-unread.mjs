// Run: node scripts/check-unread.mjs
import { isThreadUnread, keepLocalUnread, setThreadUnread } from '../renderer/src/data/unread.ts';

const fyi = (id, threadId, read) => ({ id, threadId, author: 'bot', kind: 'fyi', text: 'x', createdAt: 1, status: { type: 'fyi', read } });
const chat = (id, threadId) => ({ id, threadId, author: 'bot', kind: 'chat', text: 'x', createdAt: 2, status: { type: 'chat' } });
const decision = (id, threadId) => ({ id, threadId, author: 'bot', kind: 'decision', text: 'x?', createdAt: 3, status: { type: 'decision', answered: false }, options: ['A'] });

const data = {
  threads: [{ id: 'a', title: 'A', createdAt: 1 }, { id: 'b', title: 'B', createdAt: 1 }, { id: 'c', title: 'C', createdAt: 1 }],
  messages: [chat('m1', 'a'), decision('m2', 'a'), fyi('m3', 'b', false), fyi('m4', 'c', true)],
  selectedThreadId: 'a',
};
const marked = setThreadUnread(data, 'a', true);
const cleared = setThreadUnread(marked, 'a', false);
const bRead = setThreadUnread(data, 'b', false);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const cases = [
  ['read chat thread is read', isThreadUnread(data, 'a'), false],
  ['thread with an unread FYI is unread', isThreadUnread(data, 'b'), true],
  ['thread with only read FYIs is read', isThreadUnread(data, 'c'), false],
  ['mark unread sets the flag', marked.threads[0].markedUnread, true],
  ['mark unread makes it unread', isThreadUnread(marked, 'a'), true],
  ['mark unread leaves messages untouched', marked.messages === data.messages, true],
  ['mark unread keeps other state (selection)', marked.selectedThreadId, 'a'],
  ['mark unread leaves the open decision open', marked.messages[1].status.answered, false],
  ['mark read removes the flag entirely', 'markedUnread' in cleared.threads[0], false],
  ['mark read makes it read', isThreadUnread(cleared, 'a'), false],
  ['mark read reads its FYIs', bRead.messages[2].status.read, true],
  ['mark read leaves other threads alone', same(bRead.threads, data.threads) && bRead.messages[3] === data.messages[3], true],
  ['inbox copy keeps local flag', keepLocalUnread({ id: 'a', title: 'A', createdAt: 1, markedUnread: true }, { id: 'a', title: 'Renamed', createdAt: 1 }).markedUnread, true],
  ['inbox copy takes new title', keepLocalUnread({ id: 'a', title: 'A', createdAt: 1, markedUnread: true }, { id: 'a', title: 'Renamed', createdAt: 1 }).title, 'Renamed'],
  ['inbox copy cannot resurrect a cleared flag', 'markedUnread' in keepLocalUnread({ id: 'a', title: 'A', createdAt: 1 }, { id: 'a', title: 'A', createdAt: 1, markedUnread: true }), false],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = same(actual, expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(46)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
