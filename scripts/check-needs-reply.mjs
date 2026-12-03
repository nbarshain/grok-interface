// Run: node scripts/check-needs-reply.mjs
import { asksQuestion, autoNotAddressed, isNotAddressed, lastReplyTimes, needsReply, repliedAfter, repliedSince } from '../renderer/src/data/needsReply.ts';
import { attentionCounts } from '../renderer/src/data/store.ts';

const bot = (text, extra = {}) => ({ author: 'bot', kind: 'fyi', text, ...extra });
const chat = (text, extra = {}) => ({ author: 'bot', kind: 'chat', text, status: { type: 'chat' }, ...extra });
const decision = (answered, extra = {}) => ({ author: 'bot', kind: 'decision', text: 'Pick one?', status: { type: 'decision', answered }, ...extra });

const thread = [
  { threadId: 't', author: 'me', createdAt: 20 },
  { threadId: 't', author: 'bot', createdAt: 30 },
  { threadId: 'v', author: 'me', createdAt: 40 },
];

const draftsWithQuestions = [
  'Here are three ticket drafts:',
  '',
  '**Draft 1: Widget export**',
  'Export widgets to CSV from the list view.',
  '',
  '**Draft 2: Widget archive**',
  'Archive widgets older than a year.',
  '',
  '**Draft 3: Widget sharing**',
  'Share a widget with a teammate by email.',
  '',
  'Questions:',
  '1. Should archived widgets still appear in search?',
  '2. Is CSV enough, or do we need XLSX too?',
  '3. Who can share: owners only, or editors as well?',
  '4. Do shared widgets need an expiry date?',
  '5. Should export include hidden columns?',
  '6. Parent EX-100 (Widgets), or EX-200 or EX-300?',
].join('\n');

const mixed = [
  { id: '1', threadId: 'a', ...chat('Ship it?'), createdAt: 1 },
  { id: '2', threadId: 'a', author: 'me', kind: 'chat', text: 'Yes', status: { type: 'chat' }, createdAt: 2 },
  { id: '3', threadId: 'a', ...chat('And the docs?'), createdAt: 3 },
  { id: '4', threadId: 'a', ...chat('Build passed.', { notAddressed: true }), createdAt: 0 },
  { id: '5', threadId: 'b', ...decision(false), createdAt: 1 },
  { id: '6', threadId: 'b', ...chat('Done.'), createdAt: 2 },
];

const cases = [
  ['numbered Questions list (fyi)', needsReply(bot(draftsWithQuestions)), true],
  ['same list as kind chat', needsReply(bot(draftsWithQuestions, { kind: 'chat' })), true],
  ['plain FYI, no question', needsReply(bot('Nightly build passed: 412 tests green.')), false],
  ['"?" only inside inline code', needsReply(bot('Use the `?debug=1` flag, or `a ?? b`')), false],
  ['inline code line ending in "?" only via code', needsReply(bot('The regex is `foo?`')), false],
  ['"?" only inside a fenced block', needsReply(bot('Config:\n```js\nconst ok = flag ? 1 : 0;\nwhy = "really?"\n```\nDone.')), false],
  ['"?" inside an unclosed fence', needsReply(bot('Snippet:\n```\nis this code?')), false],
  ['question after a fenced block', needsReply(bot('```\nx = 1\n```\nShould I ship it?')), true],
  ['question mentioning inline code', needsReply(bot('Should I bump `version`?')), true],
  ['trailing spaces after "?"', needsReply(bot('Ready to merge?   ')), true],
  ['"?" mid-line only', needsReply(bot('What? No, it is fine.')), false],
  ['needs_reply flag, no "?"', needsReply(bot('Tell me which widget to start with.', { needsReply: true })), true],
  ['message from Noah with "?"', needsReply({ author: 'me', kind: 'chat', text: 'Is it done?' }), false],
  ['decision card (counted separately)', needsReply(bot('Ship it?', { kind: 'decision' })), false],
  ['asksQuestion on empty text', asksQuestion(''), false],
  // isNotAddressed(message, repliedAfter): shown as not addressed and counted once
  ['question, no reply yet → counts', isNotAddressed(chat('Ship it?'), false), true],
  ['question, Noah replied → cleared', isNotAddressed(chat('Ship it?'), true), false],
  ['flagged FYI, no question → counts', isNotAddressed(chat('Build passed.', { notAddressed: true }), false), true],
  ['flagged, Noah replied → still counts', isNotAddressed(chat('Build passed.', { notAddressed: true }), true), true],
  ['flagged question after reply → still counts', isNotAddressed(chat('Ship it?', { notAddressed: true }), true), true],
  ['unflagged (false) after reply → cleared', isNotAddressed(chat('Ship it?', { notAddressed: false }), true), false],
  ['open decision → counts', isNotAddressed(decision(false), true), true],
  ['answered decision → cleared', isNotAddressed(decision(true), false), false],
  ['answered decision, flagged → counts', isNotAddressed(decision(true, { notAddressed: true }), false), true],
  ['flag on Noah\'s own message ignored', isNotAddressed({ author: 'me', kind: 'chat', text: 'x', status: { type: 'chat' }, notAddressed: true }, false), false],
  ['plain FYI is never auto', isNotAddressed(chat('Build passed.'), false), false],
  ['needs_reply flag is auto', isNotAddressed(chat('Pick a widget.', { needsReply: true }), false), true],
  ['Mark addressed early on an auto question', isNotAddressed(chat('Ship it?', { markedAddressed: true }), false), false],
  ['Mark addressed early on an open decision', isNotAddressed(decision(false, { markedAddressed: true }), false), false],
  ['manual flag wins over an old dismissal', isNotAddressed(chat('Ship it?', { markedAddressed: true, notAddressed: true }), true), true],
  ['auto + manual on one message is one state', isNotAddressed(chat('Ship it?', { notAddressed: true }), false), true],
  ['autoNotAddressed ignores the manual flag', autoNotAddressed(chat('Build passed.', { notAddressed: true }), false), false],
  ['autoNotAddressed: question, no reply', autoNotAddressed(chat('Ship it?'), false), true],
  ['autoNotAddressed: Noah\'s message', autoNotAddressed({ author: 'me', kind: 'chat', text: 'Ship it?', status: { type: 'chat' } }, false), false],
  // repliedAfter
  ['later message from Noah', repliedAfter(thread, { threadId: 't', createdAt: 10 }), true],
  ['Noah only wrote earlier', repliedAfter(thread, { threadId: 't', createdAt: 25 }), false],
  ['same-time message is not after', repliedAfter(thread, { threadId: 't', createdAt: 20 }), false],
  ['other thread\'s messages ignored', repliedAfter(thread, { threadId: 'u', createdAt: 0 }), false],
  // one-pass versions used for rendering
  ['lastReplyTimes keeps the latest per thread', JSON.stringify([...lastReplyTimes(thread)].sort()), '[["t",20],["v",40]]'],
  ['repliedSince with no reply in the thread', repliedSince(lastReplyTimes(thread), { threadId: 'u', createdAt: 0 }), false],
  ['repliedSince matches repliedAfter', [5, 20, 25].map((at) => repliedSince(lastReplyTimes(thread), { threadId: 't', createdAt: at }) === repliedAfter(thread, { threadId: 't', createdAt: at })).every(Boolean), true],
  ['attentionCounts per thread and total', JSON.stringify((({ byThread, total }) => [[...byThread].sort(), total])(attentionCounts(mixed))), '[[["a",2],["b",1]],3]'],
  ['attentionCounts matches the per-message rule', attentionCounts(mixed).total, mixed.filter((m) => isNotAddressed(m, repliedAfter(mixed, m))).length],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = actual === expected;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(46)} → ${actual}${ok ? '' : ` (expected ${expected})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
