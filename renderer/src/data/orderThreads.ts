import type { Thread } from './types';

/** Sidebar order: threads with open decisions first, then within each group newest activity first (ties by id). */
export function orderThreads(
  threads: Thread[],
  getDecisionCount: (threadId: string) => number,
  getLastMessageAt: (threadId: string) => number | undefined,
): Thread[] {
  const activity = new Map(threads.map((t) => [t.id, getLastMessageAt(t.id) ?? t.createdAt]));
  const open = new Map(threads.map((t) => [t.id, getDecisionCount(t.id) > 0]));
  return [...threads].sort((a, b) => {
    if (open.get(a.id) !== open.get(b.id)) return open.get(a.id) ? -1 : 1;
    const diff = activity.get(b.id)! - activity.get(a.id)!;
    if (diff) return diff;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/** Pinned threads first, then the rest. Both keep the order they already have. */
export function splitPinned(ordered: Thread[]): { pinned: Thread[]; rest: Thread[] } {
  return { pinned: ordered.filter((t) => t.pinned), rest: ordered.filter((t) => !t.pinned) };
}

/** Sidebar menu labels; Pin is always last. */
export function threadMenuLabels(unread: boolean, pinned: boolean): [string, string] {
  return [unread ? 'Mark as read' : 'Mark as unread', pinned ? 'Unpin Conversation' : 'Pin Conversation'];
}

/** Inbox copies of a thread must not drop a local pin, or restore one after unpin. */
export function keepLocalPin(local: Thread, incoming: Thread): Thread {
  const { pinned: _, ...rest } = incoming;
  return local.pinned ? { ...rest, pinned: true } : rest;
}
