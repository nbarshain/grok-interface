import { draftPreviewText } from './messageDrafts.ts';
import type { Message, ReplyRef } from './types';

export const REPLY_TEXT_MAX = 1500;
const QUOTE_LINES = 3;
const QUOTE_LINE_MAX = 200;

const truncate = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

export function replyRef(message: Pick<Message, 'id' | 'author' | 'from' | 'text'>): ReplyRef {
  return {
    id: message.id,
    from: message.author === 'me' ? 'Noah' : message.from || 'Bot',
    text: truncate(message.text, REPLY_TEXT_MAX),
  };
}

const contentLines = (text: string) =>
  draftPreviewText(text)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

const plainLine = (line: string) =>
  line
    .replace(/^#{1,6}(?:\s+|$)/, '')
    .replace(/^>\s?/, '')
    .replace(/^(?:[-*+]|\d+[.)])(?:\s+|$)/, '')
    .replace(/\*\*|__|`/g, '')
    .trim();

/** First lines with content, markdown markers removed, for the composer chip and the quote on a sent reply. */
export function previewLines(text: string, count = 2): string[] {
  return contentLines(text).map(plainLine).filter(Boolean).slice(0, count);
}

/** Markdown quote of the first few lines, so a receiver that ignores reply_to still sees the context. */
export function quoteBlock(ref: ReplyRef): string {
  const lines = contentLines(ref.text);
  const quoted = lines.slice(0, QUOTE_LINES).map((l) => `> ${truncate(l, QUOTE_LINE_MAX)}`);
  if (lines.length > QUOTE_LINES) quoted.push('> …');
  return [`> ${ref.from} wrote:`, ...quoted].join('\n');
}

export function outboundMessage(text: string, ref?: ReplyRef): string {
  return ref ? `${quoteBlock(ref)}\n\n${text}` : text;
}
