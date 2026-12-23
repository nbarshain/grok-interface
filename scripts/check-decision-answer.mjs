// Run: node scripts/check-decision-answer.mjs
import { decisionAnswerText, decisionOpen, decisionQuestion, formatPicks } from '../renderer/src/data/decisions.ts';
import { outboundMessage, replyRef } from '../renderer/src/data/reply.ts';

const decision = (text, options = ['6185', '6186', '6187'], extra = {}) => ({
  id: 'd3', threadId: 't', author: 'bot', from: 'Chief of Staff', kind: 'decision', text, options, createdAt: 1, status: { type: 'decision', answered: false }, ...extra,
});
const card3 = decision('3 of 10: Which ticket owns the widget export?');
const long = decision(`4 of 10: ${'Which team should own the long placeholder widget migration work '.repeat(3)}?`);
const withContext = decision('3 of 10: Widget export\n\nContext line about the placeholder.\nWhich ticket owns it?');
const ref = replyRef(card3);
const pickText = decisionAnswerText(card3, ['6186']);
const otherText = decisionAnswerText(card3, [], 'Neither yet\nAsk the widget team first');

const cases = [
  ['option pick names question, letter and label', pickText, 'Answer to "3 of 10: Which ticket owns the widget export?": B) 6186'],
  ['Other keeps the typed lines', otherText, 'Answer to "3 of 10: Which ticket owns the widget export?": Other: Neither yet\nAsk the widget team first'],
  ['multi picks in option order', decisionAnswerText(decision('Which tickets ship?', ['One', 'Two', 'Three'], { multi: true }), ['Three', 'One']), 'Answer to "Which tickets ship?": A) One; C) Three'],
  ['formatPicks ignores unknown picks', formatPicks(['One', 'Two'], ['Two', 'Nope']), 'B) Two'],
  ['question is trimmed to 120 chars with …', [decisionQuestion(long.text).length, decisionQuestion(long.text).endsWith('…'), decisionQuestion(long.text).startsWith('4 of 10: ')], [120, true, true]],
  ['question line with "?" is used, "N of M:" kept', decisionQuestion(withContext.text), '3 of 10: Which ticket owns it?'],
  ['no "?" falls back to the first line', decisionQuestion('**Pick a launch day**\nMore detail'), 'Pick a launch day'],
  ['markdown and extra spaces removed', decisionQuestion('## Which   `widget` **ships**?'), 'Which widget ships?'],
  ['reply_to is the decision message', [ref.id, ref.from, ref.text], ['d3', 'Chief of Staff', '3 of 10: Which ticket owns the widget export?']],
  ['outbound message puts the answer first, then the quote', outboundMessage(pickText, ref),
    'Answer to "3 of 10: Which ticket owns the widget export?": B) 6186\n\n---\n> Chief of Staff wrote:\n> 3 of 10: Which ticket owns the widget export?'],
  ['outbound Other keeps its lines', outboundMessage(otherText, ref).split('\n\n')[0], otherText],
  ['open: unanswered card', decisionOpen(card3), true],
  ['closed: answered in reply', decisionOpen({ ...card3, status: { type: 'decision', answered: true } }), false],
  ['closed: answered with a pick', decisionOpen({ ...card3, status: { type: 'decision', answered: true, choice: '6186' } }), false],
  ['open: answered in reply but marked Not addressed', decisionOpen({ ...card3, notAddressed: true, status: { type: 'decision', answered: true } }), true],
  ['closed: marked addressed stays closed', decisionOpen({ ...card3, markedAddressed: true, status: { type: 'decision', answered: true } }), false],
  ['closed: unanswered but marked addressed', decisionOpen({ ...card3, markedAddressed: true }), false],
  ['open: unanswered, marked Not addressed again', decisionOpen({ ...card3, notAddressed: true }), true],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(52)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
