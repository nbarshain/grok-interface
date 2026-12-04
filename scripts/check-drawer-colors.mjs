// Run: node scripts/check-drawer-colors.mjs
import { readFileSync } from 'node:fs';
import { contrastRatio, formatContrast } from '../renderer/src/data/colors.ts';
import {
  DEFAULT_DRAWER_THEME, DRAWER_PRESETS, drawerColorCss, drawerColorVars, drawerColors, isLightDrawer, loadDrawerTheme, mixHex,
  monacoDrawerTheme, parseDrawerTheme, readableOn, saveDrawerTheme, withDrawerColor, withDrawerPreset,
} from '../renderer/src/data/drawerColors.ts';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const src = (f) => readFileSync(new URL(`../renderer/src/components/${f}`, import.meta.url), 'utf8');
const css = readFileSync(new URL('../renderer/src/App.css', import.meta.url), 'utf8');
const drawerPicker = src('DrawerAppearance.tsx');
const mainPicker = src('AppearanceButton.tsx');

const light = withDrawerPreset('light');
const lv = DRAWER_PRESETS.light.vars;
const ratio = (a, b) => Math.floor(contrastRatio(a, b) * 10) / 10;
// Every pair a Light-preset reader depends on, at AA (4.5) for text and links, 3 for the toolbar's active state.
const lightPairs = {
  text: ratio(lv['--text-primary'], lv['--bg-secondary']),
  secondary: ratio(lv['--text-secondary'], lv['--bg-secondary']),
  muted: ratio(lv['--text-muted'], lv['--bg-secondary']),
  link: ratio(lv['--drawer-link'], lv['--bg-secondary']),
  linkInCode: ratio(lv['--drawer-link'], lv['--bg-tertiary']),
  textOnActive: ratio(lv['--text-primary'], lv['--drawer-active']),
  activeVsToolbar: ratio(lv['--drawer-active'], lv['--bg-tertiary']) >= 1.4,
};

// Noah's bright tweak on top of Dark: links, borders and the active state must follow the new background.
const brightOnDark = withDrawerColor(DEFAULT_DRAWER_THEME, 'background', '#fff8dc');
const bv = drawerColorVars(brightOnDark);
const cream = withDrawerColor(light, 'background', '#fdf1d6');
const cv = drawerColorVars(cream);
const navy = withDrawerColor(withDrawerColor(light, 'background', '#0b1f3a'), 'text', '#f2f2f2');
const nv = drawerColorVars(navy);

// Per-color Reset, as ColorGroup calls it: the field goes back to the preset's value, not Dark's.
const tweaked = withDrawerColor(withDrawerColor(light, 'background', '#fdf1d6'), 'text', '#3b2f2f');
saveDrawerTheme(tweaked);
const afterSave = loadDrawerTheme();
const afterBgReset = withDrawerColor(afterSave, 'background', DRAWER_PRESETS.light.colors.background);
saveDrawerTheme(afterBgReset);
const savedAfterBg = loadDrawerTheme();
const afterTextReset = withDrawerColor(savedAfterBg, 'text', DRAWER_PRESETS.light.colors.text);
saveDrawerTheme(afterTextReset);
const savedLight = store.get('grok-drawer-colors');
saveDrawerTheme(DEFAULT_DRAWER_THEME);

const cases = [
  ['nothing saved: Dark, no overrides', parseDrawerTheme(null), { preset: 'dark', overrides: {} }],
  ['first-version save reads as Dark + overrides', parseDrawerTheme('{"background":"#FDF6E3","text":"#073642"}'), { preset: 'dark', overrides: { background: '#fdf6e3', text: '#073642' } }],
  ['malformed values and bad JSON are ignored', [parseDrawerTheme('{"preset":"neon","background":"red"}'), parseDrawerTheme('{oops')], [DEFAULT_DRAWER_THEME, DEFAULT_DRAWER_THEME]],
  ['saved value equal to the preset is no override', parseDrawerTheme('{"preset":"light","background":"#FFFFFF"}'), { preset: 'light', overrides: {} }],
  ['Dark preset sets no variables (today\'s look)', [drawerColorVars(DEFAULT_DRAWER_THEME), drawerColorCss(DEFAULT_DRAWER_THEME)], [{}, '']],
  ['Dark Monaco theme unchanged', monacoDrawerTheme(DEFAULT_DRAWER_THEME), { base: 'vs-dark', inherit: true, rules: [], colors: { 'editor.background': '#1a1a22', 'editorGutter.background': '#1a1a22', 'editor.foreground': '#e8e8f0', 'editorLineNumber.foreground': mixHex('#1a1a22', '#e8e8f0', 0.4), 'diffEditor.border': mixHex('#1a1a22', '#e8e8f0', 0.16) } }],
  ['Light preset uses its designed values', drawerColorVars(light), lv],
  ['Light preset: text, links, active state readable', [lightPairs.text >= 7, lightPairs.secondary >= 4.5, lightPairs.muted >= 4.5, lightPairs.link >= 4.5, lightPairs.linkInCode >= 4.5, lightPairs.textOnActive >= 7, lightPairs.activeVsToolbar], [true, true, true, true, true, true, true]],
  ['Light preset ratios', lightPairs, lightPairs],
  ['Light: vs base with red/green diff tints', [monacoDrawerTheme(light).base, monacoDrawerTheme(light).colors['diffEditor.insertedTextBackground'], monacoDrawerTheme(light).colors['diffEditor.removedTextBackground']], ['vs', '#1a7f3740', '#cf222e3a']],
  ['lightness follows the colors, not the preset', [isLightDrawer(light), isLightDrawer(brightOnDark), isLightDrawer(navy), isLightDrawer(DEFAULT_DRAWER_THEME)], [true, true, false, false]],
  ['bright bg on Dark: link darkened to AA', [bv['--drawer-link'] !== '#a8c7ff', contrastRatio(bv['--drawer-link'], '#fff8dc') >= 4.5], [true, true]],
  ['bright bg on Dark: active state stands out', [contrastRatio(bv['--drawer-active'], bv['--bg-tertiary']) > 1.15, contrastRatio(bv['--drawer-border-strong'], '#fff8dc') > 1.5], [true, true]],
  ['custom bg on Light: link, muted, border follow it', [contrastRatio(cv['--drawer-link'], '#fdf1d6') >= 4.5, cv['--border'], cv['--bg-secondary']], [true, mixHex('#fdf1d6', '#000000', 0.12), '#fdf1d6']],
  ['dark custom on Light: link lightened to AA', [contrastRatio(nv['--drawer-link'], '#0b1f3a') >= 4.5, monacoDrawerTheme(navy).base], [true, 'vs-dark']],
  ['readableOn keeps a color that already passes', readableOn('#1d55c9', '#ffffff'), '#1d55c9'],
  ['readableOn darkens on light, lightens on dark', [contrastRatio(readableOn('#a8c7ff', '#ffffff'), '#ffffff') >= 4.5, contrastRatio(readableOn('#1d55c9', '#000000'), '#000000') >= 4.5], [true, true]],
  ['color CSS also covers the editor popups', drawerColorCss(light).startsWith('.markdown-drawer, .mdxeditor-popup-container.markdown-editor {'), true],
  ['picking a preset drops the overrides', withDrawerPreset('dark'), DEFAULT_DRAWER_THEME],
  ['tweak on Light is saved with its preset', afterSave, tweaked],
  ['reset Background goes to Light\'s white, Text kept', [drawerColors(savedAfterBg), savedAfterBg.overrides], [{ background: '#ffffff', text: '#3b2f2f' }, { text: '#3b2f2f' }]],
  ['reset Text too leaves just the preset', [JSON.parse(savedLight), store.has('grok-drawer-colors')], [{ preset: 'light' }, false]],
  ['default drawer pair passes AAA', formatContrast(contrastRatio(DRAWER_PRESETS.dark.colors.text, DRAWER_PRESETS.dark.colors.background)), '14.1:1 AAA'],
  ['low-contrast pair is flagged "low"', formatContrast(contrastRatio('#777777', '#555555')).endsWith(' low'), true],
  ['drawer and sidebar both render ColorGroup', [drawerPicker.includes('<ColorGroup'), mainPicker.includes('<ColorGroup')], [true, true]],
  ['no drawer-only picker or "Reset to default"', [/type="color"|Reset to default/.test(drawerPicker), /type="color"|contrastRatio/.test(mainPicker)], [false, false]],
  ['Reset goes to the preset\'s color', drawerPicker.includes('defaultValue: DRAWER_PRESETS[theme.preset].colors[key]'), true],
  ['toolbar active and links read the theme, Dark fallbacks', ['--baseBgActive: var(--drawer-active, #3a3a4a)', '--baseBorder: var(--drawer-border-strong, var(--slate-7))', 'color: var(--drawer-link, var(--link-on-bot))'].map((d) => css.includes(d)), [true, true, true]],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(50)} → ${JSON.stringify(actual).slice(0, 150)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
