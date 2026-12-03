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
