// Run: node scripts/check-slack-shortcut.mjs
// Pure helpers, then the Socket Mode client against a local fake WebSocket server (fake ids and token only).
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import http from 'node:http';

const { backoffMs, checkOwner, createSlackSocket, redact, shortcutClick, slackPermalink } = createRequire(import.meta.url)('../electron/slackShortcut.js');

const TOKEN = 'xapp-1-AFAKE0000-0000000000000-fakefakefakefakefake';
const team = { id: 'T01FAKETEAM', domain: 'example' };
const channel = { id: 'C01FAKECHAN', name: 'fake-channel' };
const click = (message, extra = {}) => ({ type: 'message_action', callback_id: 'send_to_grok_interface', team, channel, user: { id: 'U01FAKEUSER', name: 'alex.example' }, message, ...extra });
const envelope = (payload, type = 'interactive') => ({ envelope_id: 'e1', type, payload });
const owner = { id: 'U01FAKEUSER', name: 'alex.example' };

const cases = [
  ['top-level message', slackPermalink(click({ ts: '1700000000.123456' })), 'https://example.slack.com/archives/C01FAKECHAN/p1700000000123456'],
  ['thread reply adds thread_ts and cid', slackPermalink(click({ ts: '1700000000.123456', thread_ts: '1700000000.000100' })),
    'https://example.slack.com/archives/C01FAKECHAN/p1700000000123456?thread_ts=1700000000.000100&cid=C01FAKECHAN'],
  ['missing thread_ts is top-level', slackPermalink(click({ ts: '1700000000.123456', thread_ts: undefined })), 'https://example.slack.com/archives/C01FAKECHAN/p1700000000123456'],
  ['thread parent (thread_ts == ts) is top-level', slackPermalink(click({ ts: '1700000000.000100', thread_ts: '1700000000.000100' })), 'https://example.slack.com/archives/C01FAKECHAN/p1700000000000100'],
  ['no domain: null (skipped)', slackPermalink(click({ ts: '1700000000.123456' }, { team: { id: 'T01FAKETEAM' } })), null],
  ['enterprise_url when there is no domain', slackPermalink(click({ ts: '1700000000.123456' }, { team: { id: 'T01FAKETEAM', enterprise_url: 'https://example-org.enterprise.slack.com/' } })),
    'https://example-org.enterprise.slack.com/archives/C01FAKECHAN/p1700000000123456'],
  ['our message shortcut passes the filter', shortcutClick(envelope(click({ ts: '1' })))?.callback_id, 'send_to_grok_interface'],
  ['other callback_id is ignored', shortcutClick(envelope(click({ ts: '1' }, { callback_id: 'something_else' }))), null],
  ['global shortcut type is ignored', shortcutClick(envelope(click({ ts: '1' }, { type: 'shortcut' }))), null],
  ['events_api envelope is ignored', shortcutClick(envelope(click({ ts: '1' }), 'events_api')), null],
  ['hello / disconnect are ignored', [shortcutClick({ type: 'hello' }), shortcutClick({ type: 'disconnect' })], [null, null]],
  ['first click claims', checkOwner(null, { id: 'U01FAKEUSER', name: 'alex.example' }), { action: 'claim', owner }],
  ['owner click accepted', checkOwner(owner, { id: 'U01FAKEUSER', name: 'renamed' }).action, 'accept'],
  ['other user rejected, owner kept', checkOwner(owner, { id: 'U02FAKEOTHER', name: 'blake.sample' }), { action: 'reject', owner }],
  ['click without a user id rejected', checkOwner(null, {}).action, 'reject'],
  ['after reset the next click claims', checkOwner(null, { id: 'U02FAKEOTHER', name: 'blake.sample' }).action, 'claim'],
  ['redact masks the given token', redact(`failed with ${TOKEN}`, [TOKEN]), 'failed with [token]'],
  ['redact masks token-shaped text', redact('Bearer xapp-9-OTHER-123-abc and xoxb-1-2-3'), 'Bearer [token] and [token]'],
  ['backoff grows and caps at 60s', [0, 1, 2, 3, 4, 5, 9].map(backoffMs), [1000, 2000, 5000, 10000, 30000, 60000, 60000]],
];

// --- fake Socket Mode server ---
/** @param {Buffer} buf masked client frames (small, as acks are; one chunk may hold several) */
function readFrames(buf) {
  const frames = [];
  while (buf.length >= 6) {
    const opcode = buf[0] & 0x0f;
    let len = buf[1] & 0x7f;
    let offset = 2;
    if (len === 126) {
      len = buf.readUInt16BE(2);
      offset = 4;
    }
    const mask = buf.subarray(offset, offset + 4);
    const data = Buffer.from(buf.subarray(offset + 4, offset + 4 + len)).map((b, i) => b ^ mask[i % 4]);
    frames.push({ opcode, text: Buffer.from(data).toString() });
    buf = buf.subarray(offset + 4 + len);
  }
  return frames;
}
/** @param {object} msg */
function frame(msg) {
  const data = Buffer.from(JSON.stringify(msg));
  const head = data.length < 126 ? Buffer.from([0x81, data.length]) : Buffer.from([0x81, 126, data.length >> 8, data.length & 0xff]);
  return Buffer.concat([head, data]);
}

const received = [];
const sockets = [];
const server = http.createServer();
server.on('upgrade', (req, socket) => {
  const accept = crypto.createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  sockets.push(socket);
  socket.on('data', (buf) => {
    for (const f of readFrames(buf)) if (f.opcode === 1) received.push(JSON.parse(f.text));
  });
  socket.on('error', () => {});
  socket.write(frame({ type: 'hello', num_connections: 1 }));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;

const events = [];
const logs = [];
const statuses = [];
let opens = 0;
const RealWs = globalThis.WebSocket;
class SpyWs extends RealWs {
  send(data) {
    events.push(`ack ${JSON.parse(data).envelope_id}`);
    super.send(data);
  }
}
const client = createSlackSocket({
  getToken: () => TOKEN,
  onClick: (payload) => events.push(`click ${payload.message.ts}`),
  onStatus: (s) => statuses.push(s.state),
  log: (line) => logs.push(line),
  WebSocket: SpyWs,
  setTimer: (fn) => setTimeout(fn, 20),
  fetch: async (_url, init) => {
    opens++;
    if (opens === 1) throw new Error(`network down (sent ${init.headers.Authorization})`);
    return { json: async () => ({ ok: true, url: `ws://127.0.0.1:${port}/link${opens}` }) };
  },
});
const until = async (what, test) => {
  for (let i = 0; i < 200 && !test(); i++) await new Promise((r) => setTimeout(r, 10));
  return test();
};

client.restart();
cases.push(['network loss on open retries with backoff', await until('connected', () => client.status().state === 'connected'), true]);
cases.push(['status went connecting → error → connected', statuses.slice(0, 4), ['connecting', 'error', 'connecting', 'connected']]);

sockets[0].write(frame({ envelope_id: 'env-other', type: 'events_api', payload: { type: 'event_callback' } }));
sockets[0].write(frame({ envelope_id: 'env-click', type: 'interactive', accepts_response_payload: false, payload: click({ ts: '1700000000.123456' }) }));
await until('ack', () => received.length >= 2 && events.length >= 3);
cases.push(['every envelope acked, ack before the click handler', events, ['ack env-other', 'ack env-click', 'click 1700000000.123456']]);
cases.push(['server got the acks', received, [{ envelope_id: 'env-other' }, { envelope_id: 'env-click' }]]);

sockets[0].write(frame({ type: 'disconnect', reason: 'refresh_requested' }));
cases.push(['disconnect reconnects with a fresh URL', await until('second', () => sockets.length === 2 && opens === 3 && client.status().state === 'connected'), true]);

sockets[1].destroy();
cases.push(['dropped connection reconnects', await until('third', () => sockets.length === 3 && opens === 4 && client.status().state === 'connected'), true]);

client.stop();
sockets[2].destroy();
await new Promise((r) => setTimeout(r, 100));
cases.push(['stop (app quit) never reconnects', [sockets.length, opens], [3, 4]]);
cases.push(['token never appears in logs', logs.length > 0 && logs.every((l) => !l.includes(TOKEN) && !l.includes('xapp-')), true]);
server.close();

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(52)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
