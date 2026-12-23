// Run: TZ=America/New_York node scripts/check-format-thread-time.mjs
import { formatClock, formatDateTime, formatMentionTime, formatMessageTime, formatThreadTime, mentionTime } from '../renderer/src/data/formatThreadTime.ts';

if (process.env.TZ !== 'America/New_York') {
  console.error('Run with TZ=America/New_York so the expected clock times are deterministic.');
  process.exit(1);
}

const at = (y, mo, d, h, mi, s = 0) => new Date(y, mo - 1, d, h, mi, s).getTime();
const now = at(2026, 12, 2, 15, 42);

const cases = [
  ['0s ago', now, now, 'now'],
  ['59s ago', now - 59_000, now, 'now'],
  ['slightly in the future (clock skew)', now + 5_000, now, 'now'],
  ['60s ago', now - 60_000, now, '1m'],
  ['5m ago', now - 5 * 60_000, now, '5m'],
  ['59m59s ago', now - (59 * 60 + 59) * 1000, now, '59m'],
  ['60m ago', now - 60 * 60_000, now, '1h'],
  ['1h59m ago', now - 119 * 60_000, now, '1h'],
  ['00:00 today (15h42m)', at(2026, 12, 2, 0, 0), now, '15h'],
  ['23:59 yesterday (15h43m)', at(2026, 12, 1, 23, 59), now, '15h'],
  ['yesterday 09:15 (30h27m)', at(2026, 12, 1, 9, 15), now, '1d'],
  ['23h59m ago', now - (23 * 60 + 59) * 60_000, now, '23h'],
  ['24h ago', now - 24 * 60 * 60_000, now, '1d'],
  ['47h59m ago', now - (47 * 60 + 59) * 60_000, now, '1d'],
  ['48h ago', now - 48 * 60 * 60_000, now, '2d'],
  ['30 days ago', now - 30 * 24 * 60 * 60_000, now, '30d'],
  // Midnight does not matter, only elapsed time.
  ['23:30 viewed at 00:10 next day (40m)', at(2026, 12, 1, 23, 30), at(2026, 12, 2, 0, 10), '40m'],
  ['23:30 viewed at 00:40 next day (70m)', at(2026, 12, 1, 23, 30), at(2026, 12, 2, 0, 40), '1h'],
  ['20:00 viewed at 08:00 next day', at(2026, 12, 1, 20, 0), at(2026, 12, 2, 8, 0), '12h'],
  ['00:05 viewed at 23:55 same day', at(2026, 12, 2, 0, 5), at(2026, 12, 2, 23, 55), '23h'],
  ['23:55 viewed at 00:05 two days later', at(2026, 11, 30, 23, 55), at(2026, 12, 2, 0, 5), '1d'],
  // DST in New York: Mar 8 2026 has 23 hours, Nov 1 2026 has 25.
  ['20:00 to 08:00 across spring-forward (11h)', at(2026, 3, 7, 20, 0), at(2026, 3, 8, 8, 0), '11h'],
  ['20:00 to 08:00 across fall-back (13h)', at(2026, 10, 31, 20, 0), at(2026, 11, 1, 8, 0), '13h'],
  ['noon to noon across spring-forward (23h)', at(2026, 3, 7, 12, 0), at(2026, 3, 8, 12, 0), '23h'],
  ['noon to noon across fall-back (25h)', at(2026, 10, 31, 12, 0), at(2026, 11, 1, 12, 0), '1d'],
  ['two noons across spring-forward (47h)', at(2026, 3, 7, 12, 0), at(2026, 3, 9, 12, 0), '1d'],
  ['two noons across fall-back (49h)', at(2026, 10, 31, 12, 0), at(2026, 11, 2, 12, 0), '2d'],
];

const clockCases = [
  ['formatClock 00:00', new Date(2026, 11, 2, 0, 0), '00:00'],
  ['formatClock 09:05', new Date(2026, 11, 2, 9, 5), '09:05'],
  ['formatClock 12:00', new Date(2026, 11, 2, 12, 0), '12:00'],
  ['formatClock 23:59', new Date(2026, 11, 2, 23, 59), '23:59'],
];

let failures = 0;
for (const [name, date, expected] of clockCases) {
  const actual = formatClock(date);
  const ok = actual === expected;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(42)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
const today = new Date();
today.setHours(15, 29, 0, 0);
const todayDate = today.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const dateTimeCases = [
  ['formatDateTime: today keeps the date', formatDateTime(today.getTime()), `${todayDate}, 15:29`],
  ['formatDateTime: another day', formatDateTime(at(2026, 12, 2, 9, 5)), 'Dec 2, 09:05'],
  ['formatMessageTime ("Added"): today is just the time', formatMessageTime(today.getTime()), '15:29'],
  ['formatMentionTime: today is 12-hour local', formatMentionTime(at(2026, 12, 2, 14, 1), at(2026, 12, 2, 15, 42)), '2:01 PM'],
  ['formatMentionTime: earlier day includes the date', formatMentionTime(at(2026, 12, 21, 14, 1), at(2026, 12, 22, 9, 0)), 'Dec 21, 2:01 PM'],
  ['mentionTime: mentioned_at wins', mentionTime({ mentioned_at: '2026-12-21T19:01:00.000Z', created_at: '2026-12-20T00:00:00.000Z' }), Date.parse('2026-12-21T19:01:00.000Z')],
  ['mentionTime: omitted mentioned_at uses created_at', mentionTime({ created_at: '2026-12-20T00:00:00.000Z' }), Date.parse('2026-12-20T00:00:00.000Z')],
];
for (const [name, actual, expected] of dateTimeCases) {
  const ok = actual === expected;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(42)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
for (const [name, ts, ref, expected] of cases) {
  const actual = formatThreadTime(ts, ref);
  const ok = actual === expected;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(42)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
const total = cases.length + clockCases.length + dateTimeCases.length;
console.log(`\n${total - failures}/${total} passed`);
process.exit(failures ? 1 : 0);
