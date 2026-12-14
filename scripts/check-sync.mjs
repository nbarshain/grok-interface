// Run: node scripts/check-sync.mjs
import { createRequire } from 'node:module';

const { SYNC_NO_REPLY_MS, SYNC_RETRY_MS, SYNC_THROTTLE_MS, SYNC_WINDOW_MS, createSyncer, syncPayload } = createRequire(import.meta.url)('../electron/sync.js');

const now = Date.parse('2026-12-09T12:00:00Z');
const day = 24 * 60 * 60 * 1000;
const messages = [
  { id: 'fake-reply-1', author: 'bot', createdAt: now - 1 * day },
  { id: 'fake-reply-old', author: 'bot', createdAt: now - 15 * day },
  { id: 'm-me-1', author: 'me', createdAt: now - 1 * day },
  { id: 'fake-reply-2', author: 'bot', createdAt: now - 13 * day },
];
const payload = syncPayload(messages, 'launch', now);

let clock = now;
const timers = [];
const sent = [];
let online = false;
const flush = () => new Promise((r) => setTimeout(r, 0));
const syncer = createSyncer({
  send: async (p) => (sent.push(p), { ok: online }),
  getMessages: () => messages,
  now: () => clock,
  schedule: (run, ms) => {
    const t = { run, ms, cancelled: false };
    timers.push(t);
    return t;
  },
  cancel: (t) => (t.cancelled = true),
});
const fire = async () => {
  const t = timers.shift();
  if (!t.cancelled) {
    clock += t.ms;
    t.run();
  }
  await flush();
};

const launch = syncer.request('launch');
await flush();
const retryDelays = [];
for (let i = 0; i < SYNC_RETRY_MS.length; i++) {
  retryDelays.push(timers[0].ms);
  await fire();
}
const afterGivingUp = [sent.length, timers.length];

clock += SYNC_THROTTLE_MS;
online = true;
const resume1 = syncer.request('resume');
await flush();
clock += SYNC_THROTTLE_MS - 1;
const resume2 = syncer.request('resume');
clock += 1;
const resume3 = syncer.request('resume');
await flush();

online = false;
clock += SYNC_THROTTLE_MS;
syncer.request('resume');
await flush();
const pendingRetry = timers.at(-1);
clock += SYNC_THROTTLE_MS;
online = true;
syncer.request('resume');
await flush();

// No-reply checks and the in-flight guard, on a fresh syncer with its own fake clock.
const nr = { clock: now, timers: [], sent: [], logs: [], hold: null };
const nrSyncer = createSyncer({
  send: (p) => (nr.sent.push(p.reason), nr.hold ? nr.hold : Promise.resolve({ ok: true })),
  getMessages: () => [],
  now: () => nr.clock,
  schedule: (run, ms) => { const t = { run, ms, at: nr.clock + ms, cancelled: false }; nr.timers.push(t); return t; },
  cancel: (t) => (t.cancelled = true),
  log: (line) => nr.logs.push(line),
});
const advance = async (ms) => {
  nr.clock += ms;
  for (const t of nr.timers.filter((t) => !t.cancelled && !t.done && t.at <= nr.clock)) { t.done = true; t.run(); }
  await flush();
};
nrSyncer.request('launch');
await flush();
nr.clock += 1000;
nrSyncer.messageSent('thread-a');
nrSyncer.messageSent('thread-b');
const noReplyMs = nr.timers[0].ms;
await advance(60_000);
nrSyncer.replyArrived('thread-b');
await advance(SYNC_NO_REPLY_MS);
const afterNoReply = [...nr.sent];
nr.clock += SYNC_THROTTLE_MS;
nrSyncer.messageSent('thread-a');
await advance(30_000);
nrSyncer.request('timer');
await flush();
await advance(SYNC_NO_REPLY_MS);
const noReplyAfterNewerSync = [...nr.sent];
nr.clock += SYNC_THROTTLE_MS;
let release;
nr.hold = new Promise((r) => (release = r));
nrSyncer.request('timer');
nr.clock += SYNC_THROTTLE_MS;
const whileInFlight = nrSyncer.request('timer');
release({ ok: true });
nr.hold = null;
await flush();

const cases = [
  ['no-reply: waits 3 min per sent message', noReplyMs, SYNC_NO_REPLY_MS],
  ['no-reply: fires inside the throttle (last sync was before the send); a reply cancels its thread', afterNoReply, ['launch', 'no-reply']],
  ['no-reply: skipped when a sync already ran after the send', noReplyAfterNewerSync, ['launch', 'no-reply', 'timer']],
  ['a sync never starts while one is in flight', [whileInFlight, nr.sent.slice(-1)[0]], [false, 'timer']],
  ['skips and cancellations are logged', nr.logs.filter((l) => /cancelled|skipped/.test(l)), ['reply in thread-b, no-reply check cancelled', 'no-reply skipped (throttled)', 'timer skipped (one in flight)']],
  ['payload fields', Object.keys(payload), ['type', 'reason', 'since', 'knownReplyIds', 'knownTodoIds', 'knownFollowupIds']],
  ['payload: knownTodoIds are bot to-dos received in the last 14 days', syncPayload([], 'timer', now, [{ id: 'fake-todo-1', at: new Date(now - day).toISOString() }, { id: 'fake-todo-old', at: new Date(now - 20 * day).toISOString() }]).knownTodoIds, ['fake-todo-1']],
  ['payload: knownTodoIds empty without to-dos', payload.knownTodoIds, []],
  ['payload: type and reason', [payload.type, payload.reason], ['sync', 'launch']],
  ['payload: since is 14 days ago', payload.since, new Date(now - SYNC_WINDOW_MS).toISOString()],
  ['payload: only bot replies from the last 14 days', payload.knownReplyIds, ['fake-reply-1', 'fake-reply-2']],
  ['launch sends at once', launch, true],
  ['offline: retries after 30s, 1m, 2m, 4m', retryDelays, [30000, 60000, 120000, 240000]],
  ['then gives up until the next trigger', afterGivingUp, [5, 0]],
  ['resume after 5 min sends; within 5 min is throttled', [resume1, resume2, resume3], [true, false, true]],
  ['a new sync replaces a pending retry', pendingRetry.cancelled, true],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(52)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
