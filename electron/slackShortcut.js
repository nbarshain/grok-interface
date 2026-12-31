// "Send to Grok Interface" Slack message shortcut over Socket Mode: outgoing connections only, no server or tunnel.

const CALLBACK_ID = 'send_to_grok_interface';
const BACKOFF_MS = [1000, 2000, 5000, 10000, 30000, 60000];
/** Slack errors a retry can't fix; wait for a new token instead. */
const FATAL_ERRORS = ['invalid_auth', 'not_authed', 'token_revoked', 'account_inactive', 'not_allowed_token_type', 'missing_scope'];

/**
 * Link to the clicked message, or null when the payload has no workspace domain.
 * @param {any} payload a message_action payload
 */
function slackPermalink(payload) {
  const channel = payload?.channel?.id;
  const ts = payload?.message?.ts;
  if (typeof channel !== 'string' || !channel || typeof ts !== 'string' || !ts) return null;
  const base = workspaceUrl(payload.team);
  if (!base) return null;
  const threadTs = payload.message.thread_ts;
  const link = `${base}/archives/${channel}/p${ts.replace('.', '')}`;
  return typeof threadTs === 'string' && threadTs && threadTs !== ts ? `${link}?thread_ts=${threadTs}&cid=${channel}` : link;
}

/** @param {any} team */
function workspaceUrl(team) {
  if (typeof team?.domain === 'string' && /^[a-z0-9-]+$/i.test(team.domain)) return `https://${team.domain}.slack.com`;
  if (typeof team?.enterprise_url === 'string' && /^https:\/\//.test(team.enterprise_url)) return team.enterprise_url.replace(/\/+$/, '');
  return null;
}

/**
 * The shortcut payload when the envelope is a click on our message shortcut; null for anything else.
 * @param {any} envelope
 */
function shortcutClick(envelope) {
  const payload = envelope?.type === 'interactive' ? envelope.payload : null;
  return payload?.type === 'message_action' && payload.callback_id === CALLBACK_ID ? payload : null;
}

/**
 * One Slack user owns the shortcut: the first click claims it, later clicks from anyone else are rejected.
 * @param {{ id: string, name: string } | null} owner
 * @param {any} user the payload's user
 * @returns {{ action: 'claim' | 'accept' | 'reject', owner: { id: string, name: string } | null }}
 */
function checkOwner(owner, user) {
  const id = typeof user?.id === 'string' ? user.id : '';
  if (!id) return { action: 'reject', owner };
  if (!owner) return { action: 'claim', owner: { id, name: typeof user.name === 'string' ? user.name : '' } };
  return { action: owner.id === id ? 'accept' : 'reject', owner };
}

/**
 * Masks Slack tokens (the given ones and anything shaped like one) so log lines never carry them.
 * @param {string} text @param {string[]} [secrets]
 */
function redact(text, secrets = []) {
  let out = String(text);
  for (const s of secrets) if (s) out = out.split(s).join('[token]');
  return out.replace(/\bx(app|oxb|oxp|oxa|oxe)-[A-Za-z0-9-]+/g, '[token]');
}

/** @param {number} attempt */
function backoffMs(attempt) {
  return BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)];
}

/**
 * @typedef {{ state: 'unset' | 'connecting' | 'connected' | 'error', error?: string }} SlackStatus
 * @param {{
 *   getToken: () => string,
 *   onClick: (payload: any) => void,
 *   onStatus?: (status: SlackStatus) => void,
 *   log?: (line: string) => void,
 *   fetch?: typeof fetch,
 *   WebSocket?: any,
 *   setTimer?: (fn: () => void, ms: number) => any,
 *   clearTimer?: (t: any) => void,
 *   apiUrl?: string,
 * }} opts
 */
function createSlackSocket(opts) {
  const doFetch = opts.fetch || fetch;
  const setTimer = opts.setTimer || setTimeout;
  const clearTimer = opts.clearTimer || clearTimeout;
  const apiUrl = opts.apiUrl || 'https://slack.com/api/apps.connections.open';
  /** @param {string} line */
  const log = (line) => (opts.log || console.log)(redact(`[Electron] slack: ${line}`, [opts.getToken()]));
  /** @type {SlackStatus} */
  let status = { state: 'unset' };
  let generation = 0;
  let attempt = 0;
  /** @type {any} */
  let socket = null;
  /** @type {any} */
  let timer = null;

  /** @param {SlackStatus} next */
  const setStatus = (next) => {
    status = next;
    opts.onStatus?.(next);
  };

  const teardown = () => {
    generation++;
    if (timer) clearTimer(timer);
    timer = null;
    const s = socket;
    socket = null;
    try {
      s?.close();
    } catch {}
  };

  /** @param {number} gen @param {string} why */
  const retry = (gen, why) => {
    if (gen !== generation) return;
    const ms = backoffMs(attempt++);
    log(`${why}; reconnecting in ${ms / 1000}s`);
    setStatus({ state: 'error', error: why });
    timer = setTimer(() => {
      timer = null;
      if (gen === generation) void connect();
    }, ms);
  };

  const connect = async () => {
    const gen = ++generation;
    const token = opts.getToken();
    if (!token) {
      setStatus({ state: 'unset' });
      return;
    }
    setStatus({ state: 'connecting' });
    /** @type {any} */
    let body;
    try {
      const res = await doFetch(apiUrl, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        signal: AbortSignal.timeout(15000),
      });
      body = await res.json();
    } catch (err) {
      return retry(gen, `apps.connections.open failed: ${err instanceof Error ? err.message : err}`);
    }
    if (gen !== generation) return;
    if (!body?.ok || typeof body.url !== 'string') {
      const error = typeof body?.error === 'string' ? body.error : 'no url';
      if (FATAL_ERRORS.includes(error)) {
        log(`apps.connections.open: ${error}; waiting for a new token`);
        return setStatus({ state: 'error', error });
      }
      return retry(gen, `apps.connections.open: ${error}`);
    }
    const Ws = opts.WebSocket || globalThis.WebSocket;
    if (!Ws) {
      log('no WebSocket in this runtime (start with npm run dev, which sets --experimental-websocket)');
      return setStatus({ state: 'error', error: 'WebSocket unavailable' });
    }
    /** @type {any} */
    let ws;
    try {
      ws = new Ws(body.url);
    } catch (err) {
      return retry(gen, `connect failed: ${err instanceof Error ? err.message : err}`);
    }
    socket = ws;
    ws.addEventListener('message', (/** @type {{ data: unknown }} */ e) => {
      if (gen !== generation) return;
      /** @type {any} */
      let envelope;
      try {
        envelope = JSON.parse(String(e.data));
      } catch {
        return;
      }
      // Ack first, before any work: Slack retries envelopes not acked within 3 seconds.
      if (typeof envelope?.envelope_id === 'string') ws.send(JSON.stringify({ envelope_id: envelope.envelope_id }));
      if (envelope?.type === 'hello') {
        attempt = 0;
        log('connected');
        return setStatus({ state: 'connected' });
      }
      if (envelope?.type === 'disconnect') {
        log(`disconnect (${envelope.reason || 'no reason'}); reconnecting`);
        teardown();
        return void connect();
      }
      const payload = shortcutClick(envelope);
      if (!payload) return;
      try {
        opts.onClick(payload);
      } catch (err) {
        log(`shortcut handler failed: ${err instanceof Error ? err.message : err}`);
      }
    });
    ws.addEventListener('close', (/** @type {{ code?: number }} */ e) => {
      if (gen !== generation) return;
      socket = null;
      retry(gen, `connection closed (${e?.code ?? 'no code'})`);
    });
    ws.addEventListener('error', () => {
      // A close event follows; that one schedules the retry.
    });
  };

  return {
    /** (Re)connect with the current token, e.g. at launch, after a token change or on wake. */
    restart() {
      teardown();
      attempt = 0;
      void connect();
    },
    stop() {
      teardown();
    },
    status: () => status,
  };
}

module.exports = { CALLBACK_ID, backoffMs, checkOwner, createSlackSocket, redact, shortcutClick, slackPermalink };
