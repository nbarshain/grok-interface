const KINDS = ['fyi', 'decision', 'chat'];
const DEFAULT_THREAD_TITLES = ['New discussion', 'New thread'];

/**
 * @param {any} r
 * @returns {string | null} reason the reply is invalid, or null if valid
 */
function validateReply(r) {
  const nonEmpty = (/** @type {unknown} */ v) => typeof v === 'string' && v.trim() !== '';
  if (!r || typeof r !== 'object') return 'not an object';
  if (!nonEmpty(r.id)) return 'missing id';
  if (!nonEmpty(r.thread_id)) return 'missing thread_id';
  if (!KINDS.includes(r.kind)) return `invalid kind ${JSON.stringify(r.kind)}`;
  if (!nonEmpty(r.text)) return 'missing text';
  if (!nonEmpty(r.created_at) || Number.isNaN(Date.parse(r.created_at))) return 'invalid created_at';
  if (r.options !== undefined && (!Array.isArray(r.options) || !r.options.every(nonEmpty))) {
    return 'options must be an array of strings';
  }
  if (r.from !== undefined && typeof r.from !== 'string') return 'from must be a string';
  if (r.title !== undefined && typeof r.title !== 'string') return 'title must be a string';
  if (r.rename !== undefined && typeof r.rename !== 'boolean') return 'rename must be a boolean';
  return null;
}

/**
 * The title an inbox reply gives its existing thread, or null to leave it. `rename: true` means Noah asked CoS to
 * rename it, so it wins over any name; otherwise `title` only replaces a default name he hasn't set himself.
 * @param {{ title: string, named?: boolean }} thread
 * @param {{ title?: string, rename?: boolean }} reply
 * @returns {string | null}
 */
function replyTitle(thread, reply) {
  if (reply.rename === true) {
    const title = reply.title?.trim();
    return title && title !== thread.title ? title : null;
  }
  return reply.title && !thread.named && DEFAULT_THREAD_TITLES.includes(thread.title) ? reply.title : null;
}

module.exports = { replyTitle, validateReply };
