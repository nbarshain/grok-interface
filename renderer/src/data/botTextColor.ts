/** Keep in sync with --text-primary and --bg-bot-bubble in App.css. */
export const DEFAULT_BOT_TEXT = '#e8e8f0';
export const BOT_BUBBLE_BG = '#42454d';

export const BOT_TEXT_PRESETS = ['#ffffff', '#ffe58a', '#b4f5c8', '#bfe3ff'];

const STORAGE_KEY = 'grok-bot-text-color';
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

export function loadBotTextColor(): string | null {
  const saved = localStorage.getItem(STORAGE_KEY);
  return saved && HEX.test(saved) ? saved : null;
}

/** null resets to the default. */
export function applyBotTextColor(color: string | null) {
  const root = document.documentElement.style;
  if (color) {
    root.setProperty('--bot-text', color);
    localStorage.setItem(STORAGE_KEY, color);
  } else {
    root.removeProperty('--bot-text');
    localStorage.removeItem(STORAGE_KEY);
  }
}
