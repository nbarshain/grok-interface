// Run: node scripts/check-fork.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FORK_INLINE_MAX, forkFileNote, forkThread, needsForkContext, startThreadFromMessage, withForkContext } from '../renderer/src/data/fork.ts';

const { writeForkContext } = createRequire(import.meta.url)('../electron/forkContext.js');

const msg = (id, threadId, author, text, createdAt, extra = {}) => ({
  id, threadId, author, kind: 'chat', text, createdAt, status: { type: 'chat' }, ...(author === 'bot' ? { from: 'Chief of Staff' } : {}), ...extra,
});
const state = {
  threads: [{ id: 'ta', title: 'Widget launch', createdAt: 1 }, { id: 'tb', title: 'Other', createdAt: 1 }],
  messages: [
    msg('m3', 'ta', 'bot', 'Widgets ship Friday.', 30),
    msg('m1', 'ta', 'me', 'When do widgets ship?', 10),
    msg('m2', 'ta', 'bot', 'Checking.', 20, { notAddressed: true, delivery: undefined }),
    msg('m4', 'ta', 'me', 'Thanks', 40),
    msg('x1', 'tb', 'me', 'Unrelated', 15),
  ],
};
const before = JSON.stringify(state);
const fork = forkThread(state, 'm3', 1000);
const ids = (f) => f.forkedFrom.messages.map((m) => m.id);

const withFork = { threads: [...state.threads, fork], messages: [...state.messages, msg('f1', fork.id, 'me', 'Fork follow-up', 1100, { delivery: 'sent' })] };
const forkOfFork = forkThread(withFork, 'f1', 2000);

const mine = (id, delivery) => msg(id, fork.id, 'me', 'x', 1200, { delivery });
const out = withForkContext('Can we move it to Monday?\nAnd tell the team.', fork.forkedFrom);
const huge = 'H'.repeat(FORK_INLINE_MAX + 50);
const longOrigin = { threadId: 'ta', title: 'Long', messages: [{ id: 'big', author: 'bot', from: 'Chief of Staff', text: huge, createdAt: 1 }] };
const long = withForkContext('Can we ship the fake change?', longOrigin);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fork-check-'));
const saved = writeForkContext(dir, 't1000', long.markdown);
const savedText = saved.path ? fs.readFileSync(saved.path, 'utf8') : '';
const badId = writeForkContext(dir, '../escape', 'nope');
const badBody = writeForkContext(dir, 't1000', '');

const cases = [
  ['fork: history up to and including the message, in order', ids(fork), ['m1', 'm2', 'm3']],
  ['fork: new thread named after the original', [fork.id, fork.title, fork.forkedFrom.threadId, fork.forkedFrom.title], ['t1000', 'Widget launch (fork)', 'ta', 'Widget launch']],
  ['fork: copies only text and who said it', fork.forkedFrom.messages[1], { id: 'm2', author: 'bot', from: 'Chief of Staff', text: 'Checking.', createdAt: 20 }],
  ['fork: the original is untouched', JSON.stringify(state) === before, true],
  ['fork of a fork keeps the copied history', [ids(forkOfFork), forkOfFork.forkedFrom.title], [['m1', 'm2', 'm3', 'f1'], 'Widget launch (fork)']],
  ['fork: unknown message makes nothing', forkThread(state, 'nope', 1), null],
  ['context: first send in a fork', needsForkContext(fork, [mine('s1', 'sending')], 's1'), true],
  ['context: not once a send is sending or sent', [needsForkContext(fork, [mine('s1', 'sent'), mine('s2')], 's2'), needsForkContext(fork, [mine('s1', 'sending'), mine('s2')], 's2')], [false, false]],
  ['context: after a failed first send, the next one carries it', needsForkContext(fork, [mine('s1', 'failed'), mine('s2')], 's2'), true],
  ['context: retrying the failed first send carries it', needsForkContext(fork, [mine('s1', 'failed')], 's1'), true],
  ['context: never for a normal thread', needsForkContext(state.threads[0], state.messages, 'm4'), false],
  ['context: sends in other threads don\'t count', needsForkContext(fork, [msg('o', 'ta', 'me', 'x', 1, { delivery: 'sent' })], 's1'), true],
  ['outbound: Noah\'s message first, then the full short history', out.message, [
    'Can we move it to Monday?\nAnd tell the team.\n',
    '---',
    'Context: forked from the thread "Widget launch"; prior conversation:',
    '',
    'Noah: When do widgets ship?',
    '',
    'Chief of Staff: Checking.',
    '',
    'Chief of Staff: Widgets ship Friday.',
  ].join('\n')],
  ['outbound: short fork names the source thread and inlines nothing to a file', [out.forked_from, out.markdown], [{ thread_id: 'ta', title: 'Widget launch' }, undefined]],
  ['outbound: one huge copied message stays out of the webhook body', [long.message, long.message.includes(huge), long.markdown?.includes(huge), long.markdown?.includes('…') || long.markdown?.includes('left out')], ['Can we ship the fake change?', false, true, false]],
  ['outbound: long fork still names the source thread', long.forked_from, { thread_id: 'ta', title: 'Long' }],
  ['file: written inside the attachments folder, untruncated', [saved.path, path.dirname(saved.path ?? ''), savedText.includes(huge), savedText.startsWith('# Forked from "Long"')], [path.join(dir, 'fork-t1000.md'), dir, true, true]],
  ['file: a thread id that could leave the folder is refused', badId, { error: 'invalid thread id' }],
  ['file: empty markdown is refused', badBody, { error: 'empty fork context' }],
  ['note: points at the saved file', forkFileNote('Long', '/tmp/fake/attachments/fork-t1000.md'), '[Context: forked from "Long"; full prior conversation saved to /tmp/fake/attachments/fork-t1000.md]'],
];

const todoChat = {
  threads: [],
  messages: [
    msg('tc1', 'todo-chat', 'bot', 'Fake: earlier to-do note.', 10),
    msg('tc2', 'todo-chat', 'me', 'Fake: please add a sample task.', 20),
    msg('tc3', 'todo-chat', 'bot', 'Fake: added the sample task.', 30),
  ],
};
const todoBefore = JSON.stringify(todoChat);
const started = startThreadFromMessage(todoChat, 'tc2', 3000, { threadId: 'todo-chat', title: 'To-do chat' });
cases.push(
  ['start a new chat: copies only the right-clicked To-do chat message', started?.forkedFrom.messages.map((m) => m.id), ['tc2']],
  ['start a new chat: title from the message, origin is To-do chat', [started?.title, started?.forkedFrom.threadId, started?.forkedFrom.title], ['Fake: please add a sample task.', 'todo-chat', 'To-do chat']],
  ['start a new chat: todo-chat messages stay put', JSON.stringify(todoChat) === todoBefore, true],
  ['start a new chat: a message from another thread makes nothing', startThreadFromMessage(todoChat, 'tc2', 1, { threadId: 'followup-chat', title: 'Follow-up chat' }), null],
  ['start a new chat: first send carries only that one copied message', withForkContext('What is the status?', started.forkedFrom).message.includes('Fake: please add a sample task.') && !withForkContext('What is the status?', started.forkedFrom).message.includes('Fake: earlier to-do note.'), true],
);

const followupChat = {
  threads: [],
  messages: [
    msg('fc1', 'followup-chat', 'bot', 'Fake: earlier follow-up note.', 10),
    msg('fc2', 'followup-chat', 'bot', 'Fake: ask Alex about the sample retro.', 20),
  ],
};
const followupStarted = startThreadFromMessage(followupChat, 'fc2', 4000, { threadId: 'followup-chat', title: 'Follow-up chat' });
cases.push(
  ['start a new chat: copies only the right-clicked Follow-up chat message', followupStarted?.forkedFrom.messages.map((m) => m.id), ['fc2']],
  ['start a new chat: origin is Follow-up chat', [followupStarted?.forkedFrom.threadId, followupStarted?.forkedFrom.title], ['followup-chat', 'Follow-up chat']],
);

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = same(actual, expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(58)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
