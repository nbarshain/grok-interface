// Run: node scripts/check-window-state.mjs
import { createRequire } from 'node:module';

const { DEFAULT_SIZE, restoreWindowState } = createRequire(import.meta.url)('../electron/windowState.js');

const laptop = { x: 0, y: 25, width: 1440, height: 875 };
const external = { x: 1440, y: 0, width: 2560, height: 1415 };
const both = [laptop, external];
const centered = { x: 80, y: 33, width: DEFAULT_SIZE.width, height: DEFAULT_SIZE.height, maximized: false, fullScreen: false };
const at = (x, y, width, height, extra = {}) => ({ x, y, width, height, maximized: false, fullScreen: false, ...extra });

const cases = [
  ['nothing saved: default size centered on primary', restoreWindowState(null, both, laptop), centered],
  ['saved on the laptop: restored exactly', restoreWindowState(at(100, 60, 1000, 700), both, laptop), at(100, 60, 1000, 700)],
  ['saved on the external display: restored there', restoreWindowState(at(2000, 200, 1600, 1000), both, laptop), at(2000, 200, 1600, 1000)],
  ['external display unplugged: default on primary', restoreWindowState(at(2000, 200, 1600, 1000), [laptop], laptop), centered],
  ['far off-screen: default on primary', restoreWindowState(at(-5000, -5000, 900, 600), both, laptop), centered],
  ['maximized and full screen come back', restoreWindowState(at(100, 60, 1000, 700, { maximized: true, fullScreen: true }), both, laptop), at(100, 60, 1000, 700, { maximized: true, fullScreen: true })],
  ['too big for its display: shrunk and pulled on', restoreWindowState(at(-100, 0, 1700, 1000), [laptop], laptop), at(0, 25, 1440, 875)],
  ['hanging off an edge: pulled back on', restoreWindowState(at(1000, 500, 800, 600), [laptop], laptop), at(640, 300, 800, 600)],
  ['corrupt file: default', restoreWindowState({ x: 'a', y: 1, width: 10, height: 10 }, both, laptop), centered],
  ['zero size: default', restoreWindowState(at(100, 100, 0, 700), both, laptop), centered],
  ['primary smaller than the default: default shrinks', restoreWindowState(null, [{ x: 0, y: 0, width: 1024, height: 700 }], { x: 0, y: 0, width: 1024, height: 700 }), at(0, 0, 1024, 700)],
];

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = same(actual, expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(50)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
