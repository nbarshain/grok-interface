// Run: node scripts/check-drawer-colors.mjs
import { readFileSync } from 'node:fs';
import { contrastRatio, formatContrast } from '../renderer/src/data/colors.ts';
import {
  DEFAULT_DRAWER_COLORS, drawerColorVars, isLightDrawer, loadDrawerColors, mixHex, monacoDrawerTheme, parseDrawerColors, saveDrawerColors,
} from '../renderer/src/data/drawerColors.ts';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const src = (f) => readFileSync(new URL(`../renderer/src/components/${f}`, import.meta.url), 'utf8');
const drawerPicker = src('DrawerAppearance.tsx');
const mainPicker = src('AppearanceButton.tsx');

// The drawer's per-color Reset, as ColorGroup calls it: one field back to its default, the other untouched.
const reset = (c, key) => ({ ...c, [key]: DEFAULT_DRAWER_COLORS[key] });
const custom = { background: '#f4ecd8', text: '#5b4636' };
saveDrawerColors(custom);
const afterBg = reset(loadDrawerColors(), 'background');
saveDrawerColors(afterBg);
const savedAfterBg = loadDrawerColors();
saveDrawerColors(reset(savedAfterBg, 'text'));
const storedAfterBoth = store.has('grok-drawer-colors');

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
  ['default drawer pair passes AAA', formatContrast(contrastRatio(DEFAULT_DRAWER_COLORS.text, DEFAULT_DRAWER_COLORS.background)), '14.1:1 AAA'],
  ['low-contrast pair is flagged "low"', formatContrast(contrastRatio('#777777', '#555555')).endsWith(' low'), true],
  ['reset Background keeps the custom Text', savedAfterBg, { background: DEFAULT_DRAWER_COLORS.background, text: custom.text }],
  ['reset Text too leaves nothing saved', [storedAfterBoth, loadDrawerColors()], [false, DEFAULT_DRAWER_COLORS]],
  ['drawer and sidebar both render ColorGroup', [drawerPicker.includes('<ColorGroup'), mainPicker.includes('<ColorGroup')], [true, true]],
  ['no drawer-only picker or "Reset to default"', [/type="color"|Reset to default|isDefaultDrawerColors/.test(drawerPicker), /type="color"|contrastRatio/.test(mainPicker)], [false, false]],
  ['Monaco surface uses both colors', [monacoDrawerTheme(dark).colors['editor.background'], monacoDrawerTheme(dark).colors['editor.foreground']], ['#102030', '#ffcc00']],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(46)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
