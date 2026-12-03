import type { Message } from './types';

/** True when a line ends in "?" once fenced and inline code are removed. */
export function asksQuestion(text: string): boolean {
  const prose = text
    .replace(/^(```|~~~)[^\n]*\n[\s\S]*?(^\1[^\n]*$|(?![\s\S]))/gm, '')
    .replace(/`[^`\n]*`/g, '');
  return prose.split('\n').some((line) => line.trim().endsWith('?'));
}

/** Bot (non-decision) messages that ask Noah something: flagged by the bot, or detected from the text. */
export function needsReply(message: Pick<Message, 'author' | 'kind' | 'text' | 'needsReply'>): boolean {
  if (message.author !== 'bot' || message.kind === 'decision') return false;
  return message.needsReply === true || asksQuestion(message.text);
}

type ReplyFields = Pick<Message, 'threadId' | 'author' | 'createdAt'>;

/** When Noah last wrote in each thread; one pass, so callers can check many messages cheaply. */
export function lastReplyTimes(messages: ReplyFields[]): Map<string, number> {
  const times = new Map<string, number>();
  for (const r of messages) {
    if (r.author === 'me' && r.createdAt > (times.get(r.threadId) ?? -Infinity)) times.set(r.threadId, r.createdAt);
  }
  return times;
}

/** Noah sent a message in the thread after this one, given lastReplyTimes. */
export function repliedSince(replies: Map<string, number>, message: Pick<Message, 'threadId' | 'createdAt'>): boolean {
  return (replies.get(message.threadId) ?? -Infinity) > message.createdAt;
}

/** Noah sent a message in the thread after this one. */
export function repliedAfter(messages: ReplyFields[], message: Pick<Message, 'threadId' | 'createdAt'>): boolean {
  return repliedSince(lastReplyTimes(messages), message);
}

type AutoFields = Pick<Message, 'author' | 'kind' | 'text' | 'needsReply' | 'status'>;
type NotAddressedFields = AutoFields & Pick<Message, 'notAddressed' | 'markedAddressed'>;

/**
 * The automatic rules:
 * - Open decision: until answered.
 * - Bot question (needs_reply or a "?" line): until Noah sends anything later in the thread.
 */
export function autoNotAddressed(message: AutoFields, repliedAfter: boolean): boolean {
  if (message.author !== 'bot') return false;
  if (message.kind === 'decision') return message.status.type === 'decision' && !message.status.answered;
  return !repliedAfter && needsReply(message);
}

/**
 * "Not addressed" (pill, flagged colors, panel card), and counts once toward needs attention.
 * - Noah's manual flag: until he unmarks it, even after he replies.
 * - Otherwise the automatic rules, unless he marked it addressed early (markedAddressed).
 */
export function isNotAddressed(message: NotAddressedFields, repliedAfter: boolean): boolean {
  if (message.author !== 'bot') return false;
  if (message.notAddressed === true) return true;
  return message.markedAddressed !== true && autoNotAddressed(message, repliedAfter);
}
