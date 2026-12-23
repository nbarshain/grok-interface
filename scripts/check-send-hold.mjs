// Run: node scripts/check-send-hold.mjs
import { batchPayload, SEND_HOLD_MS, unansweredMessages, unsendText } from '../renderer/src/data/sendHold.ts';

const me = (id, text, createdAt, delivery = 'held', extra = {}) => ({ id, threadId: 't1', author: 'me', kind: 'chat', text, createdAt, status: { type: 'chat' }, delivery, ...extra });
const bot = (id, text, createdAt) => ({ id, threadId: 't1', author: 'bot', kind: 'chat', text, createdAt, status: { type: 'chat' } });
const thread = { id: 't1', title: 'Fake thread', createdAt: 0 };

const a = me('m1', 'Fake: draft the sample email', 10);
const b = me('m2', 'Fake: and cc the demo team', 12);
const two = batchPayload(thread, [bot('b0', 'Fake hello', 1), a, b], [a, b]);

const sent = [bot('b0', 'Fake hello', 1), me('m1', 'Fake: draft the sample email', 10, 'sent'), me('m2', 'Fake: and cc the demo team', 12, 'sent')];
const c = me('m3', 'Fake: actually make it Friday', 20);
const follow = batchPayload(thread, [...sent, c], [c]);
const replied = batchPayload(thread, [...sent, bot('b1', 'Fake: on it', 15), c], [c]);
const quoted = me('m4', 'Fake: yes', 30, 'held', { replyTo: { id: 'b0', from: 'Chief of Staff', text: 'Fake hello' } });

const cases = [
  ['two held messages: one POST, texts joined by a blank line, both ids', [two.message, two.message_ids, two.continues], ['Fake: draft the sample email\n\nFake: and cc the demo team', ['m1', 'm2'], undefined]],
  ['recent: earlier messages only, not the batch', two.context, { thread_title: 'Fake thread', recent: [{ role: 'assistant', text: 'Fake hello' }] }],
  ['after an unanswered POST: continues lists it, message stays on its own', [follow.message, follow.message_ids, follow.continues], ['Fake: actually make it Friday', ['m3'], { message_ids: ['m1', 'm2'], text: 'Fake: draft the sample email\n\nFake: and cc the demo team' }]],
  ['a bot reply since then: no continues', replied.continues, undefined],
  ['failed or held earlier messages are not "sent and unanswered"', unansweredMessages([me('x', 'a', 1, 'failed'), me('y', 'b', 2, 'held'), me('z', 'c', 3, 'sending')], new Set()).map((m) => m.id), ['z']],
  ['a reply in the batch keeps reply_to and quotes after the text', [batchPayload(thread, [quoted], [quoted]).reply_to?.id, batchPayload(thread, [quoted], [quoted]).message], ['b0', 'Fake: yes\n\n---\n> Chief of Staff wrote:\n> Fake hello']],
  ['hold is 10 seconds', SEND_HOLD_MS, 10000],
  ['unsend one: its text back in an empty composer', unsendText([a], ''), 'Fake: draft the sample email'],
  ['unsend a merged batch: all texts, in order, one per line', unsendText([a, b], ''), 'Fake: draft the sample email\nFake: and cc the demo team'],
  ['unsend with a new draft: restored text goes after it', unsendText([a, b], 'Fake: new thought\n'), 'Fake: new thought\nFake: draft the sample email\nFake: and cc the demo team'],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(56)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
