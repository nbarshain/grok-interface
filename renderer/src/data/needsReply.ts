import type { Message } from './types';
import { hasQuestionCard, openQuestions } from './questionItems.ts';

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

type ReplyFields = Pick<Message, 'threadId' | 'author' | 'createdAt' | 'answersFor'>;

/**
 * When Noah last wrote in each thread; one pass, so callers can check many messages cheaply.
 * Answers sent from question boxes only answer those boxes, so they don't count.
 */
export function lastReplyTimes(messages: ReplyFields[]): Map<string, number> {
  const times = new Map<string, number>();
  for (const r of messages) {
    if (r.author !== 'me' || r.answersFor !== undefined) continue;
    if (r.createdAt > (times.get(r.threadId) ?? -Infinity)) times.set(r.threadId, r.createdAt);
  }
  return times;
}

/** Noah sent a message in the thread after this one, given lastReplyTimes. */
export function repliedSince(replies: Map<string, number>, message: Pick<Message, 'threadId' | 'createdAt'>): boolean {
  return (replies.get(message.threadId) ?? -Infinity) > message.createdAt;
}

/** Noah sent a message in the thread after this one (question-box answers don't count). */
export function repliedAfter(messages: ReplyFields[], message: Pick<Message, 'threadId' | 'createdAt'>): boolean {
  return repliedSince(lastReplyTimes(messages), message);
}

type CardFields = Pick<Message, 'author' | 'kind' | 'text' | 'answers' | 'notAddressed' | 'markedAddressed'>;

/**
 * A question card shows while it has open boxes and the message still needs addressing:
 * flagged "not addressed", or no later reply and not marked addressed.
 */
export function questionCardShown(message: CardFields, repliedAfter: boolean): boolean {
  if (openQuestions(message).length === 0) return false;
  return message.notAddressed === true || (!repliedAfter && message.markedAddressed !== true);
}

type AutoFields = Pick<Message, 'author' | 'kind' | 'text' | 'needsReply' | 'status' | 'answers'>;
type NotAddressedFields = AutoFields & Pick<Message, 'notAddressed' | 'markedAddressed'>;

/**
 * The automatic rules:
 * - Message with a question card: until every box is answered or Noah sends a normal message later in the thread.
 * - Open decision: until answered.
 * - Bot question (needs_reply or a "?" line): until Noah sends a normal message later in the thread.
 */
export function autoNotAddressed(message: AutoFields, repliedAfter: boolean): boolean {
  if (message.author !== 'bot') return false;
  if (hasQuestionCard(message)) return !repliedAfter && openQuestions(message).length > 0;
  if (message.kind === 'decision') return message.status.type === 'decision' && !message.status.answered;
  return !repliedAfter && needsReply(message);
}

/**
 * "Not addressed" (pill, flagged colors, panel card).
 * - Noah's manual flag: until he unmarks it, even after he replies.
 * - Otherwise the automatic rules, unless he marked it addressed early (markedAddressed).
 */
export function isNotAddressed(message: NotAddressedFields, repliedAfter: boolean): boolean {
  if (message.author !== 'bot') return false;
  if (message.notAddressed === true) return true;
  return message.markedAddressed !== true && autoNotAddressed(message, repliedAfter);
}

/** Needs attention for one message: 1 per open box while its question card shows, otherwise 1 if not addressed. */
export function attentionCount(message: NotAddressedFields, repliedAfter: boolean): number {
  if (message.author !== 'bot') return 0;
  if (questionCardShown(message, repliedAfter)) return openQuestions(message).length;
  return isNotAddressed(message, repliedAfter) ? 1 : 0;
}
