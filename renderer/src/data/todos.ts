export type Priority = 'unsorted' | 'urgent' | 'medium' | 'later';

/** Section order on the To-dos tab. */
export const PRIORITIES: readonly Priority[] = ['unsorted', 'urgent', 'medium', 'later'];
export const PRIORITY_LABEL: Record<Priority, string> = { unsorted: 'Unsorted', urgent: 'Urgent', medium: 'Medium', later: 'Later' };
/** Urgent holds this many; the rest show as over the limit but never move on their own. */
export const URGENT_LIMIT = 3;

export type TodoLink = { label: string; url: string } | { label?: string; threadId: string; messageId?: string };

export interface Todo {
  id: string;
  title: string;
  description?: string;
  priority: Priority;
  /** Local calendar date, YYYY-MM-DD. */
  due?: string;
  created_at: string;
  updated_at: string;
  /** ISO time it was done; null while open. */
  done_at: string | null;
  /** Who added it: 'noah' or a bot name. */
  source?: string;
  /** A short reason line. */
  why?: string;
  links?: TodoLink[];
  /** A quick win: while open (or done and not yet asked about) it shows only in Quick Wins. */
  quick?: boolean;
  /** Asked when a quick win is checked off; null if he skipped the question, absent until asked. */
  took_over_10?: boolean | null;
  /** Who to raise it with. Required on a follow-up; optional on a to-do, which then also shows on Follow-ups. */
  person?: string;
  /** Follow-ups only: where a mention came from, like Linear or Slack. Separate from `source`. */
  origin?: string;
  /** Follow-ups only: someone tagged Noah and it still needs a look. */
  needs_attention?: boolean;
  /** Follow-ups only: when that mention arrived. Falls back to created_at. */
  mentioned_at?: string;
  /** Set when Noah drags it within its section: its place there, on the created_at (ms) scale (see orderKey). */
  order?: number;
  /** ISO time Noah dropped it: it shows only under Dropped until restored, and main removes it 30 days later. */
  dropped_at?: string | null;
  /** Noah's notes on it, oldest first; Chief of Staff's resends and updates keep them. */
  comments?: TodoComment[];
}

export interface TodoComment {
  id: string;
  text: string;
  created_at: string;
  /** Set when the text was changed after created_at. */
  edited_at?: string;
}

// Nearly everything comes from Chief of Staff (or the inbox default 'Bot'), so only other sources get a badge.
const UNBADGED_SOURCES = new Set(['noah', 'chiefofstaff', 'bot']);
export const sourceBadge = (todo: Pick<Todo, 'source'>): string | null =>
  todo.source && !UNBADGED_SOURCES.has(todo.source.replace(/\s+/g, '').toLowerCase()) ? todo.source : null;

export const isPriority = (v: unknown): v is Priority => typeof v === 'string' && (PRIORITIES as readonly string[]).includes(v);

// "!u", "!urgent", "!m", "!medium", "!l", "!later" as a word of its own; the first one wins.
const PRIORITY_TOKEN = /(^|\s)!(u|urgent|m|medium|l|later)(?=\s|$)/gi;
const BY_LETTER: Record<string, Priority> = { u: 'urgent', m: 'medium', l: 'later' };

/** Quick-add text to a title and priority (Unsorted without a token); null when nothing is left to add. */
export function parseQuickAdd(text: string): { title: string; priority: Priority } | null {
  let priority: Priority | undefined;
  const title = text
    .replace(PRIORITY_TOKEN, (_match, lead: string, word: string) => {
      priority ??= BY_LETTER[word[0].toLowerCase()];
      return lead;
    })
    .replace(/\s+/g, ' ')
    .trim();
  return title ? { title, priority: priority ?? 'unsorted' } : null;
}

export function newTodo(title: string, priority: Priority, now: Date, id = `todo-${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`): Todo {
  const at = now.toISOString();
  return { id, title, priority, created_at: at, updated_at: at, done_at: null, source: 'noah' };
}

/** The comments with a new one at the end, or null for blank text. */
export function addComment(comments: readonly TodoComment[] = [], text: string, now: Date): TodoComment[] | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  return [...comments, { id: `comment-${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`, text: trimmed, created_at: now.toISOString() }];
}

/** The comments with one rewritten and marked edited, or null when the text is blank or unchanged. */
export function editComment(comments: readonly TodoComment[] = [], id: string, text: string, now: Date): TodoComment[] | null {
  const trimmed = text.trim();
  if (!trimmed || comments.find((c) => c.id === id)?.text === trimmed) return null;
  return comments.map((c) => (c.id === id ? { ...c, text: trimmed, edited_at: now.toISOString() } : c));
}

export const deleteComment = (comments: readonly TodoComment[] = [], id: string): TodoComment[] => comments.filter((c) => c.id !== id);

const time = (iso: string | null | undefined) => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? Infinity : t;
};

/** Oldest first by created_at; an unreadable date goes last; ties keep the list's order. */
const byAge = (a: Todo, b: Todo) => time(a.created_at) - time(b.created_at) || 0;

/**
 * Where an item sits in its section: its manual `order` once dragged there, else its creation time. Both are on the
 * same scale, so items never dragged (and new ones) keep their place by age around the dragged ones.
 */
export function orderKey(t: Pick<Todo, 'order' | 'created_at'>, unreadable: number): number {
  if (typeof t.order === 'number' && Number.isFinite(t.order)) return t.order;
  const at = Date.parse(t.created_at);
  return Number.isNaN(at) ? unreadable : at;
}

/**
 * The `order` changes that move `id` so the section, shown as `items`, has it before what is now at `index`
 * (`items.length`: last). Usually only the moved item, halfway between its new neighbours; if they're tied, the
 * whole section is renumbered in its new order. `descending` for sections shown newest first (a person's follow-ups).
 */
export function reorder(items: readonly Todo[], id: string, index: number, descending = false): { id: string; order: number }[] {
  const from = items.findIndex((t) => t.id === id);
  if (from === -1) return [];
  const rest = items.filter((t) => t.id !== id);
  const at = Math.max(0, Math.min(index > from ? index - 1 : index, rest.length));
  if (at === from) return [];
  const sign = descending ? -1 : 1;
  const key = (t: Todo) => orderKey(t, sign * Infinity);
  const prev = rest[at - 1];
  const next = rest[at];
  const order = prev && next ? (key(prev) + key(next)) / 2 : prev ? key(prev) + sign : key(next) - sign;
  const fits = Number.isFinite(order) && (!prev || sign * (order - key(prev)) > 0) && (!next || sign * (key(next) - order) > 0);
  if (fits) return [{ id, order }];
  const moved = [...rest.slice(0, at), items[from], ...rest.slice(at)];
  const known = moved.map(key).filter(Number.isFinite);
  const start = known.length ? (descending ? Math.max(...known) : Math.min(...known)) : Date.now();
  return moved.map((t, i) => ({ id: t.id, order: start + sign * i }));
}

/** A done quick win stays in Quick Wins until "Took more than 10 min?" is answered or skipped. */
export const needsQuickAnswer = (t: Pick<Todo, 'quick' | 'done_at' | 'took_over_10'>) => !!t.quick && !!t.done_at && t.took_over_10 === undefined;

/** Drop marks it, so Undo and Restore put it back exactly where it was. */
export const dropTodo = (todos: readonly Todo[], id: string, now: Date): Todo[] =>
  todos.map((t) => (t.id === id ? { ...t, dropped_at: now.toISOString(), ...(t.needs_attention ? { needs_attention: false } : {}) } : t));
export const restoreTodo = (todos: readonly Todo[], id: string): Todo[] =>
  todos.map((t) => {
    if (t.id !== id) return t;
    const { dropped_at: _, ...rest } = t;
    return rest;
  });

/** Most recently dropped first. */
export const droppedItems = (todos: readonly Todo[]) => todos.filter((t) => t.dropped_at).sort((a, b) => time(b.dropped_at) - time(a.dropped_at));

/** Quick wins and open to-dos in each priority section, oldest first unless reordered (orderKey); done ones oldest first. */
export function groupTodos(todos: readonly Todo[]): Record<Priority | 'quick' | 'done' | 'dropped', Todo[]> {
  const groups: Record<Priority | 'quick' | 'done' | 'dropped', Todo[]> = { quick: [], unsorted: [], urgent: [], medium: [], later: [], done: [], dropped: droppedItems(todos) };
  for (const t of [...todos].sort((a, b) => orderKey(a, Infinity) - orderKey(b, Infinity) || 0)) {
    if (t.dropped_at) continue;
    groups[(t.quick && !t.done_at) || needsQuickAnswer(t) ? 'quick' : t.done_at ? 'done' : t.priority].push(t);
  }
  groups.done.sort(byAge);
  return groups;
}

/** Whether the item at this index of its section is past what the section holds. */
export function isOverLimit(priority: Priority, index: number): boolean {
  return priority === 'urgent' && index >= URGENT_LIMIT;
}

/** Local YYYY-MM-DD. */
export function localDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export type DueFlag = 'overdue' | 'today' | 'tomorrow';
export const DUE_LABEL: Record<DueFlag, string> = { overdue: 'Overdue', today: 'Due today', tomorrow: 'Due tomorrow' };

/** Flag for an open to-do due today, tomorrow or earlier; null otherwise. */
export function dueFlag(todo: Pick<Todo, 'due' | 'done_at'>, now: Date): DueFlag | null {
  if (todo.done_at || !todo.due || !/^\d{4}-\d{2}-\d{2}$/.test(todo.due)) return null;
  const today = localDate(now);
  const tomorrow = localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  if (todo.due < today) return 'overdue';
  if (todo.due === today) return 'today';
  return todo.due === tomorrow ? 'tomorrow' : null;
}

/** Returns todos with that item changed and updated_at set. */
export function updateTodo(todos: readonly Todo[], id: string, change: Partial<Omit<Todo, 'id' | 'created_at' | 'person'>> & { person?: string | null }, now: Date): Todo[] {
  return todos.map((t) => {
    if (t.id !== id) return t;
    const { person, ...rest } = change;
    const next: Todo = { ...t, ...rest, updated_at: now.toISOString() };
    if ('person' in change) {
      if (person?.trim()) next.person = person.trim().replace(/\s+/g, ' ');
      else delete next.person;
    }
    return next;
  });
}

/** An open to-do untouched this long asks "Still doing this?". Later waits longer. */
export const STALE_MS = 3 * 24 * 60 * 60 * 1000;
export const LATER_STALE_MS = 30 * 24 * 60 * 60 * 1000;

export const staleAfterMs = (priority?: Todo['priority']) => (priority === 'later' ? LATER_STALE_MS : STALE_MS);

/** Open and not updated for its stale window; an unreadable updated_at never nudges. */
export function isStale(todo: Pick<Todo, 'updated_at' | 'done_at' | 'dropped_at' | 'priority'>, now: Date): boolean {
  const t = Date.parse(todo.updated_at);
  return !todo.done_at && !todo.dropped_at && !Number.isNaN(t) && now.getTime() - t >= staleAfterMs(todo.priority);
}

export function staleCount(todos: readonly Todo[], now: Date): number {
  return todos.filter((t) => isStale(t, now)).length;
}

/** Keys on a selected row: 1/2/3 Urgent/Medium/Later, 0 or U Unsorted. */
export function priorityForKey(key: string): Priority | null {
  return ({ '1': 'urgent', '2': 'medium', '3': 'later', '0': 'unsorted', u: 'unsorted', U: 'unsorted' } as Record<string, Priority>)[key] ?? null;
}

/** Loaded data to valid to-dos: drops entries without an id or title, and reads an unknown priority as Unsorted. */
export function parseTodos(data: unknown): Todo[] {
  const items = Array.isArray(data) ? data : data && typeof data === 'object' && Array.isArray((data as { items?: unknown }).items) ? (data as { items: unknown[] }).items : [];
  return items
    .filter((t): t is Todo => !!t && typeof t === 'object' && typeof t.id === 'string' && typeof t.title === 'string')
    .map((t) => ({ ...t, priority: isPriority(t.priority) ? t.priority : 'unsorted', done_at: t.done_at ?? null }));
}

export const TODO_TITLE_MAX = 80;

/** A message's first line of text as a to-do title: markdown markers dropped, cut at a word near TODO_TITLE_MAX. */
export function todoTitleFromText(text: string): string {
  const line =
    text
      .split('\n')
      .filter((l) => !l.trim().startsWith('```'))
      .map((l) => l.replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+[.)]\s+)/, '').replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim())
      .find(Boolean) ?? '';
  if (line.length <= TODO_TITLE_MAX) return line;
  const cut = line.slice(0, TODO_TITLE_MAX - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > TODO_TITLE_MAX / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** An Unsorted to-do from a chat message, linking back to it. */
export function todoFromMessage(message: { id: string; threadId: string; text: string; author: string; from?: string }, now: Date): Todo {
  const fallback = message.author === 'bot' ? `Message from ${message.from || 'Bot'}` : 'My message';
  return { ...newTodo(todoTitleFromText(message.text) || fallback, 'unsorted', now), links: [{ threadId: message.threadId, messageId: message.id }] };
}

/** The first link back to a chat thread, if any. */
const linkKey = (url: string) => url.replace(/[.,;:!?]+$/, '').replace(/\/+$/, '');

/** todo.links minus repeats and those the description already has (same URL, or a grok://thread link to the same thread). */
export function extraLinks(todo: Pick<Todo, 'links' | 'description'>): TodoLink[] {
  const text = todo.description ?? '';
  const seen = new Set([
    ...(text.match(/https?:\/\/[^\s<>()[\]"'`]+/g) ?? []).map(linkKey),
    ...[...text.matchAll(/grok:\/\/thread\/([^/\s<>()[\]"'`]+)/g)].map((m) => `thread:${m[1]}`),
  ]);
  return (todo.links ?? []).filter((l) => {
    const key = 'url' in l ? linkKey(l.url) : `thread:${l.threadId}/${l.messageId ?? ''}`;
    if (seen.has(key) || ('threadId' in l && seen.has(`thread:${l.threadId}`))) return false;
    seen.add(key);
    return true;
  });
}

export function threadLink(todo: Pick<Todo, 'links'>): { threadId: string; messageId?: string } | null {
  const link = todo.links?.find((l): l is Extract<TodoLink, { threadId: string }> => 'threadId' in l && typeof l.threadId === 'string');
  return link ? { threadId: link.threadId, messageId: link.messageId } : null;
}
