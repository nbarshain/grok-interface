// Run: node scripts/check-reply.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { REPLY_INLINE_MAX, REPLY_PREVIEW_MAX, outboundMessage, payloadReplyTo, previewLines, quoteBlock, replyFileNote, replyMarkdown, replyNeedsFile, replyPreview, replyRef } from '../renderer/src/data/reply.ts';
import { batchPayload } from '../renderer/src/data/sendHold.ts';

const { writeReplyContext } = createRequire(import.meta.url)('../electron/forkContext.js');

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const questions = 'Here are three widget drafts:\n\n**Draft 1: Widget export**\nExport widgets to CSV.\n\nQuestions:\n1. Should archived widgets appear in search?';
const bot = { id: 'b1', author: 'bot', from: 'Chief of Staff', text: questions };
const ref = replyRef(bot);
const long = replyRef({ id: 'b2', author: 'bot', text: 'x'.repeat(9000) });
const paragraph = (n) => `Paragraph ${n}: the widget rollout needs sample owners, sample dates and a sample rollback plan. `.repeat(6).trim();
const plan = `## Widget rollout plan\n\n${Array.from({ length: 10 }, (_, i) => paragraph(i + 1)).join('\n\n')}\n\n- Last point: ship on Thursday`;
const planRef = replyRef({ id: 'b6', author: 'bot', from: 'Chief of Staff', text: plan });
const planOut = outboundMessage('Yes to all of it.', planRef);
const shortOut = outboundMessage('No, keep them out.', replyRef({ id: 'b4', author: 'bot', from: 'Bot', text: 'One?' }));
const quote = 'Q'.repeat(3400);
const answers = 'A'.repeat(1300);
const quoteRef = replyRef({ id: 'fake-long-reply', author: 'bot', from: 'Chief of Staff', text: quote });
const longOut = outboundMessage(answers, quoteRef);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reply-check-'));
const saved = writeReplyContext(dir, quoteRef.id, replyMarkdown(quoteRef));
const savedText = saved.path ? fs.readFileSync(saved.path, 'utf8') : '';
const thread = { id: 't1', title: 'Fake thread', createdAt: 0 };
const botMsg = { id: quoteRef.id, threadId: 't1', author: 'bot', from: 'Chief of Staff', kind: 'chat', text: quote, createdAt: 1, status: { type: 'chat' } };
const mine = { id: 'm-answers', threadId: 't1', author: 'me', kind: 'chat', text: answers, createdAt: 2, status: { type: 'chat' }, delivery: 'held', replyTo: { id: quoteRef.id, from: 'Chief of Staff', text: 'stale preview' } };
const posted = batchPayload(thread, [botMsg, mine], [mine]);

const cases = [
  ['ref keeps id and sender', [ref.id, ref.from], ['b1', 'Chief of Staff']],
  ['bot without from is "Bot"', replyRef({ id: 'b3', author: 'bot', text: 'hi' }).from, 'Bot'],
  ['Noah\'s own message is "Noah"', replyRef({ id: 'm1', author: 'me', from: 'ignored', text: 'hi' }).from, 'Noah'],
  ['short text kept whole', ref.text, questions],
  ['reply_to keeps the original, not a truncated copy', [long.text.length, long.text.endsWith('x')], [9000, true]],
  ['long plan: over the inline budget', [plan.length > REPLY_INLINE_MAX, replyNeedsFile('Yes to all of it.', planRef)], [true, true]],
  ['long plan: Noah\'s text stays whole and the quote is not inlined', planOut, 'Yes to all of it.'],
  ['long plan: the file body is the untruncated original', replyMarkdown(planRef).includes(plan), true],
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
  ['outbound with reply: Noah first, then the quote', shortOut, 'No, keep them out.\n\n---\n> Bot wrote:\n> One?'],
  ['/bro reply: same payload, user text first', outboundMessage('/bro', replyRef({ id: 'b4', author: 'bot', from: 'Bot', text: 'One?' })), '/bro\n\n---\n> Bot wrote:\n> One?'],
  ['outbound without reply is unchanged', outboundMessage('Plain message'), 'Plain message'],
  ['short reply stays under the inline budget', [shortOut.length <= REPLY_INLINE_MAX, shortOut.startsWith('No, keep them out.')], [true, true]],
  ['long quote plus long answers: Noah\'s text is first and complete', [longOut, longOut.startsWith(answers), longOut.includes(quote)], [answers, true, false]],
  ['long quote: the file is the untruncated original', [saved.path, path.basename(saved.path ?? ''), savedText === `${quote}\n`, savedText.length], [path.join(dir, 'reply-fake-long-reply.md'), 'reply-fake-long-reply.md', true, quote.length + 1]],
  ['long quote: a bad id or empty body is refused', [writeReplyContext(dir, '../escape', 'nope'), writeReplyContext(dir, 'ok', '')], [{ error: 'invalid message id' }, { error: 'empty reply context' }]],
  ['long quote: reply_to is a preview plus the path, not the whole message', [replyPreview(quote).length, payloadReplyTo(quoteRef, saved.path).text], [REPLY_PREVIEW_MAX, `${quote.slice(0, REPLY_PREVIEW_MAX)}\n\n${saved.path}`]],
  ['long quote: the POST keeps every answer and points at the file', [posted.message, posted.message.includes(quote), posted.replyMarkdown === `${quote}\n`, posted.reply_to.text.length], [answers, false, true, REPLY_PREVIEW_MAX]],
  ['long quote: the note names the file field', replyFileNote('Chief of Staff'), "(Replying to Chief of Staff's message; full text in reply_context_file)"],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = same(actual, expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(52)} → ${JSON.stringify(actual).slice(0, 110)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
