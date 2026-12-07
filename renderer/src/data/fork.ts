import type { AppState, ForkOrigin, ForkedMessage, Message, Thread } from './types';

/** Keeps a forked thread's first message a sensible size; the oldest turns go first. */
export const FORK_CONTEXT_MAX = 20000;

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

/** Until one of Noah's messages in the fork is sending or sent, each send carries the copied history. */
export function needsForkContext(thread: Thread | undefined, messages: Message[], messageId: string): boolean {
  if (!thread?.forkedFrom) return false;
  return !messages.some(
    (m) => m.threadId === thread.id && m.author === 'me' && m.id !== messageId && (m.delivery === 'sending' || m.delivery === 'sent'),
  );
}

const speaker = (m: ForkedMessage) => (m.author === 'me' ? 'Noah' : m.from || 'Chief of Staff');

/** The copied history as role-labeled turns ahead of Noah's message, since the fork is a new thread to the bot. */
export function withForkContext(text: string, origin: ForkOrigin): string {
  const turns = origin.messages.map((m) => `${speaker(m)}: ${m.text.trim()}`);
  let dropped = 0;
  while (turns.length > 1 && turns.join('\n\n').length > FORK_CONTEXT_MAX) {
    turns.shift();
    dropped++;
  }
  const head = `Context: forked from the thread "${origin.title}"; prior conversation:`;
  const note = dropped ? [`(${dropped} earlier message${dropped === 1 ? '' : 's'} left out)`] : [];
  return [head, ...note, ...turns, `Noah's new message:\n${text}`].join('\n\n');
}
