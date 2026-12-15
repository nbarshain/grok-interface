// Run: node scripts/check-attachments.mjs
import { cleanAttachments, imagePathFromUrl, isInside, sniffImage } from '../electron/attachments.js';
import { imageUrl } from '../renderer/src/data/attachments.ts';
import { batchPayload, unsendText } from '../renderer/src/data/sendHold.ts';

const bytes = (...parts) => new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)));
const att = '/Users/alex/Library/Application Support/Grok Interface/attachments';
const inbox = '/Users/alex/Library/Application Support/Grok Interface/inbox';
const dirs = [att, inbox];

const me = (id, text, createdAt, attachments) => ({ id, threadId: 't1', author: 'me', kind: 'chat', text, createdAt, status: { type: 'chat' }, delivery: 'held', ...(attachments ? { attachments } : {}) });
const shot = { path: `${att}/1111.png`, name: 'Fake screenshot.png', mime: 'image/png', width: 800, height: 600 };
const photo = { path: `${att}/2222.jpg`, name: 'fake-photo.jpg', mime: 'image/jpeg', width: 1200, height: 900 };
const thread = { id: 't1', title: 'Fake thread', createdAt: 0 };
const withText = me('m1', 'Fake: see these', 10, [shot]);
const imageOnly = me('m2', '', 11, [photo]);
const merged = batchPayload(thread, [withText, imageOnly], [withText, imageOnly]);
const json = JSON.stringify(merged);
const plain = batchPayload(thread, [me('m3', 'Fake: no images', 12)], [me('m3', 'Fake: no images', 12)]);

const cleaned = cleanAttachments(
  [
    { path: `${inbox}/fake-chart.webp`, name: 'Fake chart', width: 640.4, height: -1 },
    { path: `${att}/3333.GIF` },
    { path: '/etc/passwd' },
    { path: `${att}/../config.json` },
    { path: `${att}/../store.png` },
    { path: `${att}-evil/x.png` },
    { path: 'attachments/relative.png' },
    { path: `${att}/notes.txt` },
    'not an object',
    null,
  ],
  dirs,
);

const cases = [
  ['sniff: png, jpg, gif, webp by their first bytes', [sniffImage(bytes(0x89, 'PNG\r\n')), sniffImage(bytes([0xff, 0xd8, 0xff, 0xe0])), sniffImage(bytes('GIF89a')), sniffImage(bytes('RIFF', [0, 0, 0, 0], 'WEBPVP8 '))], ['png', 'jpg', 'gif', 'webp']],
  ['sniff: anything else is refused', [sniffImage(bytes('<svg>')), sniffImage(bytes('%PDF-1.7')), sniffImage(new Uint8Array())], [null, null, null]],
  ['inside: files in either folder, not the folder itself', [isInside(`${att}/a.png`, dirs), isInside(`${inbox}/b.png`, dirs), isInside(att, dirs)], [true, true, false]],
  ['inside: no ../ escapes or look-alike folders', [isInside(`${att}/../store.json`, dirs), isInside(`${att}-evil/a.png`, dirs), isInside('/tmp/a.png', dirs)], [false, false, false]],
  ['clean: keeps images in the folders with mime from the extension', cleaned.attachments, [
    { path: `${inbox}/fake-chart.webp`, name: 'Fake chart', mime: 'image/webp', width: 640 },
    { path: `${att}/3333.GIF`, name: '3333.GIF', mime: 'image/gif' },
  ]],
  ['clean: drops outside paths, ../, relative, non-images, junk (8 ignored)', cleaned.ignored, 8],
  ['clean: no attachments field is fine', cleanAttachments(undefined, dirs), { attachments: [], ignored: 0 }],
  ['protocol URL round-trips a path with spaces', imagePathFromUrl(imageUrl(shot.path)), shot.path],
  ['payload: merged held messages combine attachments, oldest first', merged.attachments, [
    { path: shot.path, name: 'Fake screenshot.png', mime: 'image/png' },
    { path: photo.path, name: 'fake-photo.jpg', mime: 'image/jpeg' },
  ]],
  ['payload: an image-only message adds no blank text', merged.message, 'Fake: see these'],
  ['payload: absolute paths only, no image data', [merged.attachments.every((a) => a.path.startsWith('/')), /base64|data:image|"width"|"bytes"/.test(json)], [true, false]],
  ['payload: no attachments field without images', 'attachments' in plain, false],
  ['unsend: image-only messages add no blank lines', [unsendText([withText, imageOnly], ''), unsendText([imageOnly], 'Fake draft')], ['Fake: see these', 'Fake draft']],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(64)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
