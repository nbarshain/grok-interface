import { todoTitleFromText } from './todos.ts';
import type { AppState, ForkOrigin, ForkedMessage, Message, Thread } from './types';

/** Copied history at most this long is inlined after Noah's message; longer history goes to a file, never truncated. */
export const FORK_INLINE_MAX = 4000;

const copy = (m: Message | ForkedMessage): ForkedMessage => ({
  id: m.id,
  author: m.author,
  ...(m.from ? { from: m.from } : {}),
  text: m.text,
  createdAt: m.createdAt,
});

/**
 * A new thread holding everything up to and including the message: a fork of a fork keeps its copied history too.
 * The original thread is left alone.
 */
export function forkThread(state: Pick<AppState, 'threads' | 'messages'>, messageId: string, now: number): Thread | null {
  const target = state.messages.find((m) => m.id === messageId);
  const parent = target && state.threads.find((t) => t.id === target.threadId);
  if (!target || !parent) return null;
  const own = state.messages
    .filter((m) => m.threadId === parent.id && m.createdAt <= target.createdAt)
    .sort((a, b) => a.createdAt - b.createdAt);
  const origin: ForkOrigin = {
    threadId: parent.id,
    title: parent.title,
    messages: [...(parent.forkedFrom?.messages ?? []), ...own].map(copy),
  };
  return { id: `t${now}`, title: `${parent.title} (fork)`, createdAt: now, forkedFrom: origin };
}

/**
 * A new Chats thread seeded with only this one message, copied read-only above the divider.
 * Used from the To-do and Follow-up chats, which are not in state.threads. The original chat is left alone.
 */
export function startThreadFromMessage(
  state: Pick<AppState, 'messages'>,
  messageId: string,
  now: number,
  origin: { threadId: string; title: string },
): Thread | null {
  const target = state.messages.find((m) => m.id === messageId);
  if (!target || target.threadId !== origin.threadId) return null;
  return {
    id: `t${now}`,
    title: todoTitleFromText(target.text) || 'New discussion',
    createdAt: now,
    forkedFrom: { threadId: origin.threadId, title: origin.title, messages: [copy(target)] },
  };
}

/** Until one of Noah's messages in the fork is sending or sent, each send carries the copied history. */
export function needsForkContext(thread: Thread | undefined, messages: Message[], messageId: string): boolean {
  if (!thread?.forkedFrom) return false;
  return !messages.some(
    (m) => m.threadId === thread.id && m.author === 'me' && m.id !== messageId && (m.delivery === 'sending' || m.delivery === 'sent'),
  );
}

const speaker = (m: ForkedMessage) => (m.author === 'me' ? 'Noah' : m.from || 'Chief of Staff');

/** The copied history as role-labeled turns, complete. */
export function forkHistory(origin: ForkOrigin): string {
  return origin.messages.map((m) => `${speaker(m)}: ${m.text.trim()}`).join('\n\n');
}

/** The markdown written to disk when the history is too long to inline. */
export function forkMarkdown(origin: ForkOrigin): string {
  return `# Forked from "${origin.title}"\n\n${forkHistory(origin)}\n`;
}

export interface ForkSend {
  /** Noah's new message first. Short history follows it; long history is only a note once the file path is known. */
  message: string;
  forked_from: { thread_id: string; title: string };
  /** Set when the history is longer than FORK_INLINE_MAX: the full markdown to save, untruncated. */
  markdown?: string;
}

/**
 * The first send in a forked thread. Noah's message always comes first, so a size cap can't cut it off.
 * Short history is inlined after it. Long history is returned as markdown for the caller to save.
 */
export function withForkContext(text: string, origin: ForkOrigin): ForkSend {
  const history = forkHistory(origin);
  const forked_from = { thread_id: origin.threadId, title: origin.title };
  if (history.length <= FORK_INLINE_MAX) {
    return {
      message: `${text}\n\n---\nContext: forked from the thread "${origin.title}"; prior conversation:\n\n${history}`,
      forked_from,
    };
  }
  return { message: text, forked_from, markdown: forkMarkdown(origin) };
}

/** After the long history is saved, the one-line pointer that follows Noah's message. */
export function forkFileNote(title: string, filePath: string): string {
  return `[Context: forked from "${title}"; full prior conversation saved to ${filePath}]`;
}
