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

type AttentionFields = Pick<Message, 'author' | 'kind' | 'text' | 'needsReply' | 'status' | 'notAddressed'>;

/**
 * Whether one message counts toward needs attention; a message never counts twice.
 * - Noah's "not addressed" flag on a bot message: counts until he unmarks it, even after he replies.
 * - Open decision: counts until answered.
 * - Bot question (needs_reply or a "?" line): counts until Noah sends anything later in the thread.
 */
export function needsAttention(message: AttentionFields, repliedAfter: boolean): boolean {
  if (message.author === 'bot' && message.notAddressed === true) return true;
  if (message.kind === 'decision') return message.status.type === 'decision' && !message.status.answered;
  return !repliedAfter && needsReply(message);
}
