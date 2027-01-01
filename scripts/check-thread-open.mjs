// Run: node scripts/check-thread-open.mjs
// What opening a thread costs: sidebar summaries, the render window, and the parse caches (fake data only).
import { getThreadMessages, threadSummaries } from '../renderer/src/data/store.ts';
import { FIRST_RENDER, RENDER_CHUNK, firstRenderStart, nextRenderStart } from '../renderer/src/data/renderWindow.ts';
import { questionItems } from '../renderer/src/data/questionItems.ts';
import { resolveDraftThreadUrl } from '../renderer/src/data/messageDrafts.ts';
import { isThreadUnread } from '../renderer/src/data/unread.ts';

const msg = (id, threadId, createdAt, extra = {}) => ({ id, threadId, author: 'bot', kind: 'chat', text: id, createdAt, status: { type: 'chat' }, ...extra });
const messages = [
  msg('a1', 'a', 5),
  msg('b1', 'b', 9, { author: 'me', delivery: 'sent' }),
  msg('a2', 'a', 7, { botStatus: 'building' }),
  msg('a3', 'a', 7, { botStatus: 'researching' }),
  msg('a0', 'a', 1),
  msg('c1', 'c', 3, { kind: 'fyi', status: { type: 'fyi', read: false } }),
  msg('d1', 'd', 4, { unread: true }),
];
const threads = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, title: id, createdAt: 0 }));
const state = { threads, messages, selectedThreadId: null };
const summaries = threadSummaries(messages);
// The per-row scans the sidebar used before, as the reference.
const oldLast = (id) => getThreadMessages(state, id).reduce((l, m) => (l === undefined || m.createdAt >= l.createdAt ? m : l), undefined);
const oldLastAt = (id) => messages.reduce((l, m) => (m.threadId === id && (l === undefined || m.createdAt > l) ? m.createdAt : l), undefined);
const ids = threads.map((t) => t.id);

const texts = Array.from({ length: 2600 }, (_, i) => `Fake note ${i}.\n\n1. Should item ${i} ship on day ${i % 7}?\n2. Which copy for ${i}?\n   A) Short\n   B) Long`);
const time = (fn) => {
  const t = performance.now();
  fn();
  return performance.now() - t;
};
const firstPass = time(() => texts.forEach((t) => questionItems(t)));
const secondPass = time(() => texts.forEach((t) => questionItems(t)));

const archive = 'https://example.slack.com/archives/C01FAKECHAN/p1712345678000100';
const convo = [{ text: `See ${archive}` }, { text: 'no link' }];
const draft = { thread: '1712345678.000100' };

const cases = [
  ['last message matches the old scan (ties: later one)', ids.map((id) => summaries.get(id)?.last.id), ids.map((id) => oldLast(id)?.id)],
  ['last time matches the old scan', ids.map((id) => summaries.get(id)?.last.createdAt), ids.map(oldLastAt)],
  ['empty threads have no summary', ids.map((id) => summaries.has(id)), ids.map((id) => messages.some((m) => m.threadId === id))],
  ['unread matches isThreadUnread', ids.map((id) => !!summaries.get(id)?.unreadMessages), ids.map((id) => isThreadUnread(state, id))],
  ['first render is the newest messages', [firstRenderStart(10), firstRenderStart(FIRST_RENDER), firstRenderStart(350)], [0, 0, 350 - FIRST_RENDER]],
  ['each chunk adds older messages until all are in', [nextRenderStart(350 - FIRST_RENDER), nextRenderStart(RENDER_CHUNK - 1), nextRenderStart(0)], [350 - FIRST_RENDER - RENDER_CHUNK, 0, 0]],
  ['question cache holds 2600 texts (no re-parse)', secondPass < firstPass / 5, true],
  ['draft thread link resolves the same twice (cached)', [resolveDraftThreadUrl(draft, convo), resolveDraftThreadUrl(draft, convo)], [archive, archive]],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(52)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n(question parse: first pass ${firstPass.toFixed(0)} ms, second ${secondPass.toFixed(1)} ms)`);
console.log(`${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
