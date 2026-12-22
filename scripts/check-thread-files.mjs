// Run: node scripts/check-thread-files.mjs
import { createRequire } from 'node:module';
import { threadFiles, ticketStatus, ticketUnfinished, unfinishedTicketCount, withFileStatus, withInboxFileStatuses } from '../renderer/src/data/threadFiles.ts';

const { mergeFileStatuses, validateReply } = createRequire(import.meta.url)('../electron/inbox.js');

const texts = [
  'Fake plan at ~/rows/grok/feature-plans/fake-offsite.md and ticket-1111-proposed-rewrite.md.',
  'Also ticket-fake-widget-new.md, `pr-2222-body-proposed.md`, and the bare fake-notes.md and fake-gone.html.',
  'Again ticket-1111-proposed-rewrite.md and ~/rows/grok/feature-plans/fake-offsite.md; a path ~/docs/fake-other.md is no plan.',
];
const onDisk = { 'feature-plans/fake-notes.md': 'file', 'feature-plans/fake-gone.html': 'missing' };
const exists = (f) => onDisk[f];
const msgs = (list) => list.map((text) => ({ text }));
const files = threadFiles(null, msgs(texts), exists);
const unknownYet = threadFiles(null, msgs(texts), () => undefined);
const forked = threadFiles({ forkedFrom: { threadId: 't0', title: 'Fake original', messages: msgs(['Original: ticket-8888-proposed-rewrite.md and ~/rows/grok/feature-plans/fake-old-plan.md']) }, fileStatuses: { 'ticket-fake-forked-new.md': { status: 'ready' } } }, msgs(['Fork: pr-2222-body-proposed.md']), exists);
const ordered = threadFiles(
  {
    fileStatuses: {
      'ticket-0001-proposed-rewrite.md': { status: 'filed', updatedAt: 10 },
      'ticket-old-status-new.md': { status: 'ready', updatedAt: 5 },
      'ticket-recent-status-new.md': { status: 'waiting', updatedAt: 20 },
      'ticket-no-time-new.md': { status: 'dropped' },
    },
  },
  msgs([
    'Oldest: ticket-0001-proposed-rewrite.md, ticket-0002-proposed-rewrite.md, ~/rows/grok/feature-plans/fake-a.md',
    'Middle: ticket-0003-proposed-rewrite.md then ticket-0004-proposed-rewrite.md; plan ~/rows/grok/feature-plans/fake-b.md',
    'Newest: back to ticket-0002-proposed-rewrite.md and ~/rows/grok/feature-plans/fake-a.md',
  ]),
  exists,
);
const withSaved = threadFiles({ fileStatuses: { 'ticket-3333-proposed-rewrite.md': { status: 'filed' }, 'ticket-1111-proposed-rewrite.md': { status: 'ready' }, 'notes.txt': { status: 'ready' } } }, msgs(texts), exists);

const thread = { id: 't1', title: 'Fake thread', createdAt: 1 };
const now = 1_800_000_000_000;
const inbox = mergeFileStatuses(
  { 'ticket-be-fake-new.md': { status: 'waiting', linearKey: 'ROWS-9999', updatedAt: 1 } },
  [
    { file: '~/rows/grok/tickets/proposed-versions/ticket-be-fake-new.md', status: 'filed' },
    { file: 'ticket-4444-proposed-rewrite.md', status: 'ready', linear_key: 'rows-4444' },
    { file: '~/rows/grok/feature-plans/fake-offsite.md', status: 'waiting' },
    { file: 'pr-5555-body-proposed.md', status: 'dropped', linear_key: 'not a key' },
    { file: 'ticket-6666-proposed-rewrite.md', status: 'shipped' },
    { file: '../../etc/passwd', status: 'ready' },
    { file: 'random.md', status: 'ready' },
    { status: 'ready' },
    'ticket-7777-proposed-rewrite.md',
    null,
  ],
  now,
);
const overridden = withFileStatus({ ...thread, fileStatuses: inbox.fileStatuses }, 'ticket-be-fake-new.md', 'dropped', now + 5);
const reloaded = JSON.parse(JSON.stringify(overridden));
const laterInbox = mergeFileStatuses(reloaded.fileStatuses, [{ file: 'ticket-be-fake-new.md', status: 'ready' }], now + 10);

const cases = [
  ['plans: full path and bare name on disk, once each, newest first (the last message re-mentions the offsite plan); missing or folder-prefixed bare names left out', files.plans, ['feature-plans/fake-offsite.md', 'feature-plans/fake-notes.md']],
  ['tickets: rewrites, new tickets and PR bodies, once each, newest first', files.tickets, ['ticket-1111-proposed-rewrite.md', 'ticket-fake-widget-new.md', 'pr-2222-body-proposed.md']],
  ['bare plan names not yet checked are hidden and listed to check', [unknownYet.plans, unknownYet.unchecked], [['feature-plans/fake-offsite.md'], ['feature-plans/fake-notes.md', 'feature-plans/fake-gone.html']]],
  ['newest message first, a message keeps its own order, a re-mentioned file moves up to its latest mention', [ordered.plans, ordered.tickets.slice(0, 4)], [['feature-plans/fake-a.md', 'feature-plans/fake-b.md'], ['ticket-0002-proposed-rewrite.md', 'ticket-0003-proposed-rewrite.md', 'ticket-0004-proposed-rewrite.md', 'ticket-0001-proposed-rewrite.md']]],
  ['status-only files come after mentioned ones, latest status first, no time last; a mentioned file keeps its mention spot', ordered.tickets.slice(4), ['ticket-recent-status-new.md', 'ticket-old-status-new.md', 'ticket-no-time-new.md']],
  ['saved statuses add files the texts miss; non-file keys ignored', withSaved.tickets, ['ticket-1111-proposed-rewrite.md', 'ticket-fake-widget-new.md', 'pr-2222-body-proposed.md', 'ticket-3333-proposed-rewrite.md']],
  ['a fork lists only its own messages\' files and its own saved statuses, not the copied history\'s', [forked.plans, forked.tickets], [[], ['pr-2222-body-proposed.md', 'ticket-fake-forked-new.md']]],
  ['a thread with no files has none', threadFiles(null, msgs(['Fake text, no files. notes.txt']), exists), { plans: [], tickets: [], unchecked: [] }],
  ['default status is draft; saved one wins', [ticketStatus(undefined, 'ticket-1111-proposed-rewrite.md'), ticketStatus({ 'ticket-1111-proposed-rewrite.md': { status: 'ready' } }, 'ticket-1111-proposed-rewrite.md')], ['draft', 'ready']],
  ['inbox: folders dropped, statuses set, linear_key kept when omitted, uppercased, bad key ignored', inbox.fileStatuses, {
    'ticket-be-fake-new.md': { status: 'filed', linearKey: 'ROWS-9999', updatedAt: now },
    'ticket-4444-proposed-rewrite.md': { status: 'ready', linearKey: 'ROWS-4444', updatedAt: now },
    'feature-plans/fake-offsite.md': { status: 'waiting', updatedAt: now },
    'pr-5555-body-proposed.md': { status: 'dropped', updatedAt: now },
  }],
  ['inbox: unknown status, bad names, wrong shapes skipped and counted', [inbox.changed.length, inbox.ignored], [4, 6]],
  ['inbox: file_statuses not an array is ignored; none means no change', [mergeFileStatuses({ a: 1 }, 'nope', now), mergeFileStatuses(undefined, undefined, now)], [{ fileStatuses: { a: 1 }, changed: [], ignored: 1 }, { fileStatuses: {}, changed: [], ignored: 0 }]],
  ['inbox: malformed file_statuses never rejects the reply', validateReply({ id: 'fake-r1', thread_id: 't1', kind: 'fyi', text: 'Fake.', created_at: '2026-12-10T04:00:00Z', file_statuses: 'garbage' }), null],
  ['manual override keeps the Linear key and survives a store round trip', reloaded.fileStatuses['ticket-be-fake-new.md'], { status: 'dropped', linearKey: 'ROWS-9999', updatedAt: now + 5 }],
  ['manual override leaves other files and the thread alone', [reloaded.title, reloaded.fileStatuses['ticket-4444-proposed-rewrite.md'].status, thread.fileStatuses], ['Fake thread', 'ready', undefined]],
  ['a later inbox status overrides the manual one, key kept', laterInbox.fileStatuses['ticket-be-fake-new.md'], { status: 'ready', linearKey: 'ROWS-9999', updatedAt: now + 10 }],
  ['renderer applies main\'s merged statuses to their thread only', withInboxFileStatuses([thread, { ...thread, id: 't2' }], { t2: { 'ticket-1-new.md': { status: 'ready' } } }).map((t) => t.fileStatuses), [undefined, { 'ticket-1-new.md': { status: 'ready' } }]],
  ['unfinished: Draft, Waiting, Ready and no status count; Filed and Dropped do not', ['draft', 'waiting', 'ready', 'filed', 'dropped'].map(ticketUnfinished), [true, true, true, false, false]],
  ['unfinished count: tickets only, default Draft, plans and notes ignored', unfinishedTicketCount(
    { fileStatuses: { 'ticket-fake-ready-new.md': { status: 'ready' }, 'ticket-fake-filed-new.md': { status: 'filed' }, 'pr-fake-drop-body-proposed.md': { status: 'dropped' }, 'feature-plans/fake-plan.md': { status: 'draft' } } },
    msgs(['See ticket-fake-draft-new.md, ticket-fake-ready-new.md, ticket-fake-filed-new.md, pr-fake-drop-body-proposed.md, ~/rows/grok/feature-plans/fake-plan.md and notes.md.']),
  ), 2],
  ['unfinished count is 0 when every ticket is Filed or Dropped', unfinishedTicketCount(
    { fileStatuses: { 'ticket-fake-a-new.md': { status: 'filed' }, 'ticket-fake-b-new.md': { status: 'dropped' } } },
    msgs(['ticket-fake-a-new.md and ticket-fake-b-new.md']),
  ), 0],
  ['unfinished count is the See files and sidebar blue-pill number; it does not put a ticket-only thread in Needs attention', unfinishedTicketCount(
    { fileStatuses: { 'ticket-fake-wait-new.md': { status: 'waiting' }, 'ticket-fake-ready-new.md': { status: 'ready' } } },
    msgs(['Fake: ticket-fake-wait-new.md and ticket-fake-ready-new.md. Ship the fake change?']),
  ), 2],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(100)} → ${JSON.stringify(actual).slice(0, 100)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
