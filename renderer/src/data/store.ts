import { needsReply } from './needsReply';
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

const isOpenDecision = (m: Message) => m.kind === 'decision' && m.status.type === 'decision' && !m.status.answered;

/** A question stays open until Noah sends anything later in the same thread. */
const isOpenQuestion = (state: AppState, m: Message) =>
  needsReply(m) &&
  !state.messages.some((r) => r.threadId === m.threadId && r.author === 'me' && r.createdAt > m.createdAt);

const needsAttention = (state: AppState, m: Message) => isOpenDecision(m) || isOpenQuestion(state, m);

/** Open decisions plus unanswered bot questions in one thread. */
export function getAttentionCount(state: AppState, threadId: string): number {
  return state.messages.filter((m) => m.threadId === threadId && needsAttention(state, m)).length;
}

export function getTotalAttention(state: AppState): number {
  return state.messages.filter((m) => needsAttention(state, m)).length;
}
