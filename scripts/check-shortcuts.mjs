// Run: node scripts/check-shortcuts.mjs
import { appShortcut } from '../renderer/src/data/shortcuts.ts';
import { parseLastFile } from '../renderer/src/data/markdownDrawer.ts';

const k = (key, mods = {}, code = '') => ({ key, code, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...mods });
const cmd = { metaKey: true };
const ctrl = { ctrlKey: true };

const cases = [
  ['Cmd+T: new thread', appShortcut(k('t', cmd, 'KeyT')), 'new-thread'],
  ['Ctrl+T (other systems): new thread', appShortcut(k('t', ctrl, 'KeyT')), 'new-thread'],
  ['Cmd+[: open last file', appShortcut(k('[', cmd, 'BracketLeft')), 'open-last-file'],
  ['Cmd+]: close the drawer', appShortcut(k(']', cmd, 'BracketRight')), 'close-file'],
  ['bracket key by code when the layout reports another key', appShortcut(k('ü', cmd, 'BracketLeft')), 'open-last-file'],
  ['plain T, [ and ] are typing', [appShortcut(k('t')), appShortcut(k('[')), appShortcut(k(']'))], [null, null, null]],
  ['Shift or Alt variants are left alone', [appShortcut(k('T', { ...cmd, shiftKey: true })), appShortcut(k('[', { ...cmd, altKey: true }))], [null, null]],
  ['Cmd+K, Cmd+F and Cmd+S are not taken', [appShortcut(k('k', cmd)), appShortcut(k('f', cmd)), appShortcut(k('s', cmd))], [null, null, null]],
  ['last file: saved value round-trips', parseLastFile(JSON.stringify({ fileName: 'ticket-1-proposed-rewrite.md', threadId: 't1', extra: 1 })), { fileName: 'ticket-1-proposed-rewrite.md', threadId: 't1' }],
  ['last file: nothing or junk is none', [parseLastFile(null), parseLastFile('{oops'), parseLastFile('{"fileName":""}'), parseLastFile('"x"')], [null, null, null, null]],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(56)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
