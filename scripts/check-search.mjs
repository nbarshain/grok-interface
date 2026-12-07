// Run: node scripts/check-search.mjs
import { SEARCH_LIMIT, searchMessages } from '../renderer/src/data/search.ts';

const msg = (id, threadId, text, createdAt) => ({ id, threadId, author: 'bot', kind: 'chat', text, createdAt, status: { type: 'chat' } });
const threads = [{ id: 'ta', title: 'Widget export', createdAt: 1 }, { id: 'tb', title: 'Sample tickets', createdAt: 1 }];
const messages = [
  msg('a1', 'ta', 'The CSV Widget export ships Friday.', 10),
  msg('a2', 'ta', 'Nothing here.', 20),
  msg('b1', 'tb', 'See ROWS-4661 for the fake ticket.', 30),
  msg('b2', 'tb', 'ROWS-46610 and XROWS-4661 are different tickets.', 40),
  msg('b3', 'tb', 'Widgets again, newest.', 50),
  msg('o1', 'gone', 'widget in a deleted thread', 60),
];
const ids = (r) => r.groups.flatMap((g) => g.hits.map((h) => h.messageId));
const r = searchMessages('WIDGET', messages, threads);
const long = msg('l1', 'ta', `${'lorem ipsum '.repeat(10)}needle${' dolor sit'.repeat(12)}`, 5);
const snip = searchMessages('needle', [long], threads).groups[0].hits[0].snippet;

// Synthetic data at the expected scale: 160 threads, 22 messages each.
const words = ['widget', 'export', 'sample', 'fake', 'invoice', 'deploy', 'review', 'draft', 'ticket', 'schedule', 'Friday', 'demo'];
const bigThreads = Array.from({ length: 160 }, (_, t) => ({ id: `t${t}`, title: `Sample thread ${t}`, createdAt: t }));
let seed = 7;
const rand = (n) => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), seed % n);
const sentence = (len) => Array.from({ length: len }, () => words[rand(words.length)]).join(' ');
let big = bigThreads.flatMap((t, ti) =>
  Array.from({ length: 22 }, (_, i) => msg(`m${ti}-${i}`, t.id, `${sentence(20 + rand(60))}${i === 3 && ti % 40 === 0 ? ` ROWS-${4600 + ti}` : ''}.`, ti * 100 + i)),
);
const time = (fn, runs = 1) => {
  const start = performance.now();
  for (let i = 0; i < runs; i++) fn();
  return (performance.now() - start) / runs;
};
let lowerCalls = 0;
const toLower = String.prototype.toLowerCase;
String.prototype.toLowerCase = function () { lowerCalls++; return toLower.call(this); };
const cold = time(() => searchMessages('invoice deploy', big, bigThreads));
const coldCalls = lowerCalls;
lowerCalls = 0;
const warmQueries = ['w', 'wi', 'wid', 'widg', 'widget', 'widget e', 'widget ex', 'ROWS-4640', 'no such text anywhere'];
const warm = time(() => warmQueries.forEach((q) => searchMessages(q, big, bigThreads)), 20) / warmQueries.length;
const warmCalls = lowerCalls;
big = big.map((m) => (m.threadId === 't5' ? { ...m, text: `${m.text} edited` } : m));
lowerCalls = 0;
const changed = time(() => searchMessages('edited', big, bigThreads));
const changedCalls = lowerCalls;
String.prototype.toLowerCase = toLower;
const idHits = ids(searchMessages('ROWS-4640', big, bigThreads));

const cases = [
  ['case-insensitive substring, newest first', ids(r), ['b3', 'a1']],
  ['grouped by thread, in order of newest hit', r.groups.map((g) => g.title), ['Sample tickets', 'Widget export']],
  ['snippet splits out the match as written', r.groups[1].hits[0].snippet, { before: 'The CSV ', match: 'Widget', after: ' export ships Friday.' }],
  ['ticket ID matches exactly, not longer IDs or prefixes', ids(searchMessages('rows-4661', messages, threads)), ['b1']],
  ['a partial ID is not a near-miss match', ids(searchMessages('ROWS-466', messages, threads)), []],
  ['messages in deleted threads are skipped', ids(searchMessages('deleted', messages, threads)), []],
  ['blank query finds nothing', searchMessages('   ', messages, threads).groups, []],
  ['long message: short snippet around the match', [snip.before.startsWith('…'), snip.match, snip.after.endsWith('…'), (snip.before + snip.match + snip.after).length < 120], [true, 'needle', true, true]],
  [`capped at ${SEARCH_LIMIT}, flagged as truncated`, (() => { const x = searchMessages('widget', big, bigThreads); return [ids(x).length, x.truncated]; })(), [SEARCH_LIMIT, true]],
  ['synthetic set size', [bigThreads.length, big.length], [160, 3520]],
  ['synthetic: ID query finds only that ticket', idHits, ['m40-3']],
  ['cache: first search lowercases each message once', coldCalls, big.length + 1],
  ['cache: later searches lowercase only the query', warmCalls, 20 * warmQueries.length],
  ['cache: a changed thread re-lowercases only its messages', changedCalls, 22 + 1],
];

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = same(actual, expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(56)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\ntiming over ${big.length} messages in ${bigThreads.length} threads: first search ${cold.toFixed(2)} ms, later searches ${warm.toFixed(2)} ms each (avg of ${20 * warmQueries.length}), after one thread changed ${changed.toFixed(2)} ms`);
console.log(`${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
