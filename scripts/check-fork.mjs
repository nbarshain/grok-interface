// Run: node scripts/check-fork.mjs
import { FORK_CONTEXT_MAX, forkThread, needsForkContext, withForkContext } from '../renderer/src/data/fork.ts';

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
const long = withForkContext('New', { threadId: 'ta', title: 'Long', messages: Array.from({ length: 30 }, (_, i) => ({ id: `l${i}`, author: 'bot', text: 'w'.repeat(1000), createdAt: i })) });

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
  ['outbound: labeled turns, then the new message', out, [
    'Context: forked from the thread "Widget launch"; prior conversation:',
    'Noah: When do widgets ship?',
    'Chief of Staff: Checking.',
    'Chief of Staff: Widgets ship Friday.',
    "Noah's new message:\nCan we move it to Monday?\nAnd tell the team.",
  ].join('\n\n')],
  ['outbound: a long history drops the oldest turns', [long.length < FORK_CONTEXT_MAX + 200, long.includes('(11 earlier messages left out)'), long.endsWith("Noah's new message:\nNew")], [true, true, true]],
];

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = same(actual, expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(58)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
