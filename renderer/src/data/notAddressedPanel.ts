import type { Message } from './types';
import { isNotAddressed, lastReplyTimes, repliedSince } from './needsReply.ts';

/** How long a card stays, marked addressed, before it fades out. */
export const ADDRESSED_LINGER_MS = 5000;
/** Must match the opacity transition on .na-card.fading in App.css. */
export const FADE_MS = 400;

const COLLAPSED_KEY = 'grok-na-panel-collapsed';

export interface PanelItem {
  message: Message;
  addressed: boolean;
}

type PanelFields = Pick<Message, 'id' | 'threadId' | 'author' | 'kind' | 'text' | 'needsReply' | 'status' | 'notAddressed' | 'markedAddressed' | 'answers' | 'answersFor' | 'createdAt'>;

/** Not addressed messages in this thread only (manual or automatic). */
export function flaggedIds(messages: PanelFields[], threadId: string | null): Set<string> {
  const replies = lastReplyTimes(messages);
  return new Set(messages.filter((m) => m.threadId === threadId && isNotAddressed(m, repliedSince(replies, m))).map((m) => m.id));
}

/** The thread's not addressed messages, plus recently addressed ones still lingering; oldest first. */
export function panelItems<M extends Pick<Message, 'id' | 'threadId' | 'author' | 'createdAt'>>(
  messages: M[],
  threadId: string | null,
  flagged: ReadonlySet<string>,
  lingering: ReadonlySet<string>,
): { message: M; addressed: boolean }[] {
  return messages
    .filter((m) => m.threadId === threadId && m.author === 'bot' && (flagged.has(m.id) || lingering.has(m.id)))
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
    .map((message) => ({ message, addressed: !flagged.has(message.id) }));
}

/** Ids that were flagged before and aren't now, i.e. were just marked addressed (or deleted). */
export function newlyAddressed(before: ReadonlySet<string>, now: ReadonlySet<string>): string[] {
  return [...before].filter((id) => !now.has(id));
}

export function parseCollapsed(saved: string | null): boolean {
  return saved === '1';
}

export function loadPanelCollapsed(): boolean {
  return parseCollapsed(localStorage.getItem(COLLAPSED_KEY));
}

export function savePanelCollapsed(collapsed: boolean) {
  if (collapsed) localStorage.setItem(COLLAPSED_KEY, '1');
  else localStorage.removeItem(COLLAPSED_KEY);
}
