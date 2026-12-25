import { droppedItems, newTodo, orderKey, type Todo } from './todos.ts';

/** A follow-up is a to-do with a `person`: something to raise next time Noah meets them. */
export function newFollowup(person: string, title: string, now: Date): Todo | null {
  const who = person.trim().replace(/\s+/g, ' ');
  const what = title.trim().replace(/\s+/g, ' ');
  if (!who || !what) return null;
  return { ...newTodo(what, 'unsorted', now, `followup-${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`), person: who };
}

export const personName = (f: Pick<Todo, 'person'>) => f.person?.trim().replace(/\s+/g, ' ') || 'No person';

/** To-dos that also belong on the Follow-ups board. */
export const sharedTodos = (todos: readonly Todo[]) => todos.filter((t) => !!t.person?.trim());

/** Follow-ups plus to-dos that have a person. Same records, never copies. */
export const followupBoard = (followups: readonly Todo[], todos: readonly Todo[]) => [...followups, ...sharedTodos(todos)];

/** Open items on the Follow-ups board that still need a look, counted once per id. */
export function followupAttentionCount(followups: readonly Todo[], todos: readonly Todo[]): number {
  const seen = new Set<string>();
  let n = 0;
  for (const item of followupBoard(followups, todos)) {
    if (seen.has(item.id) || !item.needs_attention || item.done_at || item.dropped_at) continue;
    seen.add(item.id);
    n++;
  }
  return n;
}

/** Display names already used on the Follow-ups board, ignoring case. */
export function followupPeople(followups: readonly Todo[], todos: readonly Todo[]): string[] {
  const names = new Map<string, string>();
  for (const item of followupBoard(followups, todos)) {
    const name = personName(item);
    if (name !== 'No person' && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
  }
  return [...names.values()];
}

const time = (iso: string | null | undefined) => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? -Infinity : t;
};

/**
 * Open follow-ups by person (same name ignoring case and spacing, shown as their newest item spells it), newest
 * first unless reordered (orderKey); people by their newest open item, so anyone with nothing open is left out. Done
 * ones, most recently done first; dropped ones apart, most recently dropped first.
 */
export function groupFollowups(items: readonly Todo[]): { people: { person: string; items: Todo[] }[]; done: Todo[]; dropped: Todo[] } {
  const byPerson = new Map<string, { person: string; items: Todo[] }>();
  const newest = [...items].sort((a, b) => time(b.created_at) - time(a.created_at));
  for (const f of newest) {
    if (f.done_at || f.dropped_at) continue;
    const key = personName(f).toLowerCase();
    if (!byPerson.has(key)) byPerson.set(key, { person: personName(f), items: [] });
    byPerson.get(key)!.items.push(f);
  }
  for (const p of byPerson.values()) p.items.sort((a, b) => orderKey(b, -Infinity) - orderKey(a, -Infinity) || 0);
  const done = items.filter((f) => f.done_at && !f.dropped_at).sort((a, b) => time(b.done_at) - time(a.done_at));
  return { people: [...byPerson.values()], done, dropped: droppedItems(items) };
}

/** On a "Schedule call" (one follow-up) or "Schedule meeting" (all of a person's open ones) message and its POST. */
export interface ScheduleRequest {
  person: string;
  followup_ids: string[];
  scope: 'item' | 'person';
}

function followupBlock(f: Todo): string {
  const links = (f.links ?? []).map((l) => ('url' in l ? `- ${l.label}: ${l.url}` : `- ${l.label || 'Chat message'}: grok://thread/${l.threadId}${l.messageId ? `/${l.messageId}` : ''}`));
  return [
    `**${f.title}**`,
    f.why && `Why: ${f.why}`,
    f.description,
    links.length > 0 && `Links:\n${links.join('\n')}`,
    `Source: ${!f.source || f.source === 'noah' ? 'Noah' : f.source}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** The chat message asking Chief of Staff for meeting times, and the structured request that goes on its POST. */
export function scheduleMessage(scope: ScheduleRequest['scope'], person: string, items: readonly Todo[]): { text: string; schedule: ScheduleRequest & { followups: Todo[] } } {
  const subject = scope === 'item' ? items[0]?.title ?? '' : `${person}: ${items.map((f) => f.title).join('; ')}`;
  const text = [
    `Please propose a few available times that work for me and ${person}, between 9:30 AM and 6 PM ET. Guess the meeting length (15, 30, 45 or 60 minutes) from the topic. Create the event and invite ${person} only after I OK a slot.`,
    `Subject: ${subject}`,
    `Meeting description:\n\n${items.map(followupBlock).join('\n\n---\n\n')}`,
  ].join('\n\n');
  return { text, schedule: { person, followup_ids: items.map((f) => f.id), scope, followups: [...items] } };
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * The first date a Chief of Staff reply mentions, as YYYY-MM-DD: "2026-12-16", or "Dec 16" / "December 16th, 2026".
 * A date without a year is this year's, or next year's if that's more than two months ago. Null if none.
 */
export function proposedDate(text: string, now: Date): string | null {
  const iso = /\b(20\d\d)-(\d\d)-(\d\d)\b/.exec(text);
  const named = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s+(20\d\d))?/i.exec(text);
  const candidates: { index: number; y: number; m: number; d: number }[] = [];
  if (iso) candidates.push({ index: iso.index, y: +iso[1], m: +iso[2], d: +iso[3] });
  if (named) {
    const m = MONTHS.indexOf(named[1].toLowerCase()) + 1;
    let y = named[3] ? +named[3] : now.getFullYear();
    if (!named[3] && new Date(y, m - 1, +named[2]).getTime() < now.getTime() - 60 * 24 * 60 * 60 * 1000) y++;
    candidates.push({ index: named.index, y, m, d: +named[2] });
  }
  for (const c of candidates.sort((a, b) => a.index - b.index)) {
    const date = new Date(c.y, c.m - 1, c.d);
    if (date.getMonth() === c.m - 1 && date.getDate() === c.d) return `${c.y}-${String(c.m).padStart(2, '0')}-${String(c.d).padStart(2, '0')}`;
  }
  return null;
}
