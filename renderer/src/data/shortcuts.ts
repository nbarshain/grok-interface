export type AppShortcut = 'new-thread' | 'open-last-file' | 'close-file';

type Keys = { key: string; code: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean };

/** Cmd (Ctrl elsewhere) + T, [ or ]. Matched in the capture phase so Monaco's outdent/indent never sees [ and ]. */
export function appShortcut(e: Keys): AppShortcut | null {
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return null;
  if (e.key.toLowerCase() === 't') return 'new-thread';
  if (e.key === '[' || e.code === 'BracketLeft') return 'open-last-file';
  if (e.key === ']' || e.code === 'BracketRight') return 'close-file';
  return null;
}
