// Run: node scripts/check-file-existence.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { BATCH_MS, RECHECK_MS, createFileExistence } from '../renderer/src/data/fileExistence.ts';
import { FILE_WAIT_MS, createFileWaits } from '../renderer/src/data/fileWaits.ts';

const { filesExist } = createRequire(import.meta.url)('../electron/diffTargets.js');

// A fake home: a ticket rewrite with and without its backup, one deleted (the backup alone doesn't count), a PR body
// with and without its backup, and a new ticket.
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'check-file-existence-'));
const proposed = path.join(home, 'rows', 'grok', 'tickets', 'proposed-versions');
const backups = path.join(home, 'rows', 'grok', 'tickets', 'backups');
fs.mkdirSync(proposed, { recursive: true });
fs.mkdirSync(backups, { recursive: true });
const prProposed = path.join(home, 'rows', 'grok', 'pr-descriptions', 'proposed-versions');
const prBackups = path.join(home, 'rows', 'grok', 'pr-descriptions', 'backups');
fs.mkdirSync(prProposed, { recursive: true });
fs.mkdirSync(prBackups, { recursive: true });
for (const [dir, name] of [
  [proposed, 'ticket-1001-proposed-rewrite.md'],
  [proposed, 'ticket-1003-proposed-rewrite.md'],
  [backups, 'ticket-1002-current.md'],
  [backups, 'ticket-1003-current.md'],
  [prProposed, 'pr-11-body-proposed.md'],
  [prProposed, 'pr-12-body-proposed.md'],
  [prBackups, 'pr-12-body-current.md'],
  [proposed, 'ticket-ab1-new.md'],
]) fs.writeFileSync(path.join(dir, name), '# Fake\n');
const onDisk = await filesExist(
  ['ticket-1001-proposed-rewrite.md', 'ticket-1002-proposed-rewrite.md', 'https://example.com/a.md', '/etc/passwd', '../ticket-1-new.md', 7],
  home,
);
const diffs = await filesExist(
  ['ticket-1001-proposed-rewrite.md', 'ticket-1003-proposed-rewrite.md', 'pr-11-body-proposed.md', 'pr-12-body-proposed.md', 'ticket-ab1-new.md', 'pr-13-body-proposed.md'],
  home,
);
const notArray = await filesExist('ticket-1001-proposed-rewrite.md', home);
fs.rmSync(home, { recursive: true, force: true });

// Fake clock, timers and lookup, so batching and staleness are deterministic.
let clock = 0;
const timers = [];
const runTimers = async () => {
  while (timers.length) timers.shift()();
  await new Promise((r) => setTimeout(r, 0));
};
const calls = [];
let disk = { 'a.md': true, 'b.md': false };
let fail = false;
const fx = createFileExistence(
  async (names) => {
    calls.push([...names]);
    if (fail) throw new Error('no ipc');
    return Object.fromEntries(names.filter((n) => n in disk).map((n) => [n, disk[n]]));
  },
  () => clock,
  (run, ms) => timers.push(() => (ms === BATCH_MS ? run() : null)),
);
let notified = 0;
fx.subscribe(() => notified++);

const unmountA = fx.mount('a.md');
fx.mount('b.md');
fx.request('a.md');
fx.request('b.md');
fx.request('a.md');
const pending = [fx.exists('a.md'), fx.exists('b.md'), calls.length];
await runTimers();
const firstBatch = [calls.length, calls[0], fx.exists('a.md'), fx.exists('b.md'), notified];

clock = RECHECK_MS - 1;
fx.request('a.md');
fx.onFocus();
await runTimers();
const fresh = calls.length;

disk = { 'a.md': false, 'b.md': false };
await fx.recheck('a.md');
const clicked = [calls.length, calls.at(-1), fx.exists('a.md'), timers.length];

clock = 2 * RECHECK_MS;
unmountA();
fx.onFocus();
await runTimers();
const focus = calls.at(-1);

const before = notified;
clock = 4 * RECHECK_MS;
fx.request('b.md');
await runTimers();
const unchanged = notified - before;

fail = true;
clock = 6 * RECHECK_MS;
fx.request('b.md');
fx.request('c.md');
await runTimers();
const failed = [fx.exists('b.md'), fx.exists('c.md')];
const callsAfterFail = calls.length;
fx.request('c.md');
await runTimers();
const failRetry = calls.length - callsAfterFail;

let waitClock = 0;
const waits = createFileWaits(() => waitClock);
waits.add('ticket-1-proposed-rewrite.md', 't1');
waits.add('pr-2-body-proposed.md', 't2');
const otherThread = waits.due(['t3']);
const ownThread = waits.due(['t1', 't1']);
waits.done('ticket-1-proposed-rewrite.md');
const afterDone = waits.due(['t1']);
waitClock = FILE_WAIT_MS - 1;
const stillWaiting = waits.due(['t2']).length;
waitClock = FILE_WAIT_MS;
const expired = waits.due(['t2']).length;

const cases = [
  ['waits: a reply elsewhere looks for nothing', otherThread, []],
  ['waits: a reply in the thread looks once per file', ownThread, [{ fileName: 'ticket-1-proposed-rewrite.md', threadId: 't1' }]],
  ['waits: an opened file is not looked for again', afterDone, []],
  ['waits: kept for 15 minutes, then dropped', [stillWaiting, expired], [1, 0]],
  ['disk: present proposed file exists', onDisk['ticket-1001-proposed-rewrite.md'] !== 'missing', true],
  ['disk: deleted proposed file is missing (backup alone)', onDisk['ticket-1002-proposed-rewrite.md'], 'missing'],
  ['diff: ticket rewrites always, PR bodies only with a backup, new tickets never', diffs, {
    'ticket-1001-proposed-rewrite.md': 'diff',
    'ticket-1003-proposed-rewrite.md': 'diff',
    'pr-11-body-proposed.md': 'file',
    'pr-12-body-proposed.md': 'diff',
    'ticket-ab1-new.md': 'file',
    'pr-13-body-proposed.md': 'missing',
  }],
  ['disk: URLs, raw paths and junk are never checked', Object.keys(onDisk).length, 2],
  ['disk: a non-array asks nothing', notArray, {}],
  ['pending: unknown, not missing, before the answer', pending, [null, null, 0]],
  ['batch: one lookup, deduped, answers both', firstBatch, [1, ['a.md', 'b.md'], true, false, 1]],
  ['fresh: no re-check on render or focus within 60s', fresh, 1],
  ['click: re-checks now even when fresh', clicked, [2, ['a.md'], false, 0]],
  ['focus: re-checks only stale links still on screen', focus, ['b.md']],
  ['unchanged answer re-renders nothing', unchanged, 0],
  ['failed lookup stays unknown (normal color)', failed, [null, null]],
  ['failed lookup waits 60s before asking again', failRetry, 0],
];

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = same(actual === undefined ? null : actual, expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(54)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
