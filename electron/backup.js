const { SYNC_RETRY_MS } = require('./sync');

const BACKUP_EVERY_MS = 24 * 60 * 60 * 1000;
const BACKUP_CHECK_MS = 60 * 60 * 1000;

/**
 * The list file without dropped items, which aren't Noah's to-dos any more.
 * @param {any} file
 */
const withoutDropped = (file) => (file && Array.isArray(file.items) ? { ...file, items: file.items.filter((/** @type {any} */ t) => !t?.dropped_at) } : file);

/**
 * @param {unknown} todos todos.json as it is on disk
 * @param {number} now
 * @param {unknown} [followups] followups.json as it is on disk
 */
function backupPayload(todos, now, followups) {
  return { type: 'todo-backup', created_at: new Date(now).toISOString(), todos: withoutDropped(todos), ...(followups === undefined ? {} : { followups: withoutDropped(followups) }) };
}

/**
 * Sends todos.json and followups.json to Chief of Staff once per everyMs: check() on launch and on a timer. Never two at once; a failed
 * one retries like sync (SYNC_RETRY_MS) and only a success moves the last backup time.
 * @param {{
 *   send: (payload: ReturnType<typeof backupPayload>) => Promise<{ ok: boolean }>,
 *   getTodos: () => unknown,
 *   getFollowups?: () => unknown,
 *   getLastAt: () => number,
 *   setLastAt: (at: number) => void,
 *   now?: () => number,
 *   schedule?: (run: () => void, ms: number) => unknown,
 *   everyMs?: number,
 *   log?: (line: string) => void,
 * }} deps
 */
function createBackup({ send, getTodos, getFollowups = () => undefined, getLastAt, setLastAt, now = () => Date.now(), schedule = setTimeout, everyMs = BACKUP_EVERY_MS, log = () => {} }) {
  let busy = false;

  /** @param {number} attempt */
  const run = async (attempt) => {
    const at = now();
    const result = await send(backupPayload(getTodos(), at, getFollowups())).catch(() => ({ ok: false }));
    if (result.ok) setLastAt(at);
    if (result.ok || attempt >= SYNC_RETRY_MS.length) {
      busy = false;
      return;
    }
    schedule(() => void run(attempt + 1), SYNC_RETRY_MS[attempt]);
  };

  return {
    /** @returns {boolean} false when skipped */
    check() {
      const age = now() - getLastAt();
      const skip = busy ? 'one in flight' : age < everyMs ? `last one ${Math.round(age / 60000)} min ago` : null;
      if (skip) {
        log(`skipped (${skip})`);
        return false;
      }
      busy = true;
      void run(0);
      return true;
    },
  };
}

module.exports = { BACKUP_CHECK_MS, BACKUP_EVERY_MS, backupPayload, createBackup };
