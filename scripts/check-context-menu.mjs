// Run: node scripts/check-context-menu.mjs
import { createRequire } from 'node:module';
import { threadMenuLabels } from '../renderer/src/data/orderThreads.ts';

const { contextMenuTemplate } = createRequire(import.meta.url)('../electron/contextMenu.js');

const flags = { canCut: false, canCopy: true, canPaste: true };
const base = { linkURL: '', selectionText: '', isEditable: false, editFlags: flags };
const copied = [];
const shape = (template) => template.map((i) => i.label ?? (i.enabled === false ? `${i.role} (off)` : i.role));
const onLink = contextMenuTemplate({ ...base, linkURL: 'https://example.com/fake-page' }, (t) => copied.push(t));
onLink[0].click();

const cases = [
  ['plain page: no menu', shape(contextMenuTemplate(base, () => {})), []],
  ['whitespace-only selection: no menu', shape(contextMenuTemplate({ ...base, selectionText: '  \n' }, () => {})), []],
  ['link: Copy link', shape(onLink), ['Copy link']],
  ['Copy link writes the exact URL', copied, ['https://example.com/fake-page']],
  ['selected text: Copy', shape(contextMenuTemplate({ ...base, selectionText: 'fake words' }, () => {})), ['copy']],
  ['selected link text: Copy link, then Copy', shape(contextMenuTemplate({ ...base, linkURL: 'https://example.com/x', selectionText: 'x' }, () => {})), ['Copy link', 'copy']],
  ['text field: Cut, Copy, Paste by edit flags', shape(contextMenuTemplate({ ...base, isEditable: true, selectionText: 'x' }, () => {})), ['cut (off)', 'copy', 'paste']],
  ['conversation menu ends with Pin Conversation', threadMenuLabels(false, false).at(-1), 'Pin Conversation'],
  ['pinned conversation menu ends with Unpin Conversation', threadMenuLabels(false, true).at(-1), 'Unpin Conversation'],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(44)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
