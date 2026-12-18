export const AUTOSAVE_MS = 10_000;

export type DrawerView = 'markdown' | 'diff';
/** The markdown key is the single width saved before the diff view had its own, so that width carries over. */
const WIDTH_KEYS: Record<DrawerView, string> = { markdown: 'markdownDrawerWidth', diff: 'markdownDrawerDiffWidth' };
export const DRAWER_MIN_WIDTH = 360;
export const DRAWER_DEFAULT_WIDTH = 460;
/** Side-by-side panes want room: a diff with no saved width starts at this share of the window. */
const DIFF_DEFAULT_SHARE = 0.7;
/** Room left for the conversation when the drawer is dragged as wide as it goes. */
const MIN_REST_WIDTH = 320;

export interface MarkdownDoc {
  fileName: string;
  /** Thread the link was clicked in; "Open in Cursor" fallbacks post there. */
  threadId: string;
  text: string;
  /** The backup's text when the file has a current/proposed pair; enables "See the diff". */
  current?: string;
  /** Where a ticket rewrite's missing backup belongs; "See the diff" asks the bot to save it there. */
  backupPath?: string;
  /** Opened from a link's diff chip: start in the diff view (or fetch the backup first). */
  startInDiff?: boolean;
  /** Opened from a "Changed" approval badge: start in "Diff since approved". */
  startInApprovalDiff?: boolean;
}

export type SaveStatus = 'saved' | 'unsaved' | 'saving' | 'failed';

/** Files the drawer shows: Markdown (editable) and HTML feature plans (read-only). */
export function isDrawerFile(fileName: string): boolean {
  return /\.(md|html)$/i.test(fileName);
}

export const isHtmlFile = (fileName: string) => /\.html$/i.test(fileName);

export function clampDrawerWidth(width: number, windowWidth: number): number {
  const max = Math.max(DRAWER_MIN_WIDTH, windowWidth - MIN_REST_WIDTH);
  return Math.round(Math.min(Math.max(width, DRAWER_MIN_WIDTH), max));
}

/** The view's saved width, clamped to the window; an unsaved diff width is never narrower than the markdown one. */
export function loadDrawerWidth(view: DrawerView, windowWidth: number): number {
  const saved = Number(localStorage.getItem(WIDTH_KEYS[view]));
  if (Number.isFinite(saved) && saved > 0) return clampDrawerWidth(saved, windowWidth);
  if (view === 'markdown') return clampDrawerWidth(DRAWER_DEFAULT_WIDTH, windowWidth);
  return clampDrawerWidth(Math.max(loadDrawerWidth('markdown', windowWidth), windowWidth * DIFF_DEFAULT_SHARE), windowWidth);
}

export function saveDrawerWidth(view: DrawerView, width: number) {
  localStorage.setItem(WIDTH_KEYS[view], String(Math.round(width)));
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

const LAST_FILE_KEY = 'markdownDrawerLastFile';

/** The file Cmd+[ reopens: the last one opened in the drawer, and the thread it was opened from. */
export interface LastFile {
  fileName: string;
  threadId: string;
}

export function parseLastFile(saved: string | null): LastFile | null {
  try {
    const value = JSON.parse(saved ?? 'null');
    return typeof value?.fileName === 'string' && value.fileName && typeof value.threadId === 'string'
      ? { fileName: value.fileName, threadId: value.threadId }
      : null;
  } catch {
    return null;
  }
}

export const loadLastFile = () => parseLastFile(localStorage.getItem(LAST_FILE_KEY));

export function saveLastFile(file: LastFile) {
  localStorage.setItem(LAST_FILE_KEY, JSON.stringify({ fileName: file.fileName, threadId: file.threadId }));
}

export function isSaveShortcut(e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean }): boolean {
  return (e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 's';
}
