import { newTodo, type Todo } from './todos.ts';

/** A follow-up is a to-do with a `person`: something to raise next time Noah meets them. */
export function newFollowup(person: string, title: string, now: Date): Todo | null {
  const who = person.trim().replace(/\s+/g, ' ');
  const what = title.trim().replace(/\s+/g, ' ');
  if (!who || !what) return null;
  return { ...newTodo(what, 'unsorted', now, `followup-${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`), person: who };
}

export const personName = (f: Pick<Todo, 'person'>) => f.person?.trim().replace(/\s+/g, ' ') || 'No person';

const time = (iso: string | null | undefined) => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? -Infinity : t;
};

/**
 * Open follow-ups by person (same name ignoring case and spacing, shown as their newest item spells it), newest
 * first; people by their newest open item, so anyone with nothing open is left out. Done ones, most recently done first.
 */
export function groupFollowups(items: readonly Todo[]): { people: { person: string; items: Todo[] }[]; done: Todo[] } {
  const byPerson = new Map<string, { person: string; items: Todo[] }>();
  const newest = [...items].sort((a, b) => time(b.created_at) - time(a.created_at));
  for (const f of newest) {
    if (f.done_at) continue;
    const key = personName(f).toLowerCase();
    if (!byPerson.has(key)) byPerson.set(key, { person: personName(f), items: [] });
    byPerson.get(key)!.items.push(f);
  }
  const done = items.filter((f) => f.done_at).sort((a, b) => time(b.done_at) - time(a.done_at));
  return { people: [...byPerson.values()], done };
}
