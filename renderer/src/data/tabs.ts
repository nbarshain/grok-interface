export type TabId = 'todos' | 'chats' | 'followups';

export interface TabDef {
  id: TabId;
  label: string;
  /** Cmd (Ctrl elsewhere) + this digit switches to the tab. */
  key: string;
}

/** Rail order, top to bottom. App supplies one view per id, so reordering or adding tabs happens here. */
export const TABS: TabDef[] = [
  { id: 'todos', label: 'To-dos', key: '1' },
  { id: 'chats', label: 'Chats', key: '2' },
  { id: 'followups', label: 'Follow-ups', key: '3' },
];

export type ChatsPanelId = 'threads' | 'thread' | 'file' | 'urgent';

/** Columns of the Chats tab, left to right. App supplies one element per id; 'file' replaces 'urgent' while a file is open. */
export const CHATS_PANELS: ChatsPanelId[] = ['threads', 'thread', 'file', 'urgent'];

const TAB_KEY = 'grok-active-tab';
const DEFAULT_TAB: TabId = 'chats';

export function parseTab(saved: string | null): TabId {
  return TABS.find((t) => t.id === saved)?.id ?? DEFAULT_TAB;
}

export function loadTab(): TabId {
  return parseTab(localStorage.getItem(TAB_KEY));
}

export function saveTab(id: TabId) {
  localStorage.setItem(TAB_KEY, id);
}

export function tabForKey(digit: string | null): TabDef | null {
  return (digit && TABS.find((t) => t.key === digit)) || null;
}
