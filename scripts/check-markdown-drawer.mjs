// Run: node scripts/check-markdown-drawer.mjs
import {
  DRAWER_DEFAULT_WIDTH, DRAWER_MIN_WIDTH, clampDrawerWidth, createDocSaver, isMarkdownFile, isSaveShortcut, loadDrawerWidth, saveDrawerWidth,
  saveStatus, withFinalNewline,
} from '../renderer/src/data/markdownDrawer.ts';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const widths = (win) => [loadDrawerWidth('markdown', win), loadDrawerWidth('diff', win)];
const fresh = widths(1400);
store.set('markdownDrawerWidth', '900');
const migrated = widths(1400);
store.set('markdownDrawerWidth', '1000');
const wideMarkdown = widths(1400);
store.clear();
saveDrawerWidth('diff', 1010.4);
const diffOnly = [...widths(1400), [...store.keys()]];
saveDrawerWidth('markdown', 520);
const both = [...widths(1400), widths(900)];
store.set('markdownDrawerDiffWidth', 'oops');
const badDiff = widths(1400);

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const key = (k, mods = {}) => ({ key: k, metaKey: false, ctrlKey: false, altKey: false, ...mods });

/** A write that waits until release() so a test can edit while a save is in flight. */
function manualWrite(results = []) {
  const writes = [];
  let release = () => {};
  const write = (text) => {
    writes.push(text);
    const ok = results.length ? results.shift() : true;
    return new Promise((resolve) => (release = () => resolve(ok)));
  };
  return { write, writes, release: () => release() };
}

const tick = () => new Promise((r) => setTimeout(r, 0));
const states = [];
const cases = [];

// Edits during a save stay unsaved; the next save writes them.
{
  const w = manualWrite();
  const saver = createDocSaver('# a', w.write, (s) => states.push(s));
  saver.edit('# ab');
  const first = saver.save();
  await tick();
  saver.edit('# abc');
  w.release();
  const ok = await first;
  cases.push(['first save wrote the text at the time', [...w.writes], ['# ab']]);
  cases.push(['first save ok', ok, true]);
  cases.push(['edit during save still dirty', saver.isDirty(), true]);
  const second = saver.save();
  await tick();
  w.release();
  await second;
  cases.push(['second save wrote the later edit', w.writes, ['# ab', '# abc']]);
  cases.push(['clean after second save', saver.isDirty(), false]);
}

// Saves queue instead of overlapping, and a clean doc writes nothing.
{
  const w = manualWrite();
  const saver = createDocSaver('x', w.write, () => {});
  cases.push(['clean save writes nothing', [await saver.save(), w.writes.length], [true, 0]]);
  saver.edit('y');
  const a = saver.save();
  const b = saver.save();
  await tick();
  cases.push(['second save waits for the first', w.writes.length, 1]);
  w.release();
  await a;
  await b;
  cases.push(['nothing left to write after the first', w.writes, ['y']]);
}

// A failed write keeps the edits dirty and reports failure until a later save succeeds.
{
  const w = manualWrite([false, true]);
  const seen = [];
  const saver = createDocSaver('x', w.write, (s) => seen.push(s));
  saver.edit('y');
  const a = saver.save();
  await tick();
  w.release();
  cases.push(['failed save returns false', await a, false]);
  cases.push(['failed: still dirty and flagged', seen.at(-1), { dirty: true, saving: false, failed: true }]);
  const b = saver.save();
  await tick();
  w.release();
  await b;
  cases.push(['retry clears failure', seen.at(-1), { dirty: false, saving: false, failed: false }]);
  cases.push(['states only reported on change', seen.every((s, i) => i === 0 || !same(s, seen[i - 1])), true]);
}

// A write that throws counts as a failure, not a crash.
{
  const saver = createDocSaver('x', () => Promise.reject(new Error('disk')), () => {});
  saver.edit('y');
  cases.push(['throwing write returns false', await saver.save(), false]);
}

// The editor's normalization of the loaded file isn't an edit, but doesn't override real edits.
{
  const saver = createDocSaver('* a', () => Promise.resolve(true), () => {});
  saver.rebase('- a');
  cases.push(['normalize: not dirty', [saver.isDirty(), saver.text()], [false, '- a']]);
  saver.edit('- ab');
  saver.rebase('- a');
  cases.push(['normalize after an edit is ignored', [saver.isDirty(), saver.text()], [true, '- ab']]);
}

cases.push(
  ['status: saving wins', saveStatus(true, true, true), 'saving'],
  ['status: failed', saveStatus(true, false, true), 'failed'],
  ['status: unsaved', saveStatus(true, false, false), 'unsaved'],
  ['status: saved', saveStatus(false, false, false), 'saved'],
  ['md: ticket rewrite', isMarkdownFile('ticket-1-proposed-rewrite.md'), true],
  ['md: upper-case extension', isMarkdownFile('README.MD'), true],
  ['md: .mdx is not', isMarkdownFile('x.mdx'), false],
  ['md: .md.bak is not', isMarkdownFile('x.md.bak'), false],
  ['width: below min', clampDrawerWidth(100, 1400), DRAWER_MIN_WIDTH],
  ['width: leaves 320px for the chat', clampDrawerWidth(1300, 1400), 1080],
  ['width: narrow window keeps min', clampDrawerWidth(500, 500), DRAWER_MIN_WIDTH],
  ['width: rounds', clampDrawerWidth(600.6, 1400), 601],
  ['widths: nothing saved: markdown default, diff 70%', fresh, [DRAWER_DEFAULT_WIDTH, 980]],
  ['widths: the old single width is the markdown width', migrated, [900, 980]],
  ['widths: unsaved diff is never narrower than markdown', wideMarkdown, [1000, 1000]],
  ['widths: saving the diff leaves markdown alone', diffOnly, [DRAWER_DEFAULT_WIDTH, 1010, ['markdownDrawerDiffWidth']]],
  ['widths: each view keeps its own, clamped to the window', both, [520, 1010, [520, 580]]],
  ['widths: a bad saved value falls back to the default', badDiff, [520, 980]],
  ['newline: added when missing', withFinalNewline('# a'), '# a\n'],
  ['newline: kept when present', withFinalNewline('# a\n'), '# a\n'],
  ['newline: empty file stays empty', withFinalNewline(''), ''],
  ['shortcut: Cmd+S', isSaveShortcut(key('s', { metaKey: true })), true],
  ['shortcut: Ctrl+S', isSaveShortcut(key('s', { ctrlKey: true })), true],
  ['shortcut: Cmd+Shift+S (key "S")', isSaveShortcut(key('S', { metaKey: true })), true],
  ['shortcut: plain s', isSaveShortcut(key('s')), false],
  ['shortcut: Cmd+Alt+S', isSaveShortcut(key('s', { metaKey: true, altKey: true })), false],
);

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = same(actual, expected);
  if (!ok) failures++;
  const shown = JSON.stringify(actual);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(50)} → ${shown}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
