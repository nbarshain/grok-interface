// Run: node scripts/check-reply.mjs
import { REPLY_TEXT_MAX, TRUNCATED_MARK, outboundMessage, previewLines, quoteBlock, replyRef } from '../renderer/src/data/reply.ts';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const questions = 'Here are three widget drafts:\n\n**Draft 1: Widget export**\nExport widgets to CSV.\n\nQuestions:\n1. Should archived widgets appear in search?';
const bot = { id: 'b1', author: 'bot', from: 'Chief of Staff', text: questions };
const ref = replyRef(bot);
const long = replyRef({ id: 'b2', author: 'bot', text: 'x'.repeat(9000) });
// A long multi-paragraph plan, ~5,700 chars: past the old 1,500 cap and the old 3-line quote, under the new cap.
const paragraph = (n) => `Paragraph ${n}: the widget rollout needs sample owners, sample dates and a sample rollback plan. `.repeat(6).trim();
const plan = `## Widget rollout plan\n\n${Array.from({ length: 10 }, (_, i) => paragraph(i + 1)).join('\n\n')}\n\n- Last point: ship on Thursday`;
const planRef = replyRef({ id: 'b6', author: 'bot', from: 'Chief of Staff', text: plan });
const planOut = outboundMessage('Yes to all of it.', planRef);
const unquote = (out) => out.slice(0, out.lastIndexOf('\n\n')).split('\n').slice(1).map((l) => l.replace(/^> ?/, '')).join('\n');
const huge = 'Opening line.\n\n' + 'z'.repeat(12000);
const hugeRef = replyRef({ id: 'b7', author: 'bot', from: 'Chief of Staff', text: huge });
const hugeOut = outboundMessage('Short answer.', hugeRef);

const cases = [
  ['ref keeps id and sender', [ref.id, ref.from], ['b1', 'Chief of Staff']],
  ['bot without from is "Bot"', replyRef({ id: 'b3', author: 'bot', text: 'hi' }).from, 'Bot'],
  ['Noah\'s own message is "Noah"', replyRef({ id: 'm1', author: 'me', from: 'ignored', text: 'hi' }).from, 'Noah'],
  ['short text kept whole', ref.text, questions],
  ['long text truncated to the cap', long.text.length, REPLY_TEXT_MAX],
  ['truncation is marked on its own line', long.text.endsWith(`x\n${TRUNCATED_MARK}`), true],
  ['text at the cap is kept whole', replyRef({ id: 'b8', author: 'bot', text: 'w'.repeat(REPLY_TEXT_MAX) }).text.length, REPLY_TEXT_MAX],
  ['long plan: over the old caps', [plan.length > 1500, plan.split('\n').length > 10], [true, true]],
  ['long plan: reply_to keeps the full text', planRef.text, plan],
  ['long plan: quote holds the full text', unquote(planOut), plan],
  ['long plan: every line quoted, blank lines as ">"', planOut.slice(0, planOut.lastIndexOf('\n\n')).split('\n').every((l) => l === '>' || l.startsWith('> ')), true],
  ['long plan: header, paragraph break, last line', [planOut.split('\n')[0], planOut.split('\n')[2], planOut.includes('\n>\n> Paragraph 10:'), planOut.includes('> - Last point: ship on Thursday\n\nYes to all of it.')], ['> Chief of Staff wrote:', '>', true, true]],
  ['long plan: Noah\'s text after one blank line', planOut.endsWith('ship on Thursday\n\nYes to all of it.'), true],
  ['huge: reply_to capped with the mark', [hugeRef.text.length, hugeRef.text.endsWith(TRUNCATED_MARK)], [REPLY_TEXT_MAX, true]],
  ['huge: quote keeps the start and ends "> …(truncated)"', [hugeOut.startsWith('> Chief of Staff wrote:\n> Opening line.\n>\n> zzz'), hugeOut.endsWith(`\n> ${TRUNCATED_MARK}\n\nShort answer.`)], [true, true]],
  ['huge: quote is the capped reply_to text', unquote(hugeOut), hugeRef.text],
  ['preview skips blank lines', previewLines(questions), ['Here are three widget drafts:', 'Draft 1: Widget export']],
  ['preview strips markdown markers', previewLines('## Plan\n- **Bold** and __under__ with `code`\n1. Step one\n> quoted', 4), ['Plan', 'Bold and under with code', 'Step one', 'quoted']],
  ['preview keeps snake_case and inner #', previewLines('Use widget_export_v2 for #42'), ['Use widget_export_v2 for #42']],
  ['preview skips marker-only lines', previewLines('**\n- \nReal text'), ['Real text']],
  ['quote block keeps markdown', quoteBlock(ref).includes('> **Draft 1: Widget export**'), true],
  ['preview of one line', previewLines('Ship it?'), ['Ship it?']],
  ['preview trims indentation', previewLines('   a\n\t b  '), ['a', 'b']],
  ['quote block is the whole message', quoteBlock(ref), '> Chief of Staff wrote:\n> Here are three widget drafts:\n>\n> **Draft 1: Widget export**\n> Export widgets to CSV.\n>\n> Questions:\n> 1. Should archived widgets appear in search?'],
  ['quote of two lines', quoteBlock(replyRef({ id: 'b4', author: 'bot', from: 'Bot', text: 'One?\nTwo?' })), '> Bot wrote:\n> One?\n> Two?'],
  ['quote keeps long lines whole', quoteBlock(replyRef({ id: 'b5', author: 'bot', text: 'y'.repeat(400) })).split('\n')[1].length, 2 + 400],
  ['quote drops edge blank lines, keeps indentation', quoteBlock(replyRef({ id: 'b9', author: 'bot', from: 'Bot', text: '\n\n  code()\n \nend\n\n' })), '> Bot wrote:\n>   code()\n>\n> end'],
  ['outbound with reply', outboundMessage('No, keep them out.', replyRef({ id: 'b4', author: 'bot', from: 'Bot', text: 'One?' })), '> Bot wrote:\n> One?\n\nNo, keep them out.'],
  ['outbound without reply is unchanged', outboundMessage('Plain message'), 'Plain message'],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = same(actual, expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(52)} → ${JSON.stringify(actual).slice(0, 110)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
