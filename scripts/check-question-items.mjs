// Run: node scripts/check-question-items.mjs
import { createRequire } from 'node:module';
import { formatAnswers, openQuestions, questionItems, withAnswers } from '../renderer/src/data/questionItems.ts';
import { isNotAddressed } from '../renderer/src/data/needsReply.ts';

const require = createRequire(new URL('../renderer/package.json', import.meta.url));
const { unified } = await import(require.resolve('unified'));
const { default: remarkParse } = await import(require.resolve('remark-parse'));
const { default: remarkGfm } = await import(require.resolve('remark-gfm'));
const parser = unified().use(remarkParse).use(remarkGfm);
/** How the answer message renders: whether markdown sees a list, and the bold labels it shows. */
const rendered = (text) => {
  const found = { lists: 0, labels: [] };
  const walk = (n) => {
    if (n.type === 'list') found.lists++;
    if (n.type === 'strong') found.labels.push(n.children.map((c) => c.value).join(''));
    n.children?.forEach(walk);
  };
  walk(parser.parse(text));
  return found;
};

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

const rolloutAnswers = questionItems(rollout).map((q, i) => ({ label: q.label, question: q.question, answer: `Answer ${i + 1}` }));
const rolloutMsg = { author: 'bot', kind: 'chat', text: rollout, status: { type: 'chat' } };
const flaggedRollout = { ...rolloutMsg, notAddressed: true };

const ten = [
  'Launch plan decisions:',
  '',
  '1. Which channel should launch first?',
  'A) Email',
  'B) SMS',
  '2. Who approves the copy?',
  'A) Marketing',
  'B) Legal',
  'C) Both',
  '3. Pick a rollout order:',
  'A) Web first',
  'B) Mobile first',
  '4. Should the banner be dismissible?',
  '5. Launch window:',
  'A) Monday',
  'B) Wednesday',
  'C) Friday',
  '6. Default channels for it:',
  'A) Email only',
  'B) Email and SMS',
  'C) All channels',
  '7. Reminder cadence',
  'A) Daily',
  'B) Weekly',
  '8. Do we track opens? A) Yes B) No',
  '9. Push to the employee app:',
  'A) Yes, on day one',
  'B) After a week',
  'C) Never',
  '10. Once you answer:',
  'A) I draft the plan',
  'B) You review it first',
  'C) We meet to decide',
].join('\n');

const cases = [
  ['10 decisions: boxes 1-10', qs(ten).map(([l]) => l), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']],
  ['option items headed by the prompt', qs(ten).filter(([l]) => ['3', '5', '6', '7', '9', '10'].includes(l)).map(([, q]) => q),
    ['Pick a rollout order', 'Launch window', 'Default channels for it', 'Reminder cadence', 'Push to the employee app', 'Once you answer']],
  ['question items keep the question as heading', qs(ten).filter(([l]) => ['1', '2', '8'].includes(l)).map(([, q]) => q),
    ['Which channel should launch first?', 'Who approves the copy?', 'Do we track opens?']],
  ['options don\'t leak into the heading', questionItems(ten)[1].heading, 'Who approves the copy?'],
  ['bulleted lowercase options', qs('1. Pick a format\n   - (a) PDF\n   - (b) CSV'), [['1', 'Pick a format']]],
  ['"a." options, indented', qs('1. Pick a format\n   a. PDF\n   b. CSV'), [['1', 'Pick a format']]],
  ['colon line with one option', qs('1. Pick a format:\nA) PDF'), [['1', 'Pick a format']]],
  ['one option without a colon is not a question', qs('1. Pick a format\nA) PDF'), []],
  ['"?" only in an option, prompt is the heading', qs('1. Pick one\nA) Ship now?'), [['1', 'Pick one']]],
  ['plain "Done." item', qs('1. Done.\n2. Also done.'), []],
  ['colon intro without options', qs('1. Next steps:\n   - Write the doc\n   - Share it'), []],
  ['colon-ended item alone', qs('1. Notes for later:'), []],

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
  ['format one answer', formatAnswers([{ label: '4', question: 'Ship before the freeze?', answer: ' Yes, Dec 12. ' }]), 'Answer to your question:\n\n**4.** Ship before the freeze?\nYes, Dec 12.'],
  ['format several answers', formatAnswers([{ label: '4', question: 'A?', answer: 'Yes' }, { label: '6', question: 'B?', answer: 'EX-100\nbecause it is older' }]),
    'Answers to your questions:\n\n**4.** A?\nYes\n\n**6.** B?\nEX-100\nbecause it is older'],
  ['Send all on 1, 4, 5 renders 1, 4, 5', rendered(formatAnswers(rolloutAnswers)), { lists: 0, labels: ['1.', '4.', '5.'] }],
  ['single Send on 4 renders 4', rendered(formatAnswers(rolloutAnswers.slice(1, 2))), { lists: 0, labels: ['4.'] }],
  ['raw text keeps 1, 4, 5', formatAnswers(rolloutAnswers).match(/^\*\*\d+\.\*\*/gm), ['**1.**', '**4.**', '**5.**']],
  // withAnswers: answering every box addresses the message
  ['partial answers keep the manual flag', withAnswers(flaggedRollout, { i4: 'Yes' }).notAddressed, true],
  ['partial answers stay not addressed', isNotAddressed(withAnswers(rolloutMsg, { i4: 'Yes' }), false), true],
  ['last box clears the manual flag', 'notAddressed' in withAnswers(withAnswers(flaggedRollout, { i1: 'Ops' }), { i4: 'Yes', i5: 'Dec 31' }), false],
  ['all answered (mixed sends) is addressed', isNotAddressed(withAnswers(withAnswers(flaggedRollout, { i4: 'Yes' }), { i1: 'Ops', i5: 'Dec 31' }), false), false],
  ['answers are merged', withAnswers(withAnswers(rolloutMsg, { i4: 'Yes' }), { i1: 'Ops' }).answers, { i4: 'Yes', i1: 'Ops' }],
  ['re-flagging later still works', isNotAddressed({ ...withAnswers(flaggedRollout, { i1: 'a', i4: 'b', i5: 'c' }), notAddressed: true }, true), true],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = same(actual, expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(42)} → ${JSON.stringify(actual).slice(0, 100)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
