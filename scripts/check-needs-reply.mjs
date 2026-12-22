// Run: node scripts/check-needs-reply.mjs
import { asksQuestion, attentionCount, autoNotAddressed, isNotAddressed, lastReplyTimes, needsReply, questionCardShown, repliedAfter, repliedSince } from '../renderer/src/data/needsReply.ts';
import { attentionCounts, paneTabCount, ticketCounts } from '../renderer/src/data/store.ts';

const bot = (text, extra = {}) => ({ author: 'bot', kind: 'fyi', text, ...extra });
const chat = (text, extra = {}) => ({ author: 'bot', kind: 'chat', text, status: { type: 'chat' }, ...extra });
const card = 'Status:\n1. Export done.\n2. Archive done.\n3. Sharing done.\n4. Ship before the freeze?\n5. Docs updated.\n6. Parent EX-100 or EX-200?';
const decision = (answered, extra = {}) => ({ author: 'bot', kind: 'decision', text: 'Pick one?', status: { type: 'decision', answered }, ...extra });

const thread = [
  { threadId: 't', author: 'me', createdAt: 20 },
  { threadId: 't', author: 'bot', createdAt: 30 },
  { threadId: 'v', author: 'me', createdAt: 40 },
  { threadId: 't', author: 'me', createdAt: 50, answersFor: 'card-message' },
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
  // attentionCount(message, repliedAfter)
  ['question, no reply yet → 1', attentionCount(chat('Ship it?'), false), 1],
  ['question, Noah replied → 0', attentionCount(chat('Ship it?'), true), 0],
  ['flagged FYI, no question → 1', attentionCount(chat('Build passed.', { notAddressed: true }), false), 1],
  ['flagged, Noah replied → still 1', attentionCount(chat('Build passed.', { notAddressed: true }), true), 1],
  ['flagged question after reply → still 1', attentionCount(chat('Ship it?', { notAddressed: true }), true), 1],
  ['unflagged (false) after reply → 0', attentionCount(chat('Ship it?', { notAddressed: false }), true), 0],
  ['open decision → 1', attentionCount(decision(false), true), 1],
  ['answered decision → 0', attentionCount(decision(true), false), 0],
  ['answered decision, flagged → 1', attentionCount(decision(true, { notAddressed: true }), false), 1],
  ['flag on Noah\'s own message ignored', attentionCount({ author: 'me', kind: 'chat', text: 'x', status: { type: 'chat' }, notAddressed: true }, false), 0],
  // question cards: one per open box
  ['card with 2 questions → 2', attentionCount(chat(card), false), 2],
  ['one answered, no later message → 1', attentionCount(chat(card, { answers: { i4: 'Yes' } }), false), 1],
  ['Noah wrote later: card hidden → 0', attentionCount(chat(card), true), 0],
  ['written later after one answer → 0', attentionCount(chat(card, { answers: { i4: 'Yes' } }), true), 0],
  ['flagged old card counts its open boxes', attentionCount(chat(card, { notAddressed: true }), true), 2],
  ['flagged, one answered → 1', attentionCount(chat(card, { notAddressed: true, answers: { i4: 'Yes' } }), true), 1],
  ['flag adds nothing while boxes are open', attentionCount(chat(card, { notAddressed: true }), false), 2],
  ['all answered, no later message → 0', attentionCount(chat(card, { answers: { i4: 'Yes', i6: 'B' } }), false), 0],
  ['flag keeps 1 after all boxes answered', attentionCount(chat(card, { notAddressed: true, answers: { i4: 'Yes', i6: 'B' } }), true), 1],
  // card visibility
  ['card shown with no later message', questionCardShown(chat(card), false), true],
  ['card hidden after a later message', questionCardShown(chat(card), true), false],
  ['flag brings an old card back', questionCardShown(chat(card, { notAddressed: true }), true), true],
  ['notAddressed false is not a flag', questionCardShown(chat(card, { notAddressed: false }), true), false],
  ['one box answered, others stay open', questionCardShown(chat(card, { answers: { i4: 'Yes' } }), false), true],
  ['all boxes answered hides the card', questionCardShown(chat(card, { answers: { i4: 'Yes', i6: 'B' } }), false), false],
  ['all answered hides it even when flagged', questionCardShown(chat(card, { notAddressed: true, answers: { i4: 'Yes', i6: 'B' } }), true), false],
  ['a standalone ? paragraph gets a card', questionCardShown(chat('Ship it?'), false), true],
  ['no card for statements only', questionCardShown(chat('Fake: shipped it.\n\n- Fake note'), false), false],
  // question cards and automatic not addressed
  ['card with open boxes is auto not addressed', isNotAddressed(chat(card), false), true],
  ['one box answered: still not addressed', isNotAddressed(chat(card, { answers: { i4: 'Yes' } }), false), true],
  ['every box answered addresses it', isNotAddressed(chat(card, { answers: { i4: 'Yes', i6: 'B' } }), false), false],
  ['normal reply addresses a card message', isNotAddressed(chat(card), true), false],
  ['Mark addressed hides the card', questionCardShown(chat(card, { markedAddressed: true }), false), false],
  ['Mark addressed: card stops counting', attentionCount(chat(card, { markedAddressed: true }), false), 0],
  ['flag after Mark addressed brings it back', attentionCount(chat(card, { markedAddressed: true, notAddressed: true }), true), 2],
  // repliedAfter
  ['later message from Noah', repliedAfter(thread, { threadId: 't', createdAt: 10 }), true],
  ['Noah only wrote earlier', repliedAfter(thread, { threadId: 't', createdAt: 25 }), false],
  ['same-time message is not after', repliedAfter(thread, { threadId: 't', createdAt: 20 }), false],
  ['bot messages after don\'t count', repliedAfter(thread, { threadId: 't', createdAt: 22 }), false],
  ['box answer after it is not a reply', repliedAfter(thread, { threadId: 't', createdAt: 45 }), false],
  ['box answer: card keeps its open boxes', attentionCount(chat(card, { answers: { i4: 'Yes' } }), repliedAfter(thread, { threadId: 't', createdAt: 45 })), 1],
  ['other thread\'s messages ignored', repliedAfter(thread, { threadId: 'u', createdAt: 0 }), false],
  ['decision card never gets boxes', attentionCount({ ...decision(true), text: card }, false), 0],
  // one-pass versions used for rendering
  ['lastReplyTimes keeps the latest per thread', JSON.stringify([...lastReplyTimes(thread)].sort()), '[["t",20],["v",40]]'],
  ['box answers aren\'t reply times', lastReplyTimes(thread).get('t'), 20],
  ['repliedSince with no reply in the thread', repliedSince(lastReplyTimes(thread), { threadId: 'u', createdAt: 0 }), false],
  ['repliedSince matches repliedAfter', [5, 20, 25].map((at) => repliedSince(lastReplyTimes(thread), { threadId: 't', createdAt: at }) === repliedAfter(thread, { threadId: 't', createdAt: at })).every(Boolean), true],
  ['attentionCounts per thread and total', JSON.stringify((({ byThread, total }) => [[...byThread].sort(), total])(attentionCounts(mixed))), '[[["a",2],["b",1]],3]'],
  ['attentionCounts matches the per-message rule', attentionCounts(mixed).total, mixed.reduce((n, m) => n + attentionCount(m, repliedAfter(mixed, m)), 0)],
];

const ticketMsg = (threadId, text, createdAt = 1) => ({ id: `${threadId}-t`, threadId, author: 'bot', kind: 'fyi', text, status: { type: 'fyi' }, createdAt });
const questionMsg = (threadId) => ({ id: `${threadId}-q`, threadId, author: 'bot', kind: 'chat', text: 'Ship the fake change?', status: { type: 'chat' }, createdAt: 2 });
const summary = (counts) => JSON.stringify([[...counts.byThread].sort(), counts.total]);
cases.push(
  ['attention: unfinished tickets alone add nothing to the pink count', summary(attentionCounts(
    [ticketMsg('tickets', 'Fake: ticket-fake-ready-new.md and ticket-fake-draft-new.md.')],
  )), '[[],0]'],
  ['grouping: Needs attention is attentionCount > 0, so ticket-only threads stay in Other threads', attentionCounts(
    [ticketMsg('tickets', 'Fake: ticket-fake-ready-new.md and ticket-fake-draft-new.md.')],
  ).byThread.get('tickets') ?? 0, 0],
  ['tickets: unfinished tickets alone still count for the blue pill', summary(ticketCounts(
    [ticketMsg('tickets', 'Fake: ticket-fake-ready-new.md and ticket-fake-draft-new.md.')],
    [{ id: 'tickets', fileStatuses: { 'ticket-fake-ready-new.md': { status: 'ready' } } }],
  )), '[[["tickets",2]],2]'],
  ['attention: open questions alone are unchanged', summary(attentionCounts([questionMsg('q')])), '[[["q",1]],1]'],
  ['attention: questions stay on the pink count when tickets are unfinished', summary(attentionCounts(
    [ticketMsg('both', 'Fake: ticket-fake-one-new.md.'), questionMsg('both')],
  )), '[[["both",1]],1]'],
  ['tickets: questions do not add to the unfinished-ticket count', summary(ticketCounts(
    [ticketMsg('both', 'Fake: ticket-fake-one-new.md.'), questionMsg('both')],
    [{ id: 'both', fileStatuses: { 'ticket-fake-one-new.md': { status: 'waiting' } } }],
  )), '[[["both",1]],1]'],
  ['tickets: all tickets Filed or Dropped add nothing', summary(ticketCounts(
    [ticketMsg('done', 'Fake: ticket-fake-filed-new.md and ticket-fake-dropped-new.md.')],
    [{ id: 'done', fileStatuses: { 'ticket-fake-filed-new.md': { status: 'filed' }, 'ticket-fake-dropped-new.md': { status: 'dropped' } } }],
  )), '[[],0]'],
  ['tickets: a deleted thread (not in the list) adds no ticket count', summary(ticketCounts(
    [ticketMsg('gone', 'Fake: ticket-fake-gone-new.md.')],
    [],
  )), '[[],0]'],
  ['tickets: a pane chat left out of the messages adds no ticket count', summary(ticketCounts(
    [],
    [{ id: 'todo-chat', fileStatuses: { 'ticket-fake-pane-new.md': { status: 'draft' } } }],
  )), '[[],0]'],
  ['pane tab: a not-addressed question counts once', paneTabCount([
    { id: 'tq', threadId: 'todo-chat', author: 'bot', kind: 'chat', text: 'Ship the fake change?', status: { type: 'chat' }, createdAt: 1 },
  ]), 1],
  ['pane tab: an unread statement counts, and a question is not counted twice', paneTabCount([
    { id: 'tu', threadId: 'todo-chat', author: 'bot', kind: 'chat', text: 'Fake status only.', status: { type: 'chat' }, createdAt: 1, unread: true },
    { id: 'tq2', threadId: 'todo-chat', author: 'bot', kind: 'chat', text: 'Still waiting?', status: { type: 'chat' }, createdAt: 2, unread: true },
  ]), 2],
  ['pane tab: read and addressed messages count nothing', paneTabCount([
    { id: 'tr', threadId: 'followup-chat', author: 'bot', kind: 'chat', text: 'Fake done.', status: { type: 'chat' }, createdAt: 1 },
  ]), 0],
);

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = actual === expected;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(46)} → ${actual}${ok ? '' : ` (expected ${expected})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
