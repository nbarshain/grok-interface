import { draftPreviewText } from './messageDrafts.ts';
import { FORK_INLINE_MAX } from './fork.ts';
import type { Message, ReplyRef } from './types';

/** Same inline budget as fork history: the whole outbound text, quote included. */
export const REPLY_INLINE_MAX = FORK_INLINE_MAX;
/** `reply_to.text` preview when the full message is in `reply_context_file`. */
export const REPLY_PREVIEW_MAX = 300;

export function replyRef(message: Pick<Message, 'id' | 'author' | 'from' | 'text'>): ReplyRef {
  return {
    id: message.id,
    from: message.author === 'me' ? 'Noah' : message.from || 'Bot',
    text: message.text,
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

/** Noah's text, then the quote after a divider. */
export function replyInline(text: string, ref: ReplyRef): string {
  return `${text}\n\n---\n${quoteBlock(ref)}`;
}

export function replyNeedsFile(text: string, ref: ReplyRef): boolean {
  return replyInline(text, ref).length > REPLY_INLINE_MAX;
}

/** Full replied-to message written when the inline quote would pass the budget. */
export function replyMarkdown(ref: ReplyRef): string {
  return `${draftPreviewText(ref.text)}\n`;
}

export function replyFileNote(from: string): string {
  return `(Replying to ${from}'s message; full text in reply_context_file)`;
}

export function replyPreview(text: string): string {
  return text.length <= REPLY_PREVIEW_MAX ? text : text.slice(0, REPLY_PREVIEW_MAX);
}

/** `reply_to` for the webhook: full text when the quote is inlined, otherwise a short preview plus the file path. */
export function payloadReplyTo(ref: ReplyRef, filePath?: string): ReplyRef {
  if (!filePath) return { id: ref.id, from: ref.from, text: ref.text };
  return { id: ref.id, from: ref.from, text: `${replyPreview(ref.text)}\n\n${filePath}` };
}

/**
 * Noah's text always comes first, so a size cap can't cut it off. A short quote follows after `---`.
 * A long quote is left out here; the caller saves the full message and adds the file note.
 */
export function outboundMessage(text: string, ref?: ReplyRef): string {
  if (!ref) return text;
  return replyNeedsFile(text, ref) ? text : replyInline(text, ref);
}
