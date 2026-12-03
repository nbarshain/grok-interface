import type { Message, Thread } from './types';

type Data = { threads: Thread[]; messages: Message[] };

const isUnreadFyi = (m: Message) => m.kind === 'fyi' && m.status.type === 'fyi' && !m.status.read;

/** Unread when Noah marked it so, or when it holds an FYI he hasn't opened yet. */
export function isThreadUnread(data: Data, threadId: string): boolean {
  return (
    data.threads.some((t) => t.id === threadId && t.markedUnread) ||
    data.messages.some((m) => m.threadId === threadId && isUnreadFyi(m))
  );
}

/** Marking unread only sets the thread flag; marking read also reads its FYIs, as opening the thread does. */
export function setThreadUnread<T extends Data>(data: T, threadId: string, unread: boolean): T {
  if (unread) {
    return { ...data, threads: data.threads.map((t) => (t.id === threadId ? { ...t, markedUnread: true } : t)) };
  }
  const threads = data.threads.map((t) => {
    if (t.id !== threadId || !t.markedUnread) return t;
    const { markedUnread: _, ...rest } = t;
    return rest;
  });
  const messages = data.messages.map((m) =>
    m.threadId === threadId && isUnreadFyi(m) ? { ...m, status: { type: 'fyi' as const, read: true } } : m
  );
  return { ...data, threads, messages };
}

/** Inbox updates carry main's copy of a thread; the flag is set locally and may not be saved yet. */
export function keepLocalUnread(local: Thread, incoming: Thread): Thread {
  const { markedUnread: _, ...rest } = incoming;
  return local.markedUnread ? { ...rest, markedUnread: true } : rest;
}
