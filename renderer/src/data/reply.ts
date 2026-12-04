import { draftPreviewText } from './messageDrafts.ts';
import type { Message, ReplyRef } from './types';

/** Cap on the replied-to text, both in reply_to.text and in the quote, which is built from it. */
export const REPLY_TEXT_MAX = 8000;
export const TRUNCATED_MARK = '…(truncated)';

const capped = (text: string) =>
  text.length > REPLY_TEXT_MAX ? `${text.slice(0, REPLY_TEXT_MAX - TRUNCATED_MARK.length - 1)}\n${TRUNCATED_MARK}` : text;

export function replyRef(message: Pick<Message, 'id' | 'author' | 'from' | 'text'>): ReplyRef {
  return {
    id: message.id,
    from: message.author === 'me' ? 'Noah' : message.from || 'Bot',
    text: capped(message.text),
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

/**
 * The whole replied-to message as a markdown quote. Chief of Staff reads only the message text, and the original
 * may already be out of its recent context. Draft blocks are left out: a draft Send quotes its own body.
 */
export function quoteBlock(ref: ReplyRef): string {
  const lines = draftPreviewText(ref.text).replace(/^(?:[ \t]*\n)+/, '').trimEnd().split('\n');
  return [`${ref.from} wrote:`, ...lines].map((line) => (line.trim() ? `> ${line}` : '>')).join('\n');
}

export function outboundMessage(text: string, ref?: ReplyRef): string {
  return ref ? `${quoteBlock(ref)}\n\n${text}` : text;
}
