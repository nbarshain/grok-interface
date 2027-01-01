// Run: node scripts/check-unread.mjs
import { isThreadUnread, keepLocalUnread, readReplies, setThreadUnread } from '../renderer/src/data/unread.ts';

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
const reply = (id, threadId) => ({ ...chat(id, threadId), unread: true });
const withReplies = { ...data, messages: [...data.messages, reply('r1', 'a'), reply('r2', 'c')], threads: [...data.threads.slice(0, 2), { ...data.threads[2], markedUnread: true }] };
const opened = setThreadUnread(withReplies, 'a', false);
const seenInPlace = readReplies(withReplies, 'c');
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
  ['old messages without the flag stay read (first run)', isThreadUnread(data, 'a'), false],
  ['a new bot reply makes the thread unread', isThreadUnread(withReplies, 'a'), true],
  ['opening the thread clears the reply flag', ['unread' in opened.messages[4], isThreadUnread(opened, 'a')], [false, false]],
  ['opening one thread leaves other replies unread', opened.messages[5].unread, true],
  ['seen in place clears only that thread\'s replies', ['unread' in seenInPlace.messages[5], seenInPlace.messages[4].unread], [false, true]],
  ['seen in place keeps a manual mark and FYIs', [seenInPlace.threads[2].markedUnread, seenInPlace.messages[2].status.read], [true, false]],
  ['nothing to clear returns the same object', readReplies(data, 'a') === data, true],
  ['opening a read thread returns the same object', setThreadUnread(data, 'a', false) === data, true],
  ['opening an unread thread keeps untouched arrays', [bRead.threads === data.threads, bRead.messages === data.messages], [true, false]],
  ['clearing only the flag keeps the messages array', cleared.messages === marked.messages, true],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = same(actual, expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(46)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
