/** Slack user ids: U or W, then at least 6 letters or digits. */
const USER_ID = /^[UW][A-Z0-9]{6,}$/;
const NAME_MAX = 80;

/** @param {unknown} id */
function isSlackUserId(id) {
  return typeof id === 'string' && USER_ID.test(id);
}

/** @param {unknown} name */
function cleanName(name) {
  if (typeof name !== 'string') return null;
  const trimmed = name.trim();
  return trimmed && trimmed.length <= NAME_MAX ? trimmed : null;
}

/**
 * Disk form is `{ [id]: { name, source } }`. A plain string value is read as a name Noah set.
 * @param {unknown} raw
 * @returns {Record<string, { name: string, source: 'app' | 'bot' }>}
 */
function readSlackUsers(raw) {
  /** @type {Record<string, { name: string, source: 'app' | 'bot' }>} */
  const users = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return users;
  for (const [id, value] of Object.entries(raw)) {
    if (!isSlackUserId(id)) continue;
    if (typeof value === 'string') {
      const name = cleanName(value);
      if (name) users[id] = { name, source: 'app' };
      continue;
    }
    if (!value || typeof value !== 'object') continue;
    const name = cleanName(/** @type {{ name?: unknown }} */ (value).name);
    const source = /** @type {{ source?: unknown }} */ (value).source === 'bot' ? 'bot' : 'app';
    if (name) users[id] = { name, source };
  }
  return users;
}

/** @param {Record<string, { name: string, source: 'app' | 'bot' }>} users */
function slackUserNames(users) {
  return Object.fromEntries(Object.entries(users).map(([id, entry]) => [id, entry.name]));
}

/**
 * Bot names fill unknown ids and update earlier bot names. A name Noah set is left alone.
 * Bad entries are skipped.
 * @param {Record<string, { name: string, source: 'app' | 'bot' }>} users
 * @param {unknown} incoming
 */
function mergeBotSlackUsers(users, incoming) {
  const next = { ...users };
  let changed = 0;
  let ignored = 0;
  if (incoming === undefined) return { users: next, changed, ignored };
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return { users: next, changed, ignored: 1 };
  for (const [id, value] of Object.entries(incoming)) {
    const name = cleanName(value);
    if (!isSlackUserId(id) || !name) {
      ignored++;
      continue;
    }
    if (next[id]?.source === 'app') continue;
    if (next[id]?.name === name && next[id]?.source === 'bot') continue;
    next[id] = { name, source: 'bot' };
    changed++;
  }
  return { users: next, changed, ignored };
}

/**
 * @param {Record<string, { name: string, source: 'app' | 'bot' }>} users
 * @param {unknown} id
 * @param {unknown} name
 */
function setAppSlackUser(users, id, name) {
  const cleaned = cleanName(name);
  if (!isSlackUserId(id) || !cleaned) return null;
  return { ...users, [/** @type {string} */ (id)]: { name: cleaned, source: /** @type {'app'} */ ('app') } };
}

module.exports = { isSlackUserId, mergeBotSlackUsers, readSlackUsers, setAppSlackUser, slackUserNames };
