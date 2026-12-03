// Run: node scripts/check-markdown-drawer.mjs
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DRAWER_WIDTH, clampDrawerWidth, dragDrawerWidth, isMarkdownFile } from '../renderer/src/data/markdownDrawer.ts';

const require = createRequire(import.meta.url);
const { createMarkdownFiles } = require('../electron/markdownFiles.js');
const { OPEN_RESULT } = require('../electron/diffTargets.js');

const home = mkdtempSync(join(tmpdir(), 'md-drawer-'));
const proposed = join(home, 'rows', 'grok', 'tickets', 'proposed-versions');
mkdirSync(proposed, { recursive: true });
const NEW = 'ticket-1-new.md';
const REWRITE = 'ticket-2-proposed-rewrite.md';
writeFileSync(join(proposed, NEW), '# One\n');
writeFileSync(join(proposed, REWRITE), '# Two\n');
const onDisk = (name) => readFileSync(join(proposed, name), 'utf8');

const files = createMarkdownFiles(home);
const writeBeforeOpen = files.write(NEW, 'x');
const readNew = files.read(NEW);
const writeNew = files.write(NEW, '# One\n\n**bold**\n');
const newAfterWrite = onDisk(NEW);
const writeOther = files.write(REWRITE, 'x');
const writeNonString = files.write(NEW, 42);
const readMissing = files.read('ticket-3-new.md');
const writeAfterMissing = files.write(NEW, '# One again\n');
const readInvalid = files.read('../secret.md');
const readPath = files.read('proposed-versions/ticket-1-new.md');
const readRewrite = files.read(REWRITE);
const writeOldAfterSwitch = files.write(NEW, 'x');
const writeRewrite = files.write(REWRITE, '# Two edited\n');
rmSync(home, { recursive: true, force: true });

const cases = [
  ['.md is markdown', [isMarkdownFile('ticket-1-new.md'), isMarkdownFile('NOTES.MD')], [true, true]],
  ['other extensions are not', [isMarkdownFile('a.txt'), isMarkdownFile('a.mdx'), isMarkdownFile('a.md.bak')], [false, false, false]],
  ['width within range kept', clampDrawerWidth(500, 1400), 500],
  ['width below min clamps', clampDrawerWidth(100, 1400), DRAWER_WIDTH.min],
  ['width leaves room for the chat', clampDrawerWidth(2000, 1400), 1400 - DRAWER_WIDTH.keepFree],
  ['tiny window still gets min', clampDrawerWidth(500, 400), DRAWER_WIDTH.min],
  ['non-numeric gives 40% of the window', [clampDrawerWidth(NaN, 1400), clampDrawerWidth(NaN, 1000)], [560, 400]],
  ['default never below min', clampDrawerWidth(NaN, 600), DRAWER_WIDTH.min],
  ['dragging left widens', dragDrawerWidth(500, 900, 800, 1400), 600],
  ['dragging right narrows', dragDrawerWidth(500, 900, 1000, 1400), 400],
  ['drag result is clamped', dragDrawerWidth(500, 900, 0, 1400), 1400 - DRAWER_WIDTH.keepFree],
  ['write before any open is refused', writeBeforeOpen.ok, false],
  ['read returns content and path', [readNew.code, readNew.content, readNew.path], [OPEN_RESULT.OK, '# One\n', join(proposed, NEW)]],
  ['write to the open file works', writeNew.ok, true],
  ['written text is on disk verbatim', newAfterWrite, '# One\n\n**bold**\n'],
  ['write to another file is refused', writeOther.ok, false],
  ['non-string content is refused', writeNonString.ok, false],
  ['missing file reports MISSING', [readMissing.code, readMissing.missing], [OPEN_RESULT.MISSING, 'proposed']],
  ['failed open keeps the previous file writable', writeAfterMissing.ok, true],
  ['path traversal is rejected', readInvalid.code, OPEN_RESULT.INVALID],
  ['folder prefix is rejected', readPath.code, OPEN_RESULT.INVALID],
  ['opening another file moves write access', [readRewrite.code, writeOldAfterSwitch.ok, writeRewrite.ok], [OPEN_RESULT.OK, false, true]],
];

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = same(actual, expected);
  if (!ok) failures++;
  const shown = JSON.stringify(actual);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(48)} → ${shown}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
