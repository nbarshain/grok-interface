const STORAGE_KEY = 'composerHeight';

/** One line of text plus the input's vertical padding and border. */
export const COMPOSER_MIN_HEIGHT = 21 + 24 + 2;
export const COMPOSER_MAX_SHARE = 0.7;

export function clampComposerHeight(height: number, windowHeight: number): number {
  const max = Math.max(COMPOSER_MIN_HEIGHT, Math.floor(windowHeight * COMPOSER_MAX_SHARE));
  return Math.round(Math.min(max, Math.max(COMPOSER_MIN_HEIGHT, height)));
}

/** null (the default, auto-growing box) unless a valid dragged height was saved. */
export function parseComposerHeight(saved: string | null, windowHeight: number): number | null {
  const height = Number(saved);
  return saved && Number.isFinite(height) && height > 0 ? clampComposerHeight(height, windowHeight) : null;
}

export const loadComposerHeight = () => parseComposerHeight(localStorage.getItem(STORAGE_KEY), window.innerHeight);

export function saveComposerHeight(height: number | null) {
  if (height === null) localStorage.removeItem(STORAGE_KEY);
  else localStorage.setItem(STORAGE_KEY, String(height));
}
