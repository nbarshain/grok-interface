// Run: node scripts/check-backup.mjs
import { createRequire } from 'node:module';

const { BACKUP_EVERY_MS, backupPayload, createBackup } = createRequire(import.meta.url)('../electron/backup.js');
const { SYNC_RETRY_MS } = createRequire(import.meta.url)('../electron/sync.js');

const start = Date.parse('2026-12-10T12:00:00Z');
const hour = 60 * 60 * 1000;
const todos = { updated_at: '2026-12-10T11:00:00Z', items: [{ id: 'fake-todo-1', title: 'Fake: sample' }], received: [] };
const flush = () => new Promise((r) => setTimeout(r, 0));

const setup = (lastAt, online = true) => {
  const s = { clock: start, lastAt, online, sent: [], timers: [], logs: [] };
  s.backup = createBackup({
    send: async (p) => (s.sent.push(p), { ok: s.online }),
    getTodos: () => todos,
    getLastAt: () => s.lastAt,
    setLastAt: (at) => (s.lastAt = at),
    now: () => s.clock,
    schedule: (run, ms) => s.timers.push({ run, ms }),
    log: (l) => s.logs.push(l),
  });
  s.fire = async () => {
    const t = s.timers.shift();
    s.clock += t.ms;
    t.run();
    await flush();
  };
  return s;
};

const never = setup(0);
const neverSent = never.backup.check();
await flush();

const recent = setup(start - 2 * hour);
const recentSent = recent.backup.check();

const due = setup(start - BACKUP_EVERY_MS);
due.backup.check();
await flush();
due.clock += hour;
const hourLater = due.backup.check();
due.clock = start + BACKUP_EVERY_MS;
const dayLater = due.backup.check();
await flush();

const offline = setup(0, false);
offline.backup.check();
await flush();
const whileRetrying = offline.backup.check();
await offline.fire();
const delays = [SYNC_RETRY_MS[0]];
offline.online = true;
await offline.fire();
delays.push(SYNC_RETRY_MS[1]);

const gaveUp = setup(0, false);
gaveUp.backup.check();
await flush();
while (gaveUp.timers.length) await gaveUp.fire();
const sentBeforeCheck = gaveUp.sent.length;
const afterGiveUp = gaveUp.backup.check();

const cases = [
  ['payload: quick and took_over_10 go along with the items', backupPayload({ items: [{ id: 'fake-q', quick: true, took_over_10: null }] }, start).todos.items[0], { id: 'fake-q', quick: true, took_over_10: null }],
  ['payload: type, ISO created_at, todos.json as is', backupPayload(todos, start), { type: 'todo-backup', created_at: '2026-12-10T12:00:00.000Z', todos }],
  ['never backed up: sends on launch and records the time', [neverSent, never.sent.length, never.lastAt], [true, 1, start]],
  ['backed up 2 h ago: skipped, nothing sent', [recentSent, recent.sent.length, recent.logs], [false, 0, ['skipped (last one 120 min ago)']]],
  ['exactly 24 h old: sends', due.sent.length >= 1 && due.sent[0].created_at === new Date(start).toISOString(), true],
  ['hourly check right after: skipped; 24 h later: sends', [hourLater, dayLater, due.sent.length, due.lastAt], [false, true, 2, start + BACKUP_EVERY_MS]],
  ['failure: no time recorded, a check meanwhile is skipped', [whileRetrying, offline.logs[0]], [false, 'skipped (one in flight)']],
  ['failure: retries with sync backoff, success records that time', [delays, offline.sent.length, offline.lastAt], [[30_000, 60_000], 3, start + 90_000]],
  ['retries exhausted: stops, next check tries again', [sentBeforeCheck, gaveUp.lastAt, afterGiveUp], [SYNC_RETRY_MS.length + 1, 0, true]],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(60)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
