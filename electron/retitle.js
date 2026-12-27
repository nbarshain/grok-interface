const RETITLE_MAX_PER_THREAD = 2;
const RETITLE_SNIPPET = 400;

/**
 * Webhook body asking Chief of Staff for a subject title after a source-style title was rejected.
 * @param {string} threadId
 * @param {string} title
 * @param {unknown} text
 */
function retitlePayload(threadId, title, text) {
  const snippet = typeof text === 'string' ? text.slice(0, RETITLE_SNIPPET) : '';
  return {
    type: 'retitle',
    thread_id: threadId,
    title,
    text: snippet,
    message: `The thread title ${JSON.stringify(title)} was rejected because it names a source or format, not the subject. Come up with a new 2-6 word title that names the subject. Do not use "Slack thread" or other source labels. Update the thread through the inbox with "rename": true.`,
  };
}

/**
 * Caps re-title pings per thread so a bad title cannot loop the webhook.
 * @param {number} [maxPerThread]
 */
function createRetitleGuard(maxPerThread = RETITLE_MAX_PER_THREAD) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  return {
    /** @param {string} threadId */
    allow(threadId) {
      const n = counts.get(threadId) ?? 0;
      if (n >= maxPerThread) return false;
      counts.set(threadId, n + 1);
      return true;
    },
  };
}

/**
 * Asks the bot for a new title. Never throws: a missing webhook or a failed send is logged and skipped.
 * @param {{
 *   threadId: string,
 *   title: string,
 *   text: unknown,
 *   configured: boolean,
 *   guard: { allow: (threadId: string) => boolean },
 *   send: (payload: ReturnType<typeof retitlePayload>) => Promise<{ ok: boolean, error?: string }>,
 *   log?: (line: string) => void,
 * }} opts
 */
async function requestRetitle({ threadId, title, text, configured, guard, send, log = () => {} }) {
  if (!configured) {
    log(`[inbox] re-title request skipped for ${threadId} (no webhook key)`);
    return { sent: false, reason: 'no webhook' };
  }
  if (!guard.allow(threadId)) {
    log(`[inbox] re-title request skipped for ${threadId} (limit reached)`);
    return { sent: false, reason: 'limit' };
  }
  const payload = retitlePayload(threadId, title, text);
  try {
    const result = await send(payload);
    if (!result?.ok) {
      log(`[inbox] re-title request failed for ${threadId}: ${result?.error || 'send failed'}`);
      return { sent: false, reason: 'send failed', payload };
    }
    log(`[inbox] requested new title from bot for ${threadId} (rejected: ${JSON.stringify(title)})`);
    return { sent: true, payload };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    log(`[inbox] re-title request failed for ${threadId}: ${error}`);
    return { sent: false, reason: 'send failed', payload };
  }
}

module.exports = { RETITLE_MAX_PER_THREAD, RETITLE_SNIPPET, createRetitleGuard, requestRetitle, retitlePayload };
