// Run: node scripts/check-bot-text-color.mjs
import {
  BOT_BUBBLE_BG, BOT_TEXT_PRESETS, DEFAULT_BOT_TEXT, contrastRatio, formatContrast, luminance,
} from '../renderer/src/data/botTextColor.ts';

const near = (a, b) => Math.abs(a - b) < 0.01;

const cases = [
  ['black on white is 21:1', near(contrastRatio('#000000', '#ffffff'), 21), true],
  ['same color is 1:1', near(contrastRatio('#42454d', '#42454d'), 1), true],
  ['order does not matter', contrastRatio('#ffffff', BOT_BUBBLE_BG) === contrastRatio(BOT_BUBBLE_BG, '#ffffff'), true],
  ['luminance of white is 1', near(luminance('#ffffff'), 1), true],
  ['uppercase hex accepted', near(contrastRatio('#FFFFFF', '#000000'), 21), true],
  ['#777777 on white (known 4.48)', formatContrast(contrastRatio('#777777', '#ffffff')), '4.4:1 low'],
  ['#767676 on white (known 4.54)', formatContrast(contrastRatio('#767676', '#ffffff')), '4.5:1 AA'],
  ['rounds down, never overstates', formatContrast(6.999), '6.9:1 AA'],
  ['default bot text on bubble', formatContrast(contrastRatio(DEFAULT_BOT_TEXT, BOT_BUBBLE_BG)), '7.8:1 AAA'],
  ['bubble color on itself', formatContrast(contrastRatio(BOT_BUBBLE_BG, BOT_BUBBLE_BG)), '1.0:1 low'],
  ...BOT_TEXT_PRESETS.map((p) => [`preset ${p} is AAA on bubble`, formatContrast(contrastRatio(p, BOT_BUBBLE_BG)).endsWith('AAA'), true]),
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = actual === expected;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(38)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
for (const p of BOT_TEXT_PRESETS) console.log(`      ${p} on ${BOT_BUBBLE_BG}: ${formatContrast(contrastRatio(p, BOT_BUBBLE_BG))}`);
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
