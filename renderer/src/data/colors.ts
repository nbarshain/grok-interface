export type ColorKey = 'botText' | 'botBubble' | 'userText' | 'userBubble' | 'flagText' | 'flagBubble';
export type Colors = Record<ColorKey, string>;

/** Defaults and variable names; keep in sync with :root in App.css. */
export const COLOR_SETTINGS: Record<ColorKey, { cssVar: string; default: string }> = {
  botText: { cssVar: '--bot-text', default: '#e8e8f0' },
  botBubble: { cssVar: '--bot-bubble', default: '#42454d' },
  userText: { cssVar: '--user-text', default: '#ffffff' },
  userBubble: { cssVar: '--user-bubble', default: '#3a63d8' },
  /** Bot messages Noah marked "Not addressed"; light bubble, so the text default is dark. */
  flagText: { cssVar: '--flag-text', default: '#3b0a0a' },
  flagBubble: { cssVar: '--flag-bubble', default: '#fbd5d5' },
};
const KEYS = Object.keys(COLOR_SETTINGS) as ColorKey[];
export const DEFAULT_COLORS = Object.fromEntries(KEYS.map((k) => [k, COLOR_SETTINGS[k].default])) as Colors;

const STORAGE_KEY = 'grok-colors';
/** Single bot-text color saved by the first version of the picker. */
const OLD_BOT_TEXT_KEY = 'grok-bot-text-color';
const HEX = /^#[0-9a-f]{6}$/i;

const channel = (c: number) => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

/** WCAG relative luminance of a #rrggbb color. */
export function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel(n >> 16) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

/** WCAG contrast ratio between two #rrggbb colors, from 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** e.g. "7.8:1 AAA"; AA needs 4.5 for body text, AAA needs 7. */
export function formatContrast(ratio: number): string {
  const grade = ratio >= 7 ? 'AAA' : ratio >= 4.5 ? 'AA' : 'low';
  return `${(Math.floor(ratio * 10) / 10).toFixed(1)}:1 ${grade}`;
}

/** Saved overrides merged over the defaults; anything malformed is ignored. */
export function parseColors(saved: string | null, oldBotText: string | null = null): Colors {
  let parsed: unknown = null;
  try {
    parsed = saved ? JSON.parse(saved) : null;
  } catch {
    parsed = null;
  }
  const colors = { ...DEFAULT_COLORS };
  if (!saved && oldBotText && HEX.test(oldBotText)) colors.botText = oldBotText;
  if (parsed && typeof parsed === 'object') {
    for (const k of KEYS) {
      const v = (parsed as Record<string, unknown>)[k];
      if (typeof v === 'string' && HEX.test(v)) colors[k] = v;
    }
  }
  return colors;
}

export function loadColors(): Colors {
  return parseColors(localStorage.getItem(STORAGE_KEY), localStorage.getItem(OLD_BOT_TEXT_KEY));
}

/** Sets overrides as inline variables on <html> and saves only colors that differ from the defaults. */
export function applyColors(colors: Colors) {
  const root = document.documentElement.style;
  const changed: Partial<Colors> = {};
  for (const k of KEYS) {
    if (colors[k] === DEFAULT_COLORS[k]) {
      root.removeProperty(COLOR_SETTINGS[k].cssVar);
    } else {
      root.setProperty(COLOR_SETTINGS[k].cssVar, colors[k]);
      changed[k] = colors[k];
    }
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(changed));
  localStorage.removeItem(OLD_BOT_TEXT_KEY);
}
