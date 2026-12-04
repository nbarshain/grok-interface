export const AUTOSAVE_MS = 10_000;

const WIDTH_KEY = 'markdownDrawerWidth';
export const DRAWER_MIN_WIDTH = 360;
export const DRAWER_DEFAULT_WIDTH = 640;
/** Room left for the conversation when the drawer is dragged as wide as it goes. */
const MIN_REST_WIDTH = 320;

export interface MarkdownDoc {
  fileName: string;
  /** Thread the link was clicked in; "Open in Cursor" fallbacks post there. */
  threadId: string;
  text: string;
  /** The backup's text when the file has a current/proposed pair; enables "See the diff". */
  current?: string;
}

export type SaveStatus = 'saved' | 'unsaved' | 'saving' | 'failed';

export function isMarkdownFile(fileName: string): boolean {
  return /\.md$/i.test(fileName);
}

export function clampDrawerWidth(width: number, windowWidth: number): number {
  const max = Math.max(DRAWER_MIN_WIDTH, windowWidth - MIN_REST_WIDTH);
  return Math.round(Math.min(Math.max(width, DRAWER_MIN_WIDTH), max));
}

export function loadDrawerWidth(): number {
  const saved = Number(localStorage.getItem(WIDTH_KEY));
  return Number.isFinite(saved) && saved > 0 ? saved : DRAWER_DEFAULT_WIDTH;
}

export function saveDrawerWidth(width: number) {
  localStorage.setItem(WIDTH_KEY, String(Math.round(width)));
}

/** A save in flight wins over everything; a failure shows until the next save succeeds. */
export function saveStatus(dirty: boolean, saving: boolean, failed: boolean): SaveStatus {
  if (saving) return 'saving';
  if (failed) return 'failed';
  return dirty ? 'unsaved' : 'saved';
}

export const SAVE_STATUS_LABELS: Record<SaveStatus, string> = {
  saved: 'Saved',
  unsaved: 'Unsaved changes',
  saving: 'Saving…',
  failed: 'Save failed',
};

export interface SaverState {
  dirty: boolean;
  saving: boolean;
  failed: boolean;
}

export interface DocSaver {
  edit: (text: string) => void;
  /** The editor's own normalization of the file as loaded; it doesn't count as an edit. */
  rebase: (text: string) => void;
  text: () => string;
  isDirty: () => boolean;
  /** Writes the latest text if it differs from what was last written; saves run one at a time. */
  save: () => Promise<boolean>;
}

export function createDocSaver(
  initial: string,
  write: (text: string) => Promise<boolean>,
  onState: (state: SaverState) => void,
): DocSaver {
  let text = initial;
  let saved = initial;
  let saving = false;
  let failed = false;
  let last = '';
  let queue: Promise<boolean> = Promise.resolve(true);
  const notify = () => {
    const state = { dirty: text !== saved, saving, failed };
    const key = JSON.stringify(state);
    if (key === last) return;
    last = key;
    onState(state);
  };
  const run = async () => {
    if (text === saved) {
      failed = false;
      notify();
      return true;
    }
    const snapshot = text;
    saving = true;
    notify();
    const ok = await write(snapshot).catch(() => false);
    if (ok) saved = snapshot;
    saving = false;
    failed = !ok;
    notify();
    return ok;
  };
  return {
    edit(next) {
      text = next;
      notify();
    },
    rebase(next) {
      if (text !== saved) return;
      text = next;
      saved = next;
    },
    text: () => text,
    isDirty: () => text !== saved,
    save() {
      queue = queue.then(run);
      return queue;
    },
  };
}

/** MDXEditor trims its output; files on disk keep ending in a newline. */
export function withFinalNewline(text: string): string {
  return text === '' || text.endsWith('\n') ? text : `${text}\n`;
}

export function isSaveShortcut(e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean }): boolean {
  return (e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 's';
}
