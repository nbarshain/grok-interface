import type { Message, Thread } from './types';

export const SEARCH_LIMIT = 50;
const SNIPPET_BEFORE = 30;
const SNIPPET_AFTER = 70;

export interface SearchHit {
  messageId: string;
  createdAt: number;
  /** The text around the first match, split so that `match` is the part to highlight. */
  snippet: { before: string; match: string; after: string };
}

export interface SearchGroup {
  threadId: string;
  title: string;
  hits: SearchHit[];
}

export interface SearchResult {
  groups: SearchGroup[];
  /** More messages matched than the limit; only the newest are shown. */
  truncated: boolean;
}

/**
 * Lowercased text per message object. Messages are replaced, never mutated, so a changed or new message is a new key
 * and gets lowercased once; unchanged ones are never touched again, and dropped ones are garbage collected.
 */
const lowered = new WeakMap<Message, string>();
const lower = (m: Message) => {
  let text = lowered.get(m);
  if (text === undefined) lowered.set(m, (text = m.text.toLowerCase()));
  return text;
};

/** Ticket-style IDs (ROWS-4661) only match whole: not inside ROWS-46610 or XROWS-4661. */
const ID_QUERY = /^[a-z]+-\d+$/;
const isWordChar = (ch: string | undefined) => ch !== undefined && /[a-z0-9]/.test(ch);

function firstMatch(text: string, q: string, whole: boolean): number {
  for (let at = text.indexOf(q); at !== -1; at = text.indexOf(q, at + 1)) {
    if (!whole || (!isWordChar(text[at - 1]) && !isWordChar(text[at + q.length]))) return at;
  }
  return -1;
}

const squash = (s: string) => s.replace(/\s+/g, ' ');

function snippet(text: string, at: number, length: number): SearchHit['snippet'] {
  const start = Math.max(0, at - SNIPPET_BEFORE);
  const end = Math.min(text.length, at + length + SNIPPET_AFTER);
  return {
    before: (start > 0 ? '…' : '') + squash(text.slice(start, at)).trimStart(),
    match: text.slice(at, at + length),
    after: squash(text.slice(at + length, end)).trimEnd() + (end < text.length ? '…' : ''),
  };
}

/**
 * Case-insensitive substring search over message text, newest first, grouped by thread in order of each thread's
 * newest hit. All matching lives here, so this can become an indexed search without touching the UI.
 */
export function searchMessages(query: string, messages: Message[], threads: Thread[], limit = SEARCH_LIMIT): SearchResult {
  const q = query.trim().toLowerCase();
  if (!q) return { groups: [], truncated: false };
  const whole = ID_QUERY.test(q);
  const titles = new Map(threads.map((t) => [t.id, t.title]));
  const hits: { m: Message; at: number }[] = [];
  for (const m of messages) {
    if (!titles.has(m.threadId)) continue;
    const at = firstMatch(lower(m), q, whole);
    if (at !== -1) hits.push({ m, at });
  }
  hits.sort((a, b) => b.m.createdAt - a.m.createdAt);
  const groups = new Map<string, SearchGroup>();
  for (const { m, at } of hits.slice(0, limit)) {
    let group = groups.get(m.threadId);
    if (!group) groups.set(m.threadId, (group = { threadId: m.threadId, title: titles.get(m.threadId)!, hits: [] }));
    group.hits.push({ messageId: m.id, createdAt: m.createdAt, snippet: snippet(m.text, at, q.length) });
  }
  return { groups: [...groups.values()], truncated: hits.length > limit };
}
