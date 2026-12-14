// Run: node scripts/check-send-target.mjs
// The vanish bug: right after launch no thread is open, yet Chats shows a focused composer; Enter cleared it and the
// send went nowhere. Every composer send must land in a thread.
import { retryDelayMs, sendTarget } from '../renderer/src/data/sendHold.ts';

const threads = [{ id: 't1', title: 'Fake thread', createdAt: 0 }];

const cases = [
  ['no thread open (just launched): a new thread takes the send', sendTarget(threads, null, 1000), { threadId: 't1000', newThread: { id: 't1000', title: 'New discussion', createdAt: 1000 } }],
  ['open thread gone (deleted, renamed away): a new thread takes it', sendTarget(threads, 't9', 2000).threadId, 't2000'],
  ['an open thread: the send goes there', sendTarget(threads, 't1', 3000), { threadId: 't1' }],
  ['auto-retry backoff: 5 s doubling', [0, 1, 2, 3].map(retryDelayMs), [5000, 10000, 20000, 40000]],
  ['auto-retry backoff caps at 5 min', retryDelayMs(20), 300000],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(62)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
