import type { BotPayload } from './types';

/** The To-dos tab's Chief of Staff chat: one persistent thread that never shows in Chats. Main has the same id. */
export const TODO_CHAT_ID = 'todo-chat';
/** Sent as `topic` on every message from that chat, so Chief of Staff knows it's about to-dos. */
export const TODO_CHAT_TOPIC = 'todo-chat';
/** The Follow-ups tab's chat, the same way. */
export const FOLLOWUP_CHAT_ID = 'followup-chat';
export const FOLLOWUP_CHAT_TOPIC = 'followup-chat';

/** A description link to a chat message: grok://thread/<threadId>[/<messageId>]. */
export function parseThreadHref(href: string): { threadId: string; messageId?: string } | null {
  const m = /^grok:\/\/thread\/([^/?#]+)(?:\/([^/?#]+))?$/.exec(href);
  if (!m) return null;
  return m[2] ? { threadId: decodeURIComponent(m[1]), messageId: decodeURIComponent(m[2]) } : { threadId: decodeURIComponent(m[1]) };
}

/** Bolds a line that is only a "Label:" (the section headings Chief of Staff writes), outside code fences. */
export function boldLabelLines(text: string): string {
  let fence = false;
  return text
    .split('\n')
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        fence = !fence;
        return line;
      }
      const label = fence ? null : /^([A-Za-z][^:*_#`[\]<>\n]{0,40}):\s*$/.exec(line);
      return label ? `**${label[1].trimEnd()}:**` : line;
    })
    .join('\n');
}

/**
 * The To-dos and Follow-ups columns: list | Detail | Chat. List and Detail keep a saved width (shared by both tabs);
 * Chat takes the rest. Past the minimums (Chat's is in CSS) the tab scrolls sideways instead of squeezing them.
 */
export const COLUMNS = {
  list: { key: 'grok-todo-list-width', min: 320, initial: 440 },
  detail: { key: 'grok-todo-detail-width', min: 380, initial: 520 },
} as const;
export type Column = keyof typeof COLUMNS;
const MAX_WIDTH = 1400;

export function clampColumnWidth(column: Column, width: number): number {
  return Math.round(Math.max(COLUMNS[column].min, Math.min(width, MAX_WIDTH)));
}

export function loadColumnWidth(column: Column): number {
  const saved = Number(localStorage.getItem(COLUMNS[column].key));
  return Number.isFinite(saved) && saved > 0 ? clampColumnWidth(column, saved) : COLUMNS[column].initial;
}

export function saveColumnWidth(column: Column, width: number) {
  localStorage.setItem(COLUMNS[column].key, String(width));
}

/** Whether Detail is folded into its strip, kept per tab. */
const collapsedKey = (followups: boolean) => (followups ? 'grok-followup-detail-collapsed' : 'grok-todo-detail-collapsed');

export function loadDetailCollapsed(followups: boolean): boolean {
  return localStorage.getItem(collapsedKey(followups)) === '1';
}

export function saveDetailCollapsed(followups: boolean, collapsed: boolean) {
  localStorage.setItem(collapsedKey(followups), collapsed ? '1' : '0');
}

/** Sent to Chief of Staff when Noah answers "Took more than 10 min?" on a checked-off quick win; no chat bubble. */
export function quickFeedbackPayload(todo: { id: string; title: string }, tookOver10: boolean): BotPayload {
  return {
    thread_id: TODO_CHAT_ID,
    message: `Quick win done: "${todo.title}". Took more than 10 min: ${tookOver10 ? 'yes' : 'no'}.`,
    context: { thread_title: 'To-do chat', recent: [] },
    topic: TODO_CHAT_TOPIC,
    feedback: { type: 'quick-feedback', todo_id: todo.id, title: todo.title, took_over_10: tookOver10 },
  };
}
