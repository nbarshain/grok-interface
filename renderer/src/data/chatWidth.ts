/** Message column width as a percent of the conversation pane; the default must match --chat-width in App.css. */
export const CHAT_WIDTH = { min: 20, max: 100, step: 5, default: 70 };

const STORAGE_KEY = 'grok-chat-width';
const CSS_VAR = '--chat-width';

/** Snaps to the slider step and keeps it in range; anything non-numeric gives the default. */
export function clampChatWidth(value: number): number {
  if (!Number.isFinite(value)) return CHAT_WIDTH.default;
  const stepped = Math.round(value / CHAT_WIDTH.step) * CHAT_WIDTH.step;
  return Math.min(CHAT_WIDTH.max, Math.max(CHAT_WIDTH.min, stepped));
}

export function parseChatWidth(saved: string | null): number {
  if (saved === null || saved.trim() === '') return CHAT_WIDTH.default;
  return clampChatWidth(Number(saved));
}

export function loadChatWidth(): number {
  return parseChatWidth(localStorage.getItem(STORAGE_KEY));
}

/** Sets the inline variable on <html> and saves it; the default clears both. */
export function applyChatWidth(width: number) {
  const root = document.documentElement.style;
  if (width === CHAT_WIDTH.default) {
    root.removeProperty(CSS_VAR);
    localStorage.removeItem(STORAGE_KEY);
  } else {
    root.setProperty(CSS_VAR, `${width}%`);
    localStorage.setItem(STORAGE_KEY, String(width));
  }
}
