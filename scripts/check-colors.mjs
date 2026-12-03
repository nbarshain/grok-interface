// Run: node scripts/check-colors.mjs
import { readFileSync } from 'node:fs';
import {
  COLOR_SETTINGS, DEFAULT_COLORS, contrastRatio, formatContrast, luminance, parseColors,
} from '../renderer/src/data/colors.ts';

const near = (a, b) => Math.abs(a - b) < 0.01;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const css = readFileSync(new URL('../renderer/src/App.css', import.meta.url), 'utf8');

const cases = [
  ['black on white is 21:1', near(contrastRatio('#000000', '#ffffff'), 21), true],
  ['same color is 1:1', near(contrastRatio('#42454d', '#42454d'), 1), true],
  ['order does not matter', contrastRatio('#ffffff', '#42454d') === contrastRatio('#42454d', '#ffffff'), true],
  ['luminance of white is 1', near(luminance('#ffffff'), 1), true],
  ['uppercase hex accepted', near(contrastRatio('#FFFFFF', '#000000'), 21), true],
  ['#777777 on white (known 4.48)', formatContrast(contrastRatio('#777777', '#ffffff')), '4.4:1 low'],
  ['#767676 on white (known 4.54)', formatContrast(contrastRatio('#767676', '#ffffff')), '4.5:1 AA'],
  ['rounds down, never overstates', formatContrast(6.999), '6.9:1 AA'],
  ['default bot pair', formatContrast(contrastRatio(DEFAULT_COLORS.botText, DEFAULT_COLORS.botBubble)), '7.8:1 AAA'],
  ['default user pair', formatContrast(contrastRatio(DEFAULT_COLORS.userText, DEFAULT_COLORS.userBubble)), '5.3:1 AA'],
  ['default flag pair', formatContrast(contrastRatio(DEFAULT_COLORS.flagText, DEFAULT_COLORS.flagBubble)), '12.6:1 AAA'],
  ['default flag pair is AAA (>= 7)', contrastRatio(DEFAULT_COLORS.flagText, DEFAULT_COLORS.flagBubble) >= 7, true],
  ['flag bubble is light (stands out on the dark app)', luminance(DEFAULT_COLORS.flagBubble) > 0.6, true],
  ['flag bubble reads as red (r > g, r > b)', [1, 3, 5].map((i) => parseInt(DEFAULT_COLORS.flagBubble.slice(i, i + 2), 16)).every((c, i, [r]) => i === 0 || r > c), true],
  ['saved flag colors merge', same(parseColors('{"flagBubble":"#ffe0e0","flagText":"#200000"}'), { ...DEFAULT_COLORS, flagBubble: '#ffe0e0', flagText: '#200000' }), true],
  ['defaults match :root in App.css', Object.values(COLOR_SETTINGS).every((c) => css.includes(`${c.cssVar}: ${c.default};`)), true],
  ['nothing saved gives defaults', same(parseColors(null), DEFAULT_COLORS), true],
  ['saved overrides merge over defaults', same(parseColors('{"userBubble":"#203040"}'), { ...DEFAULT_COLORS, userBubble: '#203040' }), true],
  ['all four saved', same(parseColors('{"botText":"#111111","botBubble":"#222222","userText":"#333333","userBubble":"#444444"}'),
    { ...DEFAULT_COLORS, botText: '#111111', botBubble: '#222222', userText: '#333333', userBubble: '#444444' }), true],
  ['malformed values ignored', same(parseColors('{"botText":"red","botBubble":"#12345","userText":7,"other":"#000000"}'), DEFAULT_COLORS), true],
  ['broken JSON gives defaults', same(parseColors('{not json'), DEFAULT_COLORS), true],
  ['old single bot-text key is carried over', parseColors(null, '#ffe58a').botText, '#ffe58a'],
  ['new key wins over old key', parseColors('{}', '#ffe58a').botText, DEFAULT_COLORS.botText],
  ['bad old key ignored', parseColors(null, 'yellow').botText, DEFAULT_COLORS.botText],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = same(actual, expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(40)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
