// Run: TZ=America/New_York node scripts/check-format-thread-time.mjs
import { formatThreadTime } from '../renderer/src/data/formatThreadTime.ts';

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
  ['60m ago, earlier today', now - 60 * 60_000, now, '2:42 PM'],
  ['12:00 AM today', at(2026, 12, 2, 0, 0), now, '12:00 AM'],
  ['11:59 PM yesterday', at(2026, 12, 1, 23, 59), now, '1d'],
  ['yesterday morning', at(2026, 12, 1, 9, 15), now, '1d'],
  ['2 calendar days ago', at(2026, 11, 30, 18, 0), now, '2d'],
  ['last month', at(2026, 11, 2, 12, 0), now, '30d'],
  // Midnight boundary: calendar days, not 24h blocks.
  ['23:30 vs 00:40 next day (70m)', at(2026, 12, 1, 23, 30), at(2026, 12, 2, 0, 40), '1d'],
  ['23:50 vs 00:10 next day (20m)', at(2026, 12, 1, 23, 50), at(2026, 12, 2, 0, 10), '20m'],
  ['00:05 vs 23:55 same day (~24h)', at(2026, 12, 2, 0, 5), at(2026, 12, 2, 23, 55), '12:05 AM'],
  ['23:55 vs 00:05 two days later (24h10m)', at(2026, 11, 30, 23, 55), at(2026, 12, 2, 0, 5), '2d'],
  // DST: Mar 8 2026 is a 23h day in New York.
  ['across spring-forward', at(2026, 3, 7, 12, 0), at(2026, 3, 9, 12, 0), '2d'],
  ['across fall-back', at(2026, 10, 31, 12, 0), at(2026, 11, 2, 12, 0), '2d'],
];

let failures = 0;
for (const [name, ts, ref, expected] of cases) {
  const actual = formatThreadTime(ts, ref);
  const ok = actual === expected;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(42)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
