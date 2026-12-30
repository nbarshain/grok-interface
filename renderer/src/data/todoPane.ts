import { threadLink, type Todo } from './todos.ts';
import type { BotPayload } from './types';

/** The To-dos tab's Chief of Staff chat: one persistent thread that never shows in Chats. Main has the same id. */
export const TODO_CHAT_ID = 'todo-chat';
/** Sent as `topic` on every message from that chat, so Chief of Staff knows it's about to-dos. */
export const TODO_CHAT_TOPIC = 'todo-chat';
/** The Follow-ups tab's chat, the same way. */
export const FOLLOWUP_CHAT_ID = 'followup-chat';
export const FOLLOWUP_CHAT_TOPIC = 'followup-chat';

/** Recently done items sent along, so Chief of Staff can reopen one Noah names. */
const RECENTLY_DONE = 10;

/** Ids and titles of a tab's items, sent with each message from its chat, so Chief of Staff can act on one Noah names. */
export interface ChatItems {
  open: { id: string; title: string; priority?: Todo['priority']; quick?: true; person?: string }[];
  recently_done: { id: string; title: string; done_at: string; person?: string }[];
}

export function chatItems(all: readonly Todo[], followups: boolean): ChatItems {
  const who = (t: Todo) => (followups && t.person ? { person: t.person } : {});
  const items = all.filter((t) => !t.dropped_at);
  return {
    open: items
      .filter((t) => !t.done_at)
      .map((t) => ({ id: t.id, title: t.title, ...(followups ? who(t) : { priority: t.priority, ...(t.quick ? { quick: true as const } : {}) }) })),
    recently_done: items
      .filter((t): t is Todo & { done_at: string } => !!t.done_at)
      .sort((a, b) => Date.parse(b.done_at) - Date.parse(a.done_at))
      .slice(0, RECENTLY_DONE)
      .map((t) => ({ id: t.id, title: t.title, done_at: t.done_at, ...who(t) })),
  };
}

/** A description link to a chat message: grok://thread/<threadId>[/<messageId>]. */
export function parseThreadHref(href: string): { threadId: string; messageId?: string } | null {
  const m = /^grok:\/\/thread\/([^/?#]+)(?:\/([^/?#]+))?$/.exec(href);
  if (!m) return null;
  return m[2] ? { threadId: decodeURIComponent(m[1]), messageId: decodeURIComponent(m[2]) } : { threadId: decodeURIComponent(m[1]) };
}

/** "Check Progress" in Detail: ask Chief of Staff about this open to-do, by title, id, and source link if it has one. */
export function checkProgressText(todo: Pick<Todo, 'id' | 'title' | 'links'>): string {
  const source = threadLink(todo);
  const link = source ? ` Source: grok://thread/${source.threadId}${source.messageId ? `/${source.messageId}` : ''}.` : '';
  return `Check progress on this to-do: "${todo.title}" (id: ${todo.id}).${link} Please check whether it's completed or what its current status is.`;
}

/** "New chat" in Detail: the item quoted, then a blank line for Noah's question. */
export function newChatDraft(todo: Todo): string {
  const label = todo.person !== undefined ? `Follow-up${todo.person ? ` with ${todo.person}` : ''}` : 'To-do';
  const lines = [`${label}: ${todo.title}`, ...(todo.description?.trim() ? todo.description.trim().split('\n') : [])];
  return `${lines.map((line) => (line.trim() ? `> ${line}` : '>')).join('\n')}\n\n`;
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

/** Chats' Conversations list. Same min and max as the To-dos list; the default stays the old 300px. */
export const CHATS_LIST = { key: 'grok-chats-list-width', min: 320, initial: 300, max: 1400 };

export function clampChatsListWidth(width: number): number {
  return Math.round(Math.max(CHATS_LIST.min, Math.min(width, CHATS_LIST.max)));
}

export function loadChatsListWidth(): number {
  const saved = Number(localStorage.getItem(CHATS_LIST.key));
  return Number.isFinite(saved) && saved > 0 ? clampChatsListWidth(saved) : CHATS_LIST.initial;
}

export function saveChatsListWidth(width: number) {
  localStorage.setItem(CHATS_LIST.key, String(width));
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
