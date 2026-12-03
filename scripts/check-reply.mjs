// Run: node scripts/check-reply.mjs
import { REPLY_TEXT_MAX, outboundMessage, previewLines, quoteBlock, replyRef } from '../renderer/src/data/reply.ts';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const questions = 'Here are three widget drafts:\n\n**Draft 1: Widget export**\nExport widgets to CSV.\n\nQuestions:\n1. Should archived widgets appear in search?';
const bot = { id: 'b1', author: 'bot', from: 'Chief of Staff', text: questions };
const ref = replyRef(bot);
const long = replyRef({ id: 'b2', author: 'bot', text: 'x'.repeat(5000) });

const cases = [
  ['ref keeps id and sender', [ref.id, ref.from], ['b1', 'Chief of Staff']],
  ['bot without from is "Bot"', replyRef({ id: 'b3', author: 'bot', text: 'hi' }).from, 'Bot'],
  ['Noah\'s own message is "Noah"', replyRef({ id: 'm1', author: 'me', from: 'ignored', text: 'hi' }).from, 'Noah'],
  ['short text kept whole', ref.text, questions],
  ['long text truncated to the cap', long.text.length, REPLY_TEXT_MAX],
  ['truncation is marked', long.text.endsWith('…'), true],
  ['preview skips blank lines', previewLines(questions), ['Here are three widget drafts:', 'Draft 1: Widget export']],
  ['preview strips markdown markers', previewLines('## Plan\n- **Bold** and __under__ with `code`\n1. Step one\n> quoted', 4), ['Plan', 'Bold and under with code', 'Step one', 'quoted']],
  ['preview keeps snake_case and inner #', previewLines('Use widget_export_v2 for #42'), ['Use widget_export_v2 for #42']],
  ['preview skips marker-only lines', previewLines('**\n- \nReal text'), ['Real text']],
  ['quote block keeps markdown', quoteBlock(ref).includes('> **Draft 1: Widget export**'), true],
  ['preview of one line', previewLines('Ship it?'), ['Ship it?']],
  ['preview trims indentation', previewLines('   a\n\t b  '), ['a', 'b']],
  ['quote block', quoteBlock(ref), '> Chief of Staff wrote:\n> Here are three widget drafts:\n> **Draft 1: Widget export**\n> Export widgets to CSV.\n> …'],
  ['quote without overflow has no ellipsis', quoteBlock(replyRef({ id: 'b4', author: 'bot', from: 'Bot', text: 'One?\nTwo?' })), '> Bot wrote:\n> One?\n> Two?'],
  ['quote lines are capped', quoteBlock(replyRef({ id: 'b5', author: 'bot', text: 'y'.repeat(400) })).split('\n')[1].length, 2 + 200],
  ['outbound with reply', outboundMessage('No, keep them out.', replyRef({ id: 'b4', author: 'bot', from: 'Bot', text: 'One?' })), '> Bot wrote:\n> One?\n\nNo, keep them out.'],
  ['outbound without reply is unchanged', outboundMessage('Plain message'), 'Plain message'],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = same(actual, expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(40)} → ${JSON.stringify(actual).slice(0, 110)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
