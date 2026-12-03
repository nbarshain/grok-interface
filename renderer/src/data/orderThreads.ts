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
