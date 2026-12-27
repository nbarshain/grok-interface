// Run: node scripts/check-retitle.mjs
import { createRequire } from 'node:module';

const { createRetitleGuard, requestRetitle, retitlePayload } = createRequire(import.meta.url)('../electron/retitle.js');

const long = `Fake body ${'x'.repeat(500)}`;
const payload = retitlePayload('t-fake', "Brachie's Slack thread question", long);

const sent = [];
const logs = [];
const guard = createRetitleGuard(2);
const send = async (p) => (sent.push(p), { ok: true });
const base = { threadId: 't-fake', title: 'Slack thread', text: 'Fake: punch approval is stuck.', configured: true, guard, send, log: (line) => logs.push(line) };

const first = await requestRetitle(base);
const second = await requestRetitle(base);
const third = await requestRetitle(base);
const other = await requestRetitle({ ...base, threadId: 't-other' });

const skipped = [];
const noKey = await requestRetitle({
  ...base,
  threadId: 't-nokey',
  configured: false,
  send: async (p) => (skipped.push(p), { ok: true }),
});

const threw = await requestRetitle({
  ...base,
  threadId: 't-throw',
  guard: createRetitleGuard(2),
  send: async () => {
    throw new Error('offline');
  },
});

const cases = [
  ['payload names the thread, rejected title, and a 400-char snippet', [payload.type, payload.thread_id, payload.title, payload.text.length, payload.text.startsWith('Fake body'), payload.message.includes('rename')], ['retitle', 't-fake', "Brachie's Slack thread question", 400, true, true]],
  ['first two rejections for a thread send the ping', [first.sent, second.sent, sent.length >= 2, sent[0].thread_id, sent[0].title, sent[0].text], [true, true, true, 't-fake', 'Slack thread', 'Fake: punch approval is stuck.']],
  ['a third rejection for the same thread is capped', [third.sent, third.reason, sent.filter((p) => p.thread_id === 't-fake').length], [false, 'limit', 2]],
  ['another thread still gets its own pings', [other.sent, sent.some((p) => p.thread_id === 't-other')], [true, true]],
  ['no webhook key skips the send', [noKey.sent, noKey.reason, skipped.length], [false, 'no webhook', 0]],
  ['a thrown send is logged and does not throw', [threw.sent, threw.reason], [false, 'send failed']],
  ['a successful ping logs the requested line', logs.some((l) => l === '[inbox] requested new title from bot for t-fake (rejected: "Slack thread")'), true],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
