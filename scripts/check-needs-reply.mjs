// Run: node scripts/check-needs-reply.mjs
import { asksQuestion, needsReply } from '../renderer/src/data/needsReply.ts';

const bot = (text, extra = {}) => ({ author: 'bot', kind: 'fyi', text, ...extra });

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
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = actual === expected;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(46)} → ${actual}${ok ? '' : ` (expected ${expected})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
