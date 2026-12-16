export interface FindOptions {
  matchCase: boolean;
  wholeWord: boolean;
  regex: boolean;
}

export interface TextMatch {
  start: number;
  end: number;
}

const WORD = /[\p{L}\p{N}_]/u;
const isWordAt = (text: string, i: number) => i >= 0 && i < text.length && WORD.test(text[i]);
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Every non-empty match of `query` in `text`, like Monaco's find; an invalid regex finds nothing. */
export function findMatches(text: string, query: string, opts: FindOptions): TextMatch[] {
  if (!query) return [];
  let re: RegExp;
  try {
    re = new RegExp(opts.regex ? query : escapeRegExp(query), `gu${opts.matchCase ? '' : 'i'}`);
  } catch {
    return [];
  }
  const matches: TextMatch[] = [];
  for (const m of text.matchAll(re)) {
    const start = m.index;
    const end = start + m[0].length;
    if (end === start) continue;
    if (opts.wholeWord && (isWordAt(text, start - 1) || isWordAt(text, end))) continue;
    matches.push({ start, end });
  }
  return matches;
}

/** The next (+1) or previous (-1) match, wrapping around. */
export function stepMatch(index: number, count: number, dir: 1 | -1): number {
  return count ? (((index + dir) % count) + count) % count : -1;
}

/** Monaco's count: "3 of 7", "No results", or nothing before a query is typed. */
export function matchCountLabel(index: number, count: number, query: string): string {
  if (!query) return '';
  return count ? `${index + 1} of ${count}` : 'No results';
}

export function isFindShortcut(e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }): boolean {
  return (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'f';
}

/**
 * The text of each piece, joined with "\n" where a new block starts, so a match can't run from one
 * paragraph into the next. `starts[i]` is where piece i begins in the joined text.
 */
export function joinPieces(pieces: { text: string; newBlock: boolean }[]): { text: string; starts: number[] } {
  let text = '';
  const starts: number[] = [];
  pieces.forEach((p, i) => {
    if (i > 0 && p.newBlock) text += '\n';
    starts.push(text.length);
    text += p.text;
  });
  return { text, starts };
}

/** Which piece and offset a position in the joined text falls in; a position on a separator belongs to the next piece. */
export function locate(starts: number[], lengths: number[], pos: number): { piece: number; offset: number } {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= pos) lo = mid;
    else hi = mid - 1;
  }
  return { piece: lo, offset: Math.min(pos - starts[lo], lengths[lo]) };
}

/** A match as [first piece, offset in it, last piece, offset in it]. */
export type PieceRange = [number, number, number, number];

/** Matches in text split into pieces (text nodes), as positions in those pieces. */
export function pieceMatches(pieces: { text: string; newBlock: boolean }[], query: string, opts: FindOptions): PieceRange[] {
  const { text, starts } = joinPieces(pieces);
  const lengths = pieces.map((p) => p.text.length);
  return findMatches(text, query, opts).map((m) => {
    const a = locate(starts, lengths, m.start);
    const b = locate(starts, lengths, m.end);
    return [a.piece, a.offset, b.piece, b.offset];
  });
}
