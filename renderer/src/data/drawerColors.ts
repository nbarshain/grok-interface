import { luminance } from './colors.ts';

export interface DrawerColors {
  background: string;
  text: string;
}

/** The drawer's normal look; keep in sync with --bg-secondary and --text-primary in App.css. */
export const DEFAULT_DRAWER_COLORS: DrawerColors = { background: '#1a1a22', text: '#e8e8f0' };

const STORAGE_KEY = 'grok-drawer-colors';
const HEX = /^#[0-9a-f]{6}$/i;

export const isDefaultDrawerColors = (c: DrawerColors) =>
  c.background === DEFAULT_DRAWER_COLORS.background && c.text === DEFAULT_DRAWER_COLORS.text;

/** Saved colors over the defaults; anything malformed is ignored. */
export function parseDrawerColors(saved: string | null): DrawerColors {
  let parsed: unknown = null;
  try {
    parsed = saved ? JSON.parse(saved) : null;
  } catch {
    parsed = null;
  }
  const colors = { ...DEFAULT_DRAWER_COLORS };
  if (parsed && typeof parsed === 'object') {
    for (const k of ['background', 'text'] as const) {
      const v = (parsed as Record<string, unknown>)[k];
      if (typeof v === 'string' && HEX.test(v)) colors[k] = v.toLowerCase();
    }
  }
  return colors;
}

export const loadDrawerColors = () => parseDrawerColors(localStorage.getItem(STORAGE_KEY));

export function saveDrawerColors(colors: DrawerColors) {
  if (isDefaultDrawerColors(colors)) localStorage.removeItem(STORAGE_KEY);
  else localStorage.setItem(STORAGE_KEY, JSON.stringify(colors));
}

/** `a` moved `t` of the way to `b`, as #rrggbb. */
export function mixHex(a: string, b: string, t: number): string {
  const ca = parseInt(a.slice(1), 16);
  const cb = parseInt(b.slice(1), 16);
  const ch = (shift: number) => Math.round(((ca >> shift) & 255) * (1 - t) + ((cb >> shift) & 255) * t);
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
}

/** A background brighter than its text gets light editor themes, so syntax and diff colors stay readable. */
export const isLightDrawer = (c: DrawerColors) => luminance(c.background) > luminance(c.text);

/**
 * Overrides for the app's color variables inside the drawer (MDXEditor's theme reads them), with the other
 * shades derived from the two colors. Empty for the defaults, so App.css stays the source of truth.
 */
export function drawerColorVars(c: DrawerColors): Record<string, string> {
  if (isDefaultDrawerColors(c)) return {};
  const { background: bg, text } = c;
  return {
    '--bg-secondary': bg,
    '--bg-primary': mixHex(bg, isLightDrawer(c) ? '#ffffff' : '#000000', 0.35),
    '--bg-tertiary': mixHex(bg, text, 0.08),
    '--bg-hover': mixHex(bg, text, 0.12),
    '--border': mixHex(bg, text, 0.16),
    '--text-primary': text,
    '--text-secondary': mixHex(text, bg, 0.25),
    '--text-muted': mixHex(text, bg, 0.45),
  };
}

/** Monaco theme: the base theme keeps its diff and syntax colors; only the surface follows the drawer. */
export function monacoDrawerTheme(c: DrawerColors) {
  return {
    base: isLightDrawer(c) ? ('vs' as const) : ('vs-dark' as const),
    inherit: true,
    rules: [],
    colors: {
      'editor.background': c.background,
      'editorGutter.background': c.background,
      'editor.foreground': c.text,
      'editorLineNumber.foreground': mixHex(c.background, c.text, 0.4),
      'diffEditor.border': mixHex(c.background, c.text, 0.16),
    },
  };
}
