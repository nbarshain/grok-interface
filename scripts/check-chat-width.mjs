// Run: node scripts/check-chat-width.mjs
import { readFileSync } from 'node:fs';
import { CHAT_WIDTH, clampChatWidth, parseChatWidth } from '../renderer/src/data/chatWidth.ts';

const css = readFileSync(new URL('../renderer/src/App.css', import.meta.url), 'utf8');
const chatWidthSource = readFileSync(new URL('../renderer/src/data/chatWidth.ts', import.meta.url), 'utf8');

const cases = [
  ['nothing saved gives the default', parseChatWidth(null), 70],
  ['empty string gives the default', parseChatWidth('  '), 70],
  ['saved value kept', parseChatWidth('50'), 50],
  ['saved bounds kept', [parseChatWidth('20'), parseChatWidth('100')], [20, 100]],
  ['old minimum still valid', parseChatWidth('40'), 40],
  ['below range clamps to min', parseChatWidth('10'), 20],
  ['above range clamps to max', parseChatWidth('250'), 100],
  ['negative clamps to min', parseChatWidth('-5'), 20],
  ['snaps to the 5% step', [parseChatWidth('62'), parseChatWidth('63'), parseChatWidth('87.4')], [60, 65, 85]],
  ['non-numeric gives the default', [parseChatWidth('wide'), parseChatWidth('50%'), parseChatWidth('NaN')], [70, 70, 70]],
  ['Infinity gives the default', clampChatWidth(Infinity), 70],
  ['default is in range and on a step', CHAT_WIDTH.default >= CHAT_WIDTH.min && CHAT_WIDTH.default <= CHAT_WIDTH.max && CHAT_WIDTH.default % CHAT_WIDTH.step === 0, true],
  ['column floor is 320px in App.css', css.includes('max(var(--chat-width), 320px)'), true],
  ['default matches :root in App.css', css.includes(`--chat-pct: ${CHAT_WIDTH.default};`), true],
  ['width is a percent of the screen', css.includes('--chat-width: calc(var(--chat-pct) / 100 * var(--screen-width));'), true],
  ['column never wider than the pane', css.includes('min(100%, max(var(--chat-width), 320px))'), true],
  ['screen width set from availWidth', chatWidthSource.includes('last = window.screen.availWidth;') && chatWidthSource.includes('`${last}px`'), true],
  ['screen width only written on change', chatWidthSource.includes('if (window.screen.availWidth === last) return;'), true],
  ['screen width tracked on resize', /addEventListener\('resize', applyScreenWidth\)/.test(chatWidthSource), true],
];

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = same(actual, expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(36)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
