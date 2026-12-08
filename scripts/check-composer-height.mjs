// Run: node scripts/check-composer-height.mjs
import { COMPOSER_MIN_HEIGHT, clampComposerHeight, parseComposerHeight } from '../renderer/src/data/composerHeight.ts';

const cases = [
  ['min is one line plus padding and border', COMPOSER_MIN_HEIGHT, 47],
  ['clamp: below the min', clampComposerHeight(10, 800), 47],
  ['clamp: above 70% of the window', clampComposerHeight(900, 800), 560],
  ['clamp: in range, rounded', clampComposerHeight(200.6, 800), 201],
  ['clamp: tiny window still allows the min', clampComposerHeight(300, 50), 47],
  ['parse: nothing saved is the default', parseComposerHeight(null, 800), null],
  ['parse: junk is the default', [parseComposerHeight('abc', 800), parseComposerHeight('-5', 800), parseComposerHeight('', 800)], [null, null, null]],
  ['parse: a saved height is kept', parseComposerHeight('240', 800), 240],
  ['parse: a saved height is clamped to a smaller window', parseComposerHeight('700', 600), 420],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(48)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
