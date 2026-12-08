/** A cached answer is trusted this long; after that a re-render, focus or click asks again. */
export const RECHECK_MS = 60_000;
/** Links rendered within this window share one lookup. */
export const BATCH_MS = 50;

/** What main's filesExist answers for each name: 'missing', or 'diff' when the drawer offers a diff, else 'file'. */
export type FileState = 'missing' | 'file' | 'diff';

export type ExistsLookup<T> = (fileNames: string[]) => Promise<Record<string, T>>;

interface Entry<T> {
  /** undefined when the lookup failed or skipped the name; the link then looks normal. */
  exists: T | undefined;
  checkedAt: number;
}

/**
 * Batched, deduped existence checks for file links. Each name is looked up once and then only when its answer is
 * older than RECHECK_MS, except a click, which asks right away.
 */
export function createFileExistence<T extends string | boolean = FileState>(
  lookup: ExistsLookup<T>,
  now: () => number = Date.now,
  schedule: (run: () => void, ms: number) => void = (run, ms) => void setTimeout(run, ms),
) {
  const cache = new Map<string, Entry<T>>();
  const queued = new Set<string>();
  const inFlight = new Set<string>();
  const mounted = new Map<string, number>();
  const listeners = new Set<() => void>();
  let scheduled = false;

  const enqueue = (fileName: string, force: boolean) => {
    if (queued.has(fileName) || inFlight.has(fileName)) return;
    const entry = cache.get(fileName);
    if (!force && entry && now() - entry.checkedAt < RECHECK_MS) return;
    queued.add(fileName);
  };

  const flush = async () => {
    scheduled = false;
    if (queued.size === 0) return;
    const names = [...queued];
    queued.clear();
    for (const name of names) inFlight.add(name);
    const result = await lookup(names).catch(() => ({}) as Record<string, T>);
    const checkedAt = now();
    let changed = false;
    for (const name of names) {
      inFlight.delete(name);
      const exists = typeof result[name] === 'boolean' || typeof result[name] === 'string' ? result[name] : undefined;
      changed ||= cache.get(name)?.exists !== exists;
      cache.set(name, { exists, checkedAt });
    }
    if (changed) for (const listener of listeners) listener();
  };

  const later = () => {
    if (scheduled || queued.size === 0) return;
    scheduled = true;
    schedule(() => void flush(), BATCH_MS);
  };

  return {
    exists: (fileName: string): T | undefined => cache.get(fileName)?.exists,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** For each render of a link: asks only when the name is new or its answer is stale. */
    request(fileName: string) {
      enqueue(fileName, false);
      later();
    },
    /** For a click: asks now, however fresh the answer. */
    recheck(fileName: string): Promise<void> {
      enqueue(fileName, true);
      return flush();
    },
    /** Tracks which links are on screen, so focus re-checks only those. */
    mount(fileName: string) {
      mounted.set(fileName, (mounted.get(fileName) ?? 0) + 1);
      return () => {
        const count = (mounted.get(fileName) ?? 1) - 1;
        if (count > 0) mounted.set(fileName, count);
        else mounted.delete(fileName);
      };
    },
    onFocus() {
      for (const fileName of mounted.keys()) enqueue(fileName, false);
      later();
    },
  };
}

export type FileExistence = ReturnType<typeof createFileExistence>;
