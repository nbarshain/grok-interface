import type { BotPayload } from './types';

/** The To-dos tab's Chief of Staff chat: one persistent thread that never shows in Chats. Main has the same id. */
export const TODO_CHAT_ID = 'todo-chat';
/** Sent as `topic` on every message from that chat, so Chief of Staff knows it's about to-dos. */
export const TODO_CHAT_TOPIC = 'todo-chat';
/** The Follow-ups tab's chat, the same way. */
export const FOLLOWUP_CHAT_ID = 'followup-chat';
export const FOLLOWUP_CHAT_TOPIC = 'followup-chat';

export type TodoPane = 'detail' | 'chat';
const PANE_KEY = 'grok-todo-pane';

export function loadTodoPane(): TodoPane {
  return localStorage.getItem(PANE_KEY) === 'chat' ? 'chat' : 'detail';
}

export function saveTodoPane(pane: TodoPane) {
  localStorage.setItem(PANE_KEY, pane);
}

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

const LIST_WIDTH_KEY = 'grok-todo-list-width';
export const LIST_DEFAULT_WIDTH = 440;
const LIST_MIN_WIDTH = 300;
const PANE_MIN_WIDTH = 360;

/** The list keeps 300px and leaves the pane at least 360px of the tab's width. */
export function clampListWidth(width: number, total: number): number {
  return Math.round(Math.max(LIST_MIN_WIDTH, Math.min(width, total - PANE_MIN_WIDTH)));
}

export function loadListWidth(): number {
  const saved = Number(localStorage.getItem(LIST_WIDTH_KEY));
  return Number.isFinite(saved) && saved > 0 ? saved : LIST_DEFAULT_WIDTH;
}

export function saveListWidth(width: number) {
  localStorage.setItem(LIST_WIDTH_KEY, String(width));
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
