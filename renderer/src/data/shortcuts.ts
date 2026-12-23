export type AppShortcut = 'new-thread' | 'paste-new-thread' | 'message-to-todo' | 'todo-chat' | 'toggle-detail' | 'open-last-file' | 'close-file' | 'send-bro';

type Keys = { key: string; code: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean };

/**
 * Cmd (Ctrl elsewhere) + T, B, Shift+V, Shift+T, Shift+C, Shift+D, [ or ]. Matched in the capture phase so Monaco's outdent/indent never sees
 * [ and ], and the editors never paste as plain text on Shift+V. Cmd+B sends /bro, except while the drawer editor has focus.
 */
export function appShortcut(e: Keys): AppShortcut | null {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return null;
  if (e.shiftKey) {
    if (e.key.toLowerCase() === 'v' || e.code === 'KeyV') return 'paste-new-thread';
    if (e.key.toLowerCase() === 'c' || e.code === 'KeyC') return 'todo-chat';
    if (e.key.toLowerCase() === 'd' || e.code === 'KeyD') return 'toggle-detail';
    return e.key.toLowerCase() === 't' || e.code === 'KeyT' ? 'message-to-todo' : null;
  }
  if (e.key.toLowerCase() === 't') return 'new-thread';
  if (e.key.toLowerCase() === 'b' || e.code === 'KeyB') return 'send-bro';
  if (e.key === '[' || e.code === 'BracketLeft') return 'open-last-file';
  if (e.key === ']' || e.code === 'BracketRight') return 'close-file';
  return null;
}

/** Clipboard text as a new thread's draft: trailing whitespace trimmed, then one newline so the caret starts below it. */
export function pastedDraft(clipboard: string): string {
  const text = clipboard.trimEnd();
  return text ? `${text}\n` : '';
}

/** The digit of Cmd (Ctrl elsewhere) + 1–9, by code so it also works on layouts where digits need Shift. */
export function digitShortcut(e: Keys): string | null {
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return null;
  const digit = /^Digit([1-9])$/.exec(e.code)?.[1] ?? (/^[1-9]$/.test(e.key) ? e.key : null);
  return digit;
}
