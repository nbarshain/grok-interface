// Run: node scripts/check-drawer-colors.mjs
import { DEFAULT_DRAWER_COLORS, drawerColorVars, isLightDrawer, mixHex, monacoDrawerTheme, parseDrawerColors } from '../renderer/src/data/drawerColors.ts';

const light = { background: '#fdf6e3', text: '#073642' };
const dark = { background: '#102030', text: '#ffcc00' };

const cases = [
  ['nothing saved gives the defaults', parseDrawerColors(null), DEFAULT_DRAWER_COLORS],
  ['saved colors are used, lowercased', parseDrawerColors('{"background":"#FDF6E3","text":"#073642"}'), light],
  ['malformed values fall back per field', parseDrawerColors('{"background":"red","text":"#073642"}'), { ...DEFAULT_DRAWER_COLORS, text: '#073642' }],
  ['bad JSON gives the defaults', parseDrawerColors('{oops'), DEFAULT_DRAWER_COLORS],
  ['defaults set no CSS overrides', drawerColorVars(DEFAULT_DRAWER_COLORS), {}],
  ['custom colors set background and text', [drawerColorVars(light)['--bg-secondary'], drawerColorVars(light)['--text-primary']], ['#fdf6e3', '#073642']],
  ['derived shades sit between the two', drawerColorVars(dark)['--border'], mixHex('#102030', '#ffcc00', 0.16)],
  ['mixHex endpoints and midpoint', [mixHex('#000000', '#ffffff', 0), mixHex('#000000', '#ffffff', 1), mixHex('#000000', '#ffffff', 0.5)], ['#000000', '#ffffff', '#808080']],
  ['light background is light', [isLightDrawer(light), isLightDrawer(dark), isLightDrawer(DEFAULT_DRAWER_COLORS)], [true, false, false]],
  ['Monaco base follows lightness', [monacoDrawerTheme(light).base, monacoDrawerTheme(dark).base], ['vs', 'vs-dark']],
  ['Monaco surface uses both colors', [monacoDrawerTheme(dark).colors['editor.background'], monacoDrawerTheme(dark).colors['editor.foreground']], ['#102030', '#ffcc00']],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(44)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
