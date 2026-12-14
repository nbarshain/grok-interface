// Run: node scripts/check-file-watch.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { watchTextFile } = createRequire(import.meta.url)('../electron/fileWatch.js');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grok-watch-'));
const file = path.join(dir, 'ticket-fake-proposed-rewrite.md');
fs.writeFileSync(file, '# Fake ticket\n');
const seen = [];
const stop = watchTextFile(file, (text) => seen.push(text), 50);
const settle = () => new Promise((r) => setTimeout(r, 300));
const step = async (fn) => {
  const before = seen.length;
  fn();
  await settle();
  return seen.slice(before);
};

const cases = [
  ['append: one debounced change with the new text', await step(() => fs.appendFileSync(file, '- fake line\n')), ['# Fake ticket\n- fake line\n']],
  ['several quick writes: one change, the last text', await step(() => ['a\n', 'b\n', 'c\n'].forEach((t) => fs.appendFileSync(file, t))), ['# Fake ticket\n- fake line\na\nb\nc\n']],
  ['atomic write (temp + rename): seen', await step(() => (fs.writeFileSync(`${file}.tmp`, '# Fake v2\n'), fs.renameSync(`${file}.tmp`, file))), ['# Fake v2\n']],
  ['after the rename it still watches the new file', await step(() => fs.appendFileSync(file, 'more\n')), ['# Fake v2\nmore\n']],
  ['same text rewritten: nothing', await step(() => fs.writeFileSync(file, '# Fake v2\nmore\n')), []],
  ['removed: null', await step(() => fs.unlinkSync(file)), [null]],
];
// Missing files are polled every 500 ms.
fs.writeFileSync(file, '# Fake back\n');
await new Promise((r) => setTimeout(r, 1200));
cases.push(['recreated after removal: seen', seen.at(-1), '# Fake back\n']);
stop();
cases.push(['stopped: later writes are ignored', await step(() => fs.appendFileSync(file, 'ignored\n')), []]);
fs.rmSync(dir, { recursive: true });

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(56)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
