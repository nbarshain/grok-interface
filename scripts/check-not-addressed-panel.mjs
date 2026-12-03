// Run: node scripts/check-not-addressed-panel.mjs
import { flaggedIds, newlyAddressed, panelItems, parseCollapsed } from '../renderer/src/data/notAddressedPanel.ts';

const msg = (id, threadId, createdAt, extra = {}) => ({ id, threadId, author: 'bot', kind: 'chat', text: 'Status update.', status: { type: 'chat' }, createdAt, ...extra });
const messages = [
  msg('c', 't1', 300, { notAddressed: true }),
  msg('a', 't1', 100, { notAddressed: true }),
  msg('b', 't1', 200),
  msg('d', 't1', 400, { author: 'me', notAddressed: true }),
  msg('x', 't2', 50, { notAddressed: true }),
  msg('e', 't1', 300, { notAddressed: true }),
];
const auto = [msg('q1', 'q', 10, { text: 'Should we ship before the freeze?' })];
const view = (items) => items.map((i) => `${i.message.id}${i.addressed ? ':addressed' : ''}`);
const none = new Set();

const cases = [
  ['only flagged bot messages of the open thread, by time', view(panelItems(messages, 't1', flaggedIds(messages, 't1'), none)), ['a', 'c', 'e']],
  ['other thread shows only its own', view(panelItems(messages, 't2', flaggedIds(messages, 't2'), none)), ['x']],
  ['no thread open gives nothing', view(panelItems(messages, null, flaggedIds(messages, null), none)), []],
  ['same time ordered by id', view(panelItems(messages, 't1', flaggedIds(messages, 't1'), none)).slice(1), ['c', 'e']],
  ['lingering addressed card keeps its place', view(panelItems(messages, 't1', flaggedIds(messages, 't1'), new Set(['b']))), ['a', 'b:addressed', 'c', 'e']],
  ['lingering id from another thread ignored', view(panelItems(messages, 't2', flaggedIds(messages, 't2'), new Set(['b']))), ['x']],
  ['lingering but re-flagged shows as flagged', view(panelItems(messages, 't1', flaggedIds(messages, 't1'), new Set(['a']))), ['a', 'c', 'e']],
  ['lingering message of Noah ignored', view(panelItems(messages, 't1', flaggedIds(messages, 't1'), new Set(['d']))), ['a', 'c', 'e']],
  ['auto: unanswered question appears', [...flaggedIds(auto, 'q')], ['q1']],
  ['auto: cleared by a later reply from Noah', [...flaggedIds([...auto, msg('r', 'q', 20, { author: 'me' })], 'q')], []],
  ['auto: dismissed with Mark addressed', [...flaggedIds([{ ...auto[0], markedAddressed: true }], 'q')], []],
  ['auto: open decision appears', [...flaggedIds([msg('d1', 'q', 5, { kind: 'decision', status: { type: 'decision', answered: false } })], 'q')], ['d1']],
  ['manual flag survives a reply', [...flaggedIds([{ ...auto[0], notAddressed: true }, msg('r', 'q', 20, { author: 'me' })], 'q')], ['q1']],
  ['auto + manual listed once', [...flaggedIds([{ ...auto[0], notAddressed: true }], 'q')], ['q1']],
  ['flaggedIds per thread', [...flaggedIds(messages, 't1')].sort(), ['a', 'c', 'e']],
  ['newly addressed', newlyAddressed(new Set(['a', 'c', 'e']), new Set(['a', 'e'])), ['c']],
  ['newly flagged is not addressed', newlyAddressed(new Set(['a']), new Set(['a', 'c'])), []],
  ['collapsed parsing', [parseCollapsed('1'), parseCollapsed(null), parseCollapsed('0'), parseCollapsed('true')], [true, false, false, false]],
];

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = same(actual, expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(54)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
