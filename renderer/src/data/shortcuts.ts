export type AppShortcut = 'new-thread' | 'paste-new-thread' | 'open-last-file' | 'close-file';

type Keys = { key: string; code: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean };

/**
 * Cmd (Ctrl elsewhere) + T, Shift+V, [ or ]. Matched in the capture phase so Monaco's outdent/indent never sees
 * [ and ], and the editors never paste as plain text on Shift+V.
 */
export function appShortcut(e: Keys): AppShortcut | null {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return null;
  if (e.shiftKey) return e.key.toLowerCase() === 'v' || e.code === 'KeyV' ? 'paste-new-thread' : null;
  if (e.key.toLowerCase() === 't') return 'new-thread';
  if (e.key === '[' || e.code === 'BracketLeft') return 'open-last-file';
  if (e.key === ']' || e.code === 'BracketRight') return 'close-file';
  return null;
}

/** Clipboard text as a new thread's draft: trailing whitespace trimmed, then one newline so the caret starts below it. */
export function pastedDraft(clipboard: string): string {
  const text = clipboard.trimEnd();
  return text ? `${text}\n` : '';
}
