const SYNC_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
const SYNC_THROTTLE_MS = 5 * 60 * 1000;
/** After a failed sync (offline), try again after each of these; then wait for the next launch/resume. */
const SYNC_RETRY_MS = [30_000, 60_000, 120_000, 240_000];

/**
 * Asks Chief of Staff to resend replies written while the Mac couldn't receive them. knownReplyIds are the `id`s
 * of its replies (the inbox JSON's `id`) already in the store from the window, so it only resends the others.
 * @param {{ id: string, author: string, createdAt: number }[]} messages
 * @param {'launch' | 'resume'} reason
 * @param {number} now
 */
function syncPayload(messages, reason, now) {
  const since = now - SYNC_WINDOW_MS;
  return {
    type: 'sync',
    reason,
    since: new Date(since).toISOString(),
    knownReplyIds: messages.filter((m) => m.author === 'bot' && m.createdAt >= since).map((m) => m.id),
  };
}

/**
 * At most one sync per SYNC_THROTTLE_MS; a failed one retries with backoff, each time with the store as it is then.
 * @param {{
 *   send: (payload: ReturnType<typeof syncPayload>) => Promise<{ ok: boolean }>,
 *   getMessages: () => { id: string, author: string, createdAt: number }[],
 *   now?: () => number,
 *   schedule?: (run: () => void, ms: number) => unknown,
 *   cancel?: (timer: any) => void,
 * }} deps
 */
function createSyncer({ send, getMessages, now = () => Date.now(), schedule = setTimeout, cancel = clearTimeout }) {
  let lastAt = -Infinity;
  /** @type {unknown} */
  let retry = null;

  /** @param {'launch' | 'resume'} reason @param {number} attempt */
  const run = async (reason, attempt) => {
    const result = await send(syncPayload(getMessages(), reason, now())).catch(() => ({ ok: false }));
    if (result.ok || attempt >= SYNC_RETRY_MS.length) return;
    retry = schedule(() => {
      retry = null;
      void run(reason, attempt + 1);
    }, SYNC_RETRY_MS[attempt]);
  };

  return {
    /** @param {'launch' | 'resume'} reason @returns {boolean} false when throttled */
    request(reason) {
      if (now() - lastAt < SYNC_THROTTLE_MS) return false;
      lastAt = now();
      if (retry !== null) cancel(retry);
      retry = null;
      void run(reason, 0);
      return true;
    },
  };
}

module.exports = { SYNC_RETRY_MS, SYNC_THROTTLE_MS, SYNC_WINDOW_MS, createSyncer, syncPayload };
