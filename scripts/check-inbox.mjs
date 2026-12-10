// Run: node scripts/check-inbox.mjs
import { createRequire } from 'node:module';

const { replyTitle, validateReply } = createRequire(import.meta.url)('../electron/inbox.js');

const reply = (extra = {}) => ({ id: 'fake-r1', thread_id: 't1', kind: 'chat', text: 'Fake text.', created_at: '2026-12-10T04:00:00Z', ...extra });
const custom = { title: 'My custom name', named: true };
const fresh = { title: 'New discussion' };

const cases = [
  ['valid reply passes', validateReply(reply()), null],
  ['rename: true / false are valid', [validateReply(reply({ rename: true, title: 'X' })), validateReply(reply({ rename: false }))], [null, null]],
  ['rename must be a boolean', [validateReply(reply({ rename: 'yes' })), validateReply(reply({ rename: 1 }))], ['rename must be a boolean', 'rename must be a boolean']],
  ['title must still be a string', validateReply(reply({ title: 5 })), 'title must be a string'],
  ['no rename: a name Noah set is kept', replyTitle(custom, { title: 'Fake renamed thread' }), null],
  ['no rename: a non-default name is kept even if not named', replyTitle({ title: 'Earlier auto title' }, { title: 'Fake renamed thread' }), null],
  ['no rename: a default name takes the title', [replyTitle(fresh, { title: 'Fake topic' }), replyTitle({ title: 'New thread' }, { title: 'Fake topic' })], ['Fake topic', 'Fake topic']],
  ['rename: false behaves like no rename', replyTitle(custom, { title: 'Fake renamed thread', rename: false }), null],
  ['rename: true replaces a name Noah set', replyTitle(custom, { title: 'Fake renamed thread', rename: true }), 'Fake renamed thread'],
  ['rename: true replaces any name, trimmed', replyTitle({ title: 'Earlier auto title' }, { title: '  Fake renamed thread ', rename: true }), 'Fake renamed thread'],
  ['rename: true without a usable title does nothing', [replyTitle(custom, { rename: true }), replyTitle(custom, { title: '   ', rename: true })], [null, null]],
  ['rename: true to the same name is no change', replyTitle(custom, { title: 'My custom name', rename: true }), null],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(56)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
