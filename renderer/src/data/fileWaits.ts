/** A request older than this no longer opens the drawer by itself; clicking the link still works. */
export const FILE_WAIT_MS = 15 * 60_000;

/**
 * Files the bot was asked to put on disk, by thread. Nothing polls: each bot reply in the thread is the cue to look
 * once, and a file that shows up is handed out once.
 */
export function createFileWaits(now: () => number = Date.now) {
  const waits = new Map<string, { threadId: string; since: number }>();
  const prune = () => {
    for (const [fileName, wait] of waits) if (now() - wait.since >= FILE_WAIT_MS) waits.delete(fileName);
  };
  return {
    add(fileName: string, threadId: string) {
      waits.set(fileName, { threadId, since: now() });
    },
    /** Files to look for after a reply in one of these threads. */
    due(threadIds: Iterable<string>): { fileName: string; threadId: string }[] {
      prune();
      const ids = new Set(threadIds);
      return [...waits].filter(([, w]) => ids.has(w.threadId)).map(([fileName, w]) => ({ fileName, threadId: w.threadId }));
    },
    done(fileName: string) {
      waits.delete(fileName);
    },
  };
}

export const fileWaits = createFileWaits();

/** How long "See the diff" waits for a requested backup before it can ask again. */
export const BACKUP_WAIT_MS = 3 * 60_000;

/** Backup requests in flight, by file name; outside the drawer so closing and reopening it doesn't ask twice. */
export const backupWaits = new Map<string, Promise<boolean>>();
