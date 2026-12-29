// Run: node scripts/check-order-threads.mjs
import { keepLocalPin, orderThreads, splitPinned, threadMenuLabels } from '../renderer/src/data/orderThreads.ts';

const MIN = 60_000;
const now = 1_000 * MIN;
const thread = (id, createdAt) => ({ id, title: id, createdAt });
const ids = (threads) => threads.map((t) => t.id);
const order = (threads, decisions = {}, lastAt = {}) =>
  ids(orderThreads(threads, (id) => decisions[id] ?? 0, (id) => lastAt[id]));

const cases = [
  // The reported bug: created recently but last active 3h ago must sit below one active 34m ago.
  ['last activity beats creation time',
    order([thread('new', now - 10 * MIN), thread('old', now - 600 * MIN)], {}, { new: now - 180 * MIN, old: now - 34 * MIN }),
    ['old', 'new']],
  ['no messages falls back to createdAt',
    order([thread('empty', now - 5 * MIN), thread('busy', now - 600 * MIN)], {}, { busy: now - 34 * MIN }),
    ['empty', 'busy']],
  ['older empty thread sorts below recent activity',
    order([thread('empty', now - 90 * MIN), thread('busy', now - 600 * MIN)], {}, { busy: now - 34 * MIN }),
    ['busy', 'empty']],
  ['open decisions first, each group by activity',
    order(
      [thread('a', 1), thread('b', 2), thread('c', 3), thread('d', 4)],
      { a: 1, c: 3 },
      { a: now - 50 * MIN, b: now - 1 * MIN, c: now - 90 * MIN, d: now - 20 * MIN },
    ),
    ['a', 'c', 'b', 'd']],
  ['decision count does not outrank activity inside the group',
    order([thread('few', 1), thread('many', 1)], { few: 1, many: 5 }, { few: now, many: now - MIN }),
    ['few', 'many']],
  ['equal activity ties by id regardless of input order',
    order([thread('z', 1), thread('m', 1), thread('a', 1)], {}, { z: now, m: now, a: now }),
    ['a', 'm', 'z']],
  ['tie by id is the same for reversed input',
    order([thread('a', 1), thread('m', 1), thread('z', 1)], {}, { z: now, m: now, a: now }),
    ['a', 'm', 'z']],
  ['does not mutate the input',
    (() => { const list = [thread('x', 1), thread('y', 2)]; orderThreads(list, () => 0, () => undefined); return ids(list); })(),
    ['x', 'y']],
  ['empty list', order([]), []],
  ['pinned threads keep list order and leave the rest',
    (() => {
      const list = orderThreads(
        [{ ...thread('a', 1), pinned: true }, thread('b', 2), { ...thread('c', 3), pinned: true }, thread('d', 4)],
        (id) => (id === 'b' || id === 'c' ? 1 : 0),
        (id) => ({ a: now - 10 * MIN, b: now - MIN, c: now - 40 * MIN, d: now - 5 * MIN })[id],
      );
      const split = splitPinned(list);
      return [ids(split.pinned), ids(split.rest)];
    })(),
    [['c', 'a'], ['b', 'd']]],
  ['nothing pinned leaves the rest unchanged',
    ids(splitPinned(orderThreads([thread('a', 1), thread('b', 2)], () => 0, (id) => (id === 'b' ? 2 : 1))).rest),
    ['b', 'a']],
  ['pin menu label is last and flips when pinned',
    [threadMenuLabels(false, false), threadMenuLabels(true, true)],
    [['Mark as unread', 'Pin Conversation'], ['Mark as read', 'Unpin Conversation']]],
  ['inbox copy keeps a local pin and does not restore an unpin',
    [keepLocalPin({ ...thread('a', 1), pinned: true }, { ...thread('a', 1), title: 'renamed' }).pinned,
      'pinned' in keepLocalPin(thread('a', 1), { ...thread('a', 1), pinned: true })],
    [true, false]],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(56)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
