import { contrastRatio, luminance } from './colors.ts';

export interface DrawerColors {
  background: string;
  text: string;
}

export type DrawerPreset = 'dark' | 'light';

/** A preset, plus the colors Noah changed on top of it. */
export interface DrawerTheme {
  preset: DrawerPreset;
  overrides: Partial<DrawerColors>;
}

/** Colors the drawer's CSS reads; App.css falls back to today's dark look for any that aren't set. */
export type DrawerVars = Record<string, string>;

/**
 * Designed themes. Dark is today's look (App.css's own values), so it sets no variables at all; Light sets every one.
 * `vars` is used as-is while no color is overridden.
 */
export const DRAWER_PRESETS: Record<DrawerPreset, { label: string; colors: DrawerColors; vars: DrawerVars }> = {
  dark: { label: 'Dark', colors: { background: '#1a1a22', text: '#e8e8f0' }, vars: {} },
  light: {
    label: 'Light',
    colors: { background: '#ffffff', text: '#1f2330' },
    vars: {
      '--bg-secondary': '#ffffff',
      '--bg-primary': '#f6f7f9',
      '--bg-tertiary': '#f0f1f4',
      '--bg-hover': '#e4e7ec',
      '--border': '#dcdfe6',
      '--text-primary': '#1f2330',
      '--text-secondary': '#4a5060',
      '--text-muted': '#6b7180',
      '--accent': '#3a63d8',
      '--drawer-active': '#c4ccdb',
      '--drawer-border-strong': '#b3b9c6',
      '--drawer-link': '#1d55c9',
      '--drawer-selection': 'rgba(58, 99, 216, 0.22)',
      '--drawer-active-line': 'rgba(0, 0, 0, 0.035)',
      '--drawer-shadow': 'rgba(0, 0, 0, 0.16)',
      '--drawer-error': '#a1260d',
      '--drawer-find-match': 'rgba(234, 92, 0, 0.33)',
      '--drawer-find-current': '#a8ac94',
    },
  },
};

export const DEFAULT_DRAWER_THEME: DrawerTheme = { preset: 'dark', overrides: {} };

const STORAGE_KEY = 'grok-drawer-colors';
const HEX = /^#[0-9a-f]{6}$/i;
const KEYS = ['background', 'text'] as const;
/** WCAG AA for body text; links and the accent are pushed until they reach it. */
const MIN_CONTRAST = 4.5;

export const drawerColors = (t: DrawerTheme): DrawerColors => ({ ...DRAWER_PRESETS[t.preset].colors, ...t.overrides });

export const isDefaultDrawerTheme = (t: DrawerTheme) => t.preset === 'dark' && !Object.keys(t.overrides).length;

/** Sets one color; a value equal to the preset's drops the override, so Reset leaves nothing behind. */
export function withDrawerColor(t: DrawerTheme, key: keyof DrawerColors, value: string): DrawerTheme {
  const { [key]: _old, ...rest } = t.overrides;
  const v = value.toLowerCase();
  return { ...t, overrides: v === DRAWER_PRESETS[t.preset].colors[key] ? rest : { ...rest, [key]: v } };
}

/** A preset is a whole theme, so picking one starts over from its colors. */
export const withDrawerPreset = (preset: DrawerPreset): DrawerTheme => ({ preset, overrides: {} });

/**
 * Saved theme over the defaults; anything malformed is ignored. The first version saved only
 * `{ background, text }`, which reads as Dark with those overrides.
 */
export function parseDrawerTheme(saved: string | null): DrawerTheme {
  let parsed: unknown = null;
  try {
    parsed = saved ? JSON.parse(saved) : null;
  } catch {
    parsed = null;
  }
  if (!parsed || typeof parsed !== 'object') return DEFAULT_DRAWER_THEME;
  const p = parsed as Record<string, unknown>;
  let theme: DrawerTheme = { preset: p.preset === 'light' ? 'light' : 'dark', overrides: {} };
  for (const k of KEYS) {
    const v = p[k];
    if (typeof v === 'string' && HEX.test(v)) theme = withDrawerColor(theme, k, v);
  }
  return theme;
}

export const loadDrawerTheme = () => parseDrawerTheme(localStorage.getItem(STORAGE_KEY));

export function saveDrawerTheme(t: DrawerTheme) {
  if (isDefaultDrawerTheme(t)) localStorage.removeItem(STORAGE_KEY);
  else localStorage.setItem(STORAGE_KEY, JSON.stringify({ preset: t.preset, ...t.overrides }));
}

/** `a` moved `t` of the way to `b`, as #rrggbb. */
export function mixHex(a: string, b: string, t: number): string {
  const ca = parseInt(a.slice(1), 16);
  const cb = parseInt(b.slice(1), 16);
  const ch = (shift: number) => Math.round(((ca >> shift) & 255) * (1 - t) + ((cb >> shift) & 255) * t);
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
}

/** `color` darkened (light background) or lightened (dark background) in small steps until it reads on `bg`. */
export function readableOn(color: string, bg: string, min = MIN_CONTRAST): string {
  const toward = luminance(bg) > 0.18 ? '#000000' : '#ffffff';
  for (let t = 0; t <= 1; t += 0.05) {
    const c = mixHex(color, toward, t);
    if (contrastRatio(c, bg) >= min) return c;
  }
  return toward;
}

const rgba = (hex: string, alpha: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
};

/** A background brighter than its text gets light editor themes, so syntax, diff and toolbar colors stay readable. */
export const isLightDrawer = (t: DrawerTheme) => {
  const c = drawerColors(t);
  return luminance(c.background) > luminance(c.text);
};

/**
 * Every drawer color for the theme. A preset with no overrides uses its designed values; otherwise the shades,
 * the toolbar's active state, links and selection are derived from the two colors so they follow the background.
 */
export function drawerColorVars(t: DrawerTheme): DrawerVars {
  if (!Object.keys(t.overrides).length) return DRAWER_PRESETS[t.preset].vars;
  const { background: bg, text } = drawerColors(t);
  const light = isLightDrawer(t);
  // Shades move away from the background toward black or white, not toward the text, so the toolbar's
  // active state and borders stay visible even while the text color itself reads poorly.
  const ink = light ? '#000000' : '#ffffff';
  const accent = readableOn(light ? '#3a63d8' : '#4f7cff', bg, 3);
  return {
    '--bg-secondary': bg,
    '--bg-primary': mixHex(bg, light ? ink : '#000000', light ? 0.025 : 0.35),
    '--bg-tertiary': mixHex(bg, ink, light ? 0.04 : 0.06),
    '--bg-hover': mixHex(bg, ink, light ? 0.08 : 0.1),
    '--border': mixHex(bg, ink, light ? 0.12 : 0.13),
    '--text-primary': text,
    '--text-secondary': mixHex(text, bg, 0.25),
    '--text-muted': mixHex(text, bg, 0.45),
    '--accent': accent,
    '--drawer-active': mixHex(bg, ink, light ? 0.2 : 0.17),
    '--drawer-border-strong': mixHex(bg, ink, 0.28),
    '--drawer-link': readableOn(light ? '#1d55c9' : '#a8c7ff', bg),
    '--drawer-selection': rgba(accent, light ? 0.22 : 0.35),
    '--drawer-active-line': rgba(ink, light ? 0.035 : 0.04),
    '--drawer-shadow': light ? 'rgba(0, 0, 0, 0.16)' : 'rgba(0, 0, 0, 0.36)',
    '--drawer-error': readableOn(light ? '#a1260d' : '#f48771', bg),
    // Monaco's find colors for its light and dark themes.
    '--drawer-find-match': 'rgba(234, 92, 0, 0.33)',
    '--drawer-find-current': light ? '#a8ac94' : '#9e6a03',
  };
}

/** The variables as one CSS rule, so the editor's popups (rendered outside the drawer) get them too. */
export function drawerColorCss(t: DrawerTheme): string {
  const decls = Object.entries(drawerColorVars(t)).map(([k, v]) => `${k}: ${v};`).join(' ');
  if (!decls) return '';
  return `.markdown-drawer, .mdxeditor-popup-container.markdown-editor { ${decls} }
.markdown-editor-content ::selection { background: var(--drawer-selection); }`;
}

/** Monaco theme: the base theme keeps its syntax colors; the surface follows the drawer, light gets darker diff tints. */
export function monacoDrawerTheme(t: DrawerTheme) {
  const { background: bg, text } = drawerColors(t);
  const light = isLightDrawer(t);
  return {
    base: light ? ('vs' as const) : ('vs-dark' as const),
    inherit: true,
    rules: [],
    colors: {
      'editor.background': bg,
      'editorGutter.background': bg,
      'editor.foreground': text,
      'editorLineNumber.foreground': mixHex(bg, text, 0.4),
      'diffEditor.border': mixHex(bg, text, 0.16),
      ...(light && {
        'diffEditor.insertedLineBackground': '#1a7f3722',
        'diffEditor.insertedTextBackground': '#1a7f3740',
        'diffEditor.removedLineBackground': '#cf222e1c',
        'diffEditor.removedTextBackground': '#cf222e3a',
        'diffEditorGutter.insertedLineBackground': '#1a7f3730',
        'diffEditorGutter.removedLineBackground': '#cf222e28',
      }),
    },
  };
}
