// Run: node scripts/check-question-items.mjs
import { formatAnswers, openQuestions, questionItems } from '../renderer/src/data/questionItems.ts';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const qs = (text) => questionItems(text).map((q) => [q.label, q.question]);

const sixItems = [
  'Status of the widget work:',
  '',
  '1. Export to CSV is done and deployed to staging.',
  '2. The archive job runs nightly at 02:00.',
  '3. Sharing is behind a feature flag for now.',
  '4. **Release timing:** the freeze starts Dec 15. Should we ship before the freeze?',
  '5. Docs are updated in the `widgets` space.',
  '6. Which parent should the epic use, EX-100 or EX-200?',
].join('\n');

const rollout = [
  'Plan for the rollout report:',
  '',
  '1. Which team should own the weekly export?',
  '2. The nightly job already writes the raw rows.',
  '3. Filters are saved per user.',
  '4. Ended rows need a rule:',
  '- Keep them visible for 30 days.',
  '- Grey them out in the table.',
  '- Hide them from totals once they end. Agree?',
  "5. Should an ended row show the last day covered (Dec 31) or the day it came off (Jan 1), always in the company's time zone? I'd go with Dec 31 so it matches the alert.",
  '6. Docs will follow next week.',
].join('\n');
const endedRow = "Should an ended row show the last day covered (Dec 31) or the day it came off (Jan 1), always in the company's time zone?";
const indented = (n) => rollout.replaceAll('\n- ', `\n${' '.repeat(n)}- `);
const long = `1. ${'Should the export include every archived widget from the old workspace '.repeat(3)}or only the active ones?`;

const cases = [
  ['rollout: boxes 1, 4, 5', qs(rollout), [['1', 'Which team should own the weekly export?'], ['4', 'Agree?'], ['5', endedRow]]],
  ['rollout: keys follow top-level items', questionItems(rollout).map((q) => q.key), ['i1', 'i4', 'i5']],
  ['rollout: bullets indented 2 spaces', qs(indented(2)).map(([l]) => l), ['1', '4', '5']],
  ['rollout: bullets nested 3 spaces', qs(indented(3)).map(([l]) => l), ['1', '4', '5']],
  ['list start number is respected', qs('4. Done.\n5. Ready?'), [['5', 'Ready?']]],
  ['rendered numbers, not typed ones', qs('1. One.\n1. Two?\n1. Three?'), [['2', 'Two?'], ['3', 'Three?']]],
  ['one box per item, all question sentences', qs('1. Ship it? Or wait?\n   - Also, tag it?'), [['1', 'Ship it? Or wait? Also, tag it?']]],
  ['"?" in a link URL ignored', qs('1. See [the page](https://example.com/?q=1).'), []],
  ['short heading is the full question', questionItems(rollout)[2].heading, endedRow],
  ['long heading is shortened at a word', (() => { const [q] = questionItems(long); return q.heading.length <= 160 && q.heading.endsWith('…') && !q.heading.includes('  ') && q.question.endsWith('active ones?'); })(), true],

  ['6 items, 2 questions', qs(sixItems), [['4', 'Should we ship before the freeze?'], ['6', 'Which parent should the epic use, EX-100 or EX-200?']]],
  ['keys are item positions', questionItems(sixItems).map((q) => q.key), ['i4', 'i6']],
  ['bullets numbered by position', qs('Notes:\n- Done.\n- Ready to merge?\n- Also done.'), [['2', 'Ready to merge?']]],
  ['bullet numbering restarts per list', qs('- A?\n\nMiddle paragraph.\n\n- B.\n- C?'), [['1', 'A?'], ['2', 'C?']]],
  ['ordered "1)" style', qs('1) Fine.\n2) Ok to proceed?'), [['2', 'Ok to proceed?']]],
  ['"?" mid-item still gets a box', qs('1. What? No, it is fine.'), [['1', 'What?']]],
  ['"?" only in inline code ignored', qs('1. Use the `?debug=1` flag'), []],
  ['item ending in code with "?" ignored', qs('1. The regex is `foo?`'), []],
  ['code inside a question is kept in the label', qs('1. Should I bump `version`?'), [['1', 'Should I bump version?']]],
  ['lists inside fenced code ignored', qs('```\n1. Is this code?\n```\n2. Real one?'), [['2', 'Real one?']]],
  ['nested bullet question belongs to its item', qs('1. Handle reassignments:\n   - Unassign later?\n2. Done.'), [['1', 'Unassign later?']]],
  ['lazy continuation line joins the item', qs('1. First line of the item\ncontinues and asks: ready?'), [['1', 'First line of the item continues and asks: ready?']]],
  ['loose list (blank lines) works', qs('1. One.\n\n2. Two?\n\n3. Three.'), [['2', 'Two?']]],
  ['trailing paragraph inside item not used', qs('1. Should we ship?\n\n   More context here.'), [['1', 'Should we ship?']]],
  ['question in parentheses/quotes', qs('1. Then ask "is it live?"'), [['1', 'Then ask "is it live?"']]],
  ['links reduced to their text', qs('1. Did you read [the spec](https://example.com)?'), [['1', 'Did you read the spec?']]],
  ['plain paragraph question is not a card', qs('Should I ship it?'), []],
  ['open questions skip answered keys', openQuestions({ author: 'bot', kind: 'chat', text: sixItems, answers: { i4: 'Yes' } }).map((q) => q.key), ['i6']],
  ['no boxes on Noah\'s messages', openQuestions({ author: 'me', kind: 'chat', text: sixItems }).length, 0],
  ['no boxes on decision cards', openQuestions({ author: 'bot', kind: 'decision', text: sixItems }).length, 0],
  ['format one answer', formatAnswers([{ label: '4', question: 'Ship before the freeze?', answer: ' Yes, Dec 12. ' }]), 'Answer to your question:\n\n4. Ship before the freeze?\nYes, Dec 12.'],
  ['format several answers', formatAnswers([{ label: '4', question: 'A?', answer: 'Yes' }, { label: '6', question: 'B?', answer: 'EX-100\nbecause it is older' }]),
    'Answers to your questions:\n\n4. A?\nYes\n\n6. B?\nEX-100\nbecause it is older'],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = same(actual, expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(42)} → ${JSON.stringify(actual).slice(0, 100)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
