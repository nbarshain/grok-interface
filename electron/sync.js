const SYNC_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
const SYNC_THROTTLE_MS = 5 * 60 * 1000;
/** After a failed sync (offline), try again after each of these; then wait for the next trigger. */
const SYNC_RETRY_MS = [30_000, 60_000, 120_000, 240_000];
/** A sent chat message with no reply in its thread after this asks CoS for missed replies. */
const SYNC_NO_REPLY_MS = 3 * 60 * 1000;
const SYNC_TIMER_MS = 15 * 60 * 1000;

/** @typedef {'launch' | 'resume' | 'no-reply' | 'timer'} SyncReason */

/**
 * Asks Chief of Staff to resend replies written while the Mac couldn't receive them. knownReplyIds are the `id`s
 * of its replies (the inbox JSON's `id`) already in the store from the window, so it only resends the others.
 * knownTodoIds are the ids of bot to-dos (inbox `kind: "todo"`) received since then, including deleted ones;
 * knownFollowupIds the same for follow-ups (`kind: "followup"`).
 * @param {{ id: string, author: string, createdAt: number }[]} messages
 * @param {SyncReason} reason
 * @param {number} now
 * @param {{ id: string, at: string }[]} receivedTodos
 * @param {{ id: string, at: string }[]} receivedFollowups
 */
function syncPayload(messages, reason, now, receivedTodos = [], receivedFollowups = []) {
  const since = now - SYNC_WINDOW_MS;
  return {
    type: 'sync',
    reason,
    since: new Date(since).toISOString(),
    knownReplyIds: messages.filter((m) => m.author === 'bot' && m.createdAt >= since).map((m) => m.id),
    knownTodoIds: receivedTodos.filter((r) => Date.parse(r.at) >= since).map((r) => r.id),
    knownFollowupIds: receivedFollowups.filter((r) => Date.parse(r.at) >= since).map((r) => r.id),
  };
}

/**
 * At most one sync per throttleMs and never two at once; a failed one retries with backoff, each time with the
 * store as it is then.
 * @param {{
 *   send: (payload: ReturnType<typeof syncPayload>) => Promise<{ ok: boolean }>,
 *   getMessages: () => { id: string, author: string, createdAt: number }[],
 *   getReceivedTodos?: () => { id: string, at: string }[],
 *   getReceivedFollowups?: () => { id: string, at: string }[],
 *   now?: () => number,
 *   schedule?: (run: () => void, ms: number) => unknown,
 *   cancel?: (timer: any) => void,
 *   throttleMs?: number,
 *   noReplyMs?: number,
 *   log?: (line: string) => void,
 * }} deps
 */
function createSyncer({
  send,
  getMessages,
  getReceivedTodos = () => [],
  getReceivedFollowups = () => [],
  now = () => Date.now(),
  schedule = setTimeout,
  cancel = clearTimeout,
  throttleMs = SYNC_THROTTLE_MS,
  noReplyMs = SYNC_NO_REPLY_MS,
  log = () => {},
}) {
  let lastAt = -Infinity;
  let running = false;
  /** @type {unknown} */
  let retry = null;
  /** @type {Map<unknown, string>} pending no-reply checks: timer -> thread id */
  const waiting = new Map();

  /** @param {SyncReason} reason @param {number} attempt */
  const run = async (reason, attempt) => {
    running = true;
    const result = await send(syncPayload(getMessages(), reason, now(), getReceivedTodos(), getReceivedFollowups())).catch(() => ({ ok: false }));
    running = false;
    if (result.ok || attempt >= SYNC_RETRY_MS.length) return;
    retry = schedule(() => {
      retry = null;
      void run(reason, attempt + 1);
    }, SYNC_RETRY_MS[attempt]);
  };

  /**
   * @param {SyncReason} reason
   * @param {number} after a no-reply check's send time: the throttle only applies if the last sync started since
   * @returns {boolean} false when skipped
   */
  const request = (reason, after = -Infinity) => {
    const skip = running ? 'one in flight' : now() - lastAt < throttleMs && lastAt >= after ? 'throttled' : null;
    if (skip) {
      log(`${reason} skipped (${skip})`);
      return false;
    }
    lastAt = now();
    if (retry !== null) cancel(retry);
    retry = null;
    void run(reason, 0);
    return true;
  };

  return {
    request,
    /** A chat message went out in threadId; sync if no reply lands there within noReplyMs. @param {string} threadId */
    messageSent(threadId) {
      const sentAt = now();
      const timer = schedule(() => {
        waiting.delete(timer);
        log(`no reply in ${threadId} after ${noReplyMs} ms`);
        request('no-reply', sentAt);
      }, noReplyMs);
      waiting.set(timer, threadId);
    },
    /** @param {string} threadId */
    replyArrived(threadId) {
      for (const [timer, id] of waiting) {
        if (id !== threadId) continue;
        cancel(timer);
        waiting.delete(timer);
        log(`reply in ${threadId}, no-reply check cancelled`);
      }
    },
  };
}

module.exports = { SYNC_NO_REPLY_MS, SYNC_RETRY_MS, SYNC_THROTTLE_MS, SYNC_TIMER_MS, SYNC_WINDOW_MS, createSyncer, syncPayload };
