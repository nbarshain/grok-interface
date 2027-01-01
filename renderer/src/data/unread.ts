import type { Message, Thread } from './types';

type Data = { threads: Thread[]; messages: Message[] };

const isUnreadFyi = (m: Message) => m.kind === 'fyi' && m.status.type === 'fyi' && !m.status.read;

function withoutUnread(m: Message): Message {
  const { unread: _, ...rest } = m;
  return rest;
}

/** Unread when Noah marked it so, or when it holds a reply or FYI he hasn't seen yet. */
export function isThreadUnread(data: Data, threadId: string): boolean {
  return (
    data.threads.some((t) => t.id === threadId && t.markedUnread) ||
    data.messages.some((m) => m.threadId === threadId && (m.unread || isUnreadFyi(m)))
  );
}

/** Replies seen in place (they landed, or the window came back, while Noah had the thread open). */
export function readReplies<T extends Data>(data: T, threadId: string): T {
  if (!data.messages.some((m) => m.threadId === threadId && m.unread)) return data;
  return { ...data, messages: data.messages.map((m) => (m.threadId === threadId && m.unread ? withoutUnread(m) : m)) };
}

/**
 * Marking unread only sets the thread flag; marking read also reads its FYIs, as opening the thread does. Arrays
 * with nothing to change stay the same objects (and so does data), so opening a read thread recomputes nothing.
 */
export function setThreadUnread<T extends Data>(data: T, threadId: string, unread: boolean): T {
  if (unread) {
    return { ...data, threads: data.threads.map((t) => (t.id === threadId ? { ...t, markedUnread: true } : t)) };
  }
  const threads = data.threads.some((t) => t.id === threadId && t.markedUnread)
    ? data.threads.map((t) => {
        if (t.id !== threadId || !t.markedUnread) return t;
        const { markedUnread: _, ...rest } = t;
        return rest;
      })
    : data.threads;
  const messages = data.messages.some((m) => m.threadId === threadId && (m.unread || isUnreadFyi(m)))
    ? data.messages.map((m) => {
        if (m.threadId !== threadId) return m;
        if (isUnreadFyi(m)) return { ...m, status: { type: 'fyi' as const, read: true } };
        return m.unread ? withoutUnread(m) : m;
      })
    : data.messages;
  return threads === data.threads && messages === data.messages ? data : { ...data, threads, messages };
}

/** Inbox updates carry main's copy of a thread; the flag is set locally and may not be saved yet. */
export function keepLocalUnread(local: Thread, incoming: Thread): Thread {
  const { markedUnread: _, ...rest } = incoming;
  return local.markedUnread ? { ...rest, markedUnread: true } : rest;
}
