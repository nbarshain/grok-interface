// Run: TZ=America/New_York node scripts/check-format-thread-time.mjs
import { formatClock, formatThreadTime } from '../renderer/src/data/formatThreadTime.ts';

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
  ['60m ago, earlier today', now - 60 * 60_000, now, '14:42'],
  ['00:00 today (midnight)', at(2026, 12, 2, 0, 0), now, '00:00'],
  ['23:59 yesterday', at(2026, 12, 1, 23, 59), now, '1d'],
  ['yesterday morning', at(2026, 12, 1, 9, 15), now, '1d'],
  ['09:15 earlier today (zero-padded hour)', at(2026, 12, 2, 9, 15), now, '09:15'],
  ['13:05 earlier today (afternoon, no AM/PM)', at(2026, 12, 2, 13, 5), now, '13:05'],
  ['22:30 seen at 23:59:30', at(2026, 12, 2, 22, 30), at(2026, 12, 2, 23, 59, 30), '22:30'],
  ['2 calendar days ago', at(2026, 11, 30, 18, 0), now, '2d'],
  ['last month', at(2026, 11, 2, 12, 0), now, '30d'],
  // Midnight boundary: calendar days, not 24h blocks.
  ['23:30 vs 00:40 next day (70m)', at(2026, 12, 1, 23, 30), at(2026, 12, 2, 0, 40), '1d'],
  ['23:50 vs 00:10 next day (20m)', at(2026, 12, 1, 23, 50), at(2026, 12, 2, 0, 10), '20m'],
  ['00:05 vs 23:55 same day (~24h)', at(2026, 12, 2, 0, 5), at(2026, 12, 2, 23, 55), '00:05'],
  ['23:55 vs 00:05 two days later (24h10m)', at(2026, 11, 30, 23, 55), at(2026, 12, 2, 0, 5), '2d'],
  // DST: Mar 8 2026 is a 23h day in New York.
  ['across spring-forward', at(2026, 3, 7, 12, 0), at(2026, 3, 9, 12, 0), '2d'],
  ['across fall-back', at(2026, 10, 31, 12, 0), at(2026, 11, 2, 12, 0), '2d'],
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
for (const [name, ts, ref, expected] of cases) {
  const actual = formatThreadTime(ts, ref);
  const ok = actual === expected;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(42)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
const total = cases.length + clockCases.length;
console.log(`\n${total - failures}/${total} passed`);
process.exit(failures ? 1 : 0);
