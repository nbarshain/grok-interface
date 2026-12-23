// Run: node scripts/check-shortcuts.mjs
import { appShortcut, digitShortcut, pastedDraft } from '../renderer/src/data/shortcuts.ts';
import { parseTab, TABS, tabForKey } from '../renderer/src/data/tabs.ts';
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
  ['Shift or Alt variants are left alone', [appShortcut(k('[', { ...cmd, shiftKey: true }, 'BracketLeft')), appShortcut(k('[', { ...cmd, altKey: true }))], [null, null]],
  ['Cmd+Shift+T / Ctrl+Shift+T: message to to-do', [appShortcut(k('T', { ...cmd, shiftKey: true }, 'KeyT')), appShortcut(k('T', { ...ctrl, shiftKey: true }, 'KeyT'))], ['message-to-todo', 'message-to-todo']],
  ['Cmd+Alt+Shift+T and plain Shift+T are not', [appShortcut(k('T', { ...cmd, shiftKey: true, altKey: true }, 'KeyT')), appShortcut(k('T', { shiftKey: true }, 'KeyT'))], [null, null]],
  ['Cmd+Shift+V / Ctrl+Shift+V: paste into new thread', [appShortcut(k('V', { ...cmd, shiftKey: true }, 'KeyV')), appShortcut(k('V', { ...ctrl, shiftKey: true }, 'KeyV'))], ['paste-new-thread', 'paste-new-thread']],
  ['Cmd+V and Cmd+Alt+Shift+V stay normal pastes', [appShortcut(k('v', cmd, 'KeyV')), appShortcut(k('V', { ...cmd, shiftKey: true, altKey: true }, 'KeyV'))], [null, null]],
  ['pasted draft: trailing whitespace trimmed, one newline', pastedDraft('https://example.com/fake-ticket/123 \n\n\t'), 'https://example.com/fake-ticket/123\n'],
  ['pasted draft: inner lines and leading text kept', pastedDraft('  line one\nline two\n'), '  line one\nline two\n'],
  ['pasted draft: empty or blank clipboard is no draft', [pastedDraft(''), pastedDraft(' \n ')], ['', '']],
  ['Cmd+K, Cmd+F and Cmd+S are not taken', [appShortcut(k('k', cmd)), appShortcut(k('f', cmd)), appShortcut(k('s', cmd))], [null, null, null]],
  ['Cmd+B / Ctrl+B: send /bro; Shift or Alt variants are left alone', [appShortcut(k('b', cmd, 'KeyB')), appShortcut(k('b', ctrl, 'KeyB')), appShortcut(k('B', { ...cmd, shiftKey: true }, 'KeyB')), appShortcut(k('b'))], ['send-bro', 'send-bro', null, null]],
  ['Cmd+1 / Cmd+2 pick To-dos / Chats', [tabForKey(digitShortcut(k('1', cmd, 'Digit1')))?.id, tabForKey(digitShortcut(k('2', ctrl, 'Digit2')))?.id], ['todos', 'chats']],
  ['tab digit by code when the layout needs Shift for digits', digitShortcut(k('&', cmd, 'Digit1')), '1'],
  ['plain 1, Cmd+Shift+1, Cmd+Alt+1 and Cmd+0 are not tab keys', [digitShortcut(k('1')), digitShortcut(k('!', { ...cmd, shiftKey: true }, 'Digit1')), digitShortcut(k('1', { ...cmd, altKey: true }, 'Digit1')), digitShortcut(k('0', cmd, 'Digit0'))], [null, null, null, null]],
  ['Cmd+3 picks Follow-ups; Cmd+4 with no fourth tab does nothing', [tabForKey(digitShortcut(k('3', cmd, 'Digit3')))?.id, tabForKey(digitShortcut(k('4', cmd, 'Digit4')))], ['followups', null]],
  ['Cmd+digits never match the other app shortcuts', ['1', '2'].map((d) => appShortcut(k(d, cmd, `Digit${d}`))), [null, null]],
  ['tab keys are unique', new Set(TABS.map((t) => t.key)).size, TABS.length],
  ['saved tab: first run and junk default to Chats; saved one is kept', [parseTab(null), parseTab('nope'), parseTab('todos'), parseTab('chats')], ['chats', 'chats', 'todos', 'chats']],
  ['Cmd+Shift+D / Ctrl+Shift+D: collapse or expand Detail; plain Cmd+D is not taken', [appShortcut(k('D', { ...cmd, shiftKey: true }, 'KeyD')), appShortcut(k('D', { ...ctrl, shiftKey: true }, 'KeyD')), appShortcut(k('d', cmd, 'KeyD'))], ['toggle-detail', 'toggle-detail', null]],
  ['Cmd+Shift+C / Ctrl+Shift+C: to-do chat; plain Cmd+C stays copy', [appShortcut(k('C', { ...cmd, shiftKey: true }, 'KeyC')), appShortcut(k('C', { ...ctrl, shiftKey: true }, 'KeyC')), appShortcut(k('c', cmd, 'KeyC'))], ['todo-chat', 'todo-chat', null]],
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
