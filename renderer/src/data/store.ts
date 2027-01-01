import { attentionCount, lastReplyTimes, repliedSince } from './needsReply.ts';
import { unfinishedTicketCount } from './threadFiles.ts';
import type { Thread, Message, AppState } from './types';

function createMessage(
  id: string,
  threadId: string,
  author: 'me' | 'bot',
  kind: 'fyi' | 'decision' | 'chat',
  text: string,
  options?: string[]
): Message {
  return {
    id,
    threadId,
    author,
    kind,
    text,
    createdAt: Date.now(),
    status:
      kind === 'fyi'
        ? { type: 'fyi', read: false }
        : kind === 'decision'
        ? { type: 'decision', answered: false }
        : { type: 'chat' },
    options,
  };
}

export function createInitialState(): AppState {
  const thread1: Thread = {
    id: 't1',
    title: 'Product launch approval',
    createdAt: Date.now() - 86400000,
  };
  const thread2: Thread = {
    id: 't2',
    title: 'Weekly status update',
    createdAt: Date.now() - 43200000,
  };
  const thread3: Thread = {
    id: 't3',
    title: 'Budget review needed',
    createdAt: Date.now() - 7200000,
  };

  const messages: Message[] = [
    createMessage(
      'm1',
      't1',
      'bot',
      'decision',
      'The marketing team has prepared the launch materials. Should we proceed with the product launch on Friday?',
      ['Approve launch', 'Delay by one week', 'Request changes']
    ),
    createMessage(
      'm2',
      't1',
      'me',
      'chat',
      'What specific materials are ready?'
    ),
    createMessage(
      'm3',
      't1',
      'bot',
      'chat',
      'We have the landing page, email campaign (3 sequences), social media posts, and press kit ready for review.'
    ),
    createMessage(
      'm4',
      't2',
      'bot',
      'fyi',
      'The development team completed 8 of 10 planned tasks this week. Two items moved to next sprint.'
    ),
    createMessage(
      'm5',
      't2',
      'bot',
      'fyi',
      'All critical bugs from last release have been resolved and deployed to production.'
    ),
    createMessage(
      'm6',
      't3',
      'bot',
      'decision',
      'Q4 budget is tracking 12% over planned spend. Should we reduce discretionary spending or request additional allocation?',
      ['Reduce spending', 'Request more budget', 'Review line items first']
    ),
  ];

  return {
    threads: [thread1, thread2, thread3],
    messages,
    selectedThreadId: null,
  };
}

export function getThreadMessages(state: AppState, threadId: string): Message[] {
  return state.messages
    .filter((m) => m.threadId === threadId)
    .sort((a, b) => a.createdAt - b.createdAt);
}

export interface ThreadSummary {
  /** Newest by createdAt; of equal times, the later one in the store (as getThreadMessages' last). */
  last: Message;
  /** Holds a reply or FYI Noah hasn't seen (isThreadUnread without the manual flag). */
  unreadMessages: boolean;
}

/** One pass over the store for the sidebar rows, instead of scanning every message once per row. */
export function threadSummaries(messages: Message[]): Map<string, ThreadSummary> {
  const byThread = new Map<string, ThreadSummary>();
  for (const m of messages) {
    const unread = !!m.unread || (m.kind === 'fyi' && m.status.type === 'fyi' && !m.status.read);
    const s = byThread.get(m.threadId);
    if (!s) byThread.set(m.threadId, { last: m, unreadMessages: unread });
    else {
      if (m.createdAt >= s.last.createdAt) s.last = m;
      if (unread) s.unreadMessages = true;
    }
  }
  return byThread;
}

export interface AttentionCounts {
  byThread: Map<string, number>;
  total: number;
}

/**
 * Not addressed messages (manual or automatic) per thread and in total; a shown question card counts once per open
 * box. Unfinished tickets are counted separately by ticketCounts.
 */
export function attentionCounts(messages: Message[]): AttentionCounts {
  const replies = lastReplyTimes(messages);
  const byThread = new Map<string, number>();
  let total = 0;
  for (const m of messages) {
    const n = attentionCount(m, repliedSince(replies, m));
    if (!n) continue;
    byThread.set(m.threadId, (byThread.get(m.threadId) ?? 0) + n);
    total += n;
  }
  return { byThread, total };
}

/**
 * Left-rail count for one AI pane chat: not-addressed messages, plus unread replies that those don't already count.
 * Opening the tab clears the unread part; not-addressed messages stay until answered.
 */
export function paneTabCount(messages: Message[]): number {
  const attention = attentionCounts(messages);
  const replies = lastReplyTimes(messages);
  let extra = 0;
  for (const m of messages) {
    const unread = m.unread === true || (m.kind === 'fyi' && m.status.type === 'fyi' && !m.status.read);
    if (unread && attentionCount(m, repliedSince(replies, m)) === 0) extra += 1;
  }
  return attention.total + extra;
}

/**
 * Unfinished tickets per thread and in total. Plans and notes don't count. A thread that was deleted, or a pane
 * chat (`todo-chat` / `followup-chat`), adds nothing. The same ticket is never counted twice.
 */
export function ticketCounts(messages: Message[], threads: Pick<Thread, 'id' | 'fileStatuses'>[] = []): AttentionCounts {
  const byId = new Map<string, Pick<Message, 'threadId' | 'text'>[]>();
  for (const m of messages) {
    const list = byId.get(m.threadId);
    if (list) list.push(m);
    else byId.set(m.threadId, [m]);
  }
  const byThread = new Map<string, number>();
  let total = 0;
  for (const thread of threads) {
    if (thread.id === 'todo-chat' || thread.id === 'followup-chat') continue;
    const n = unfinishedTicketCount(thread, byId.get(thread.id) ?? []);
    if (!n) continue;
    byThread.set(thread.id, n);
    total += n;
  }
  return { byThread, total };
}
