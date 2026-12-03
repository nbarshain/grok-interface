// Run: node scripts/check-list-continuation.mjs
import { listContinuation } from '../renderer/src/data/listContinuation.ts';

// "|" marks the cursor in both the input and the expected output.
const run = (marked) => {
  const cursor = marked.indexOf('|');
  const { text, cursor: next, kind } = listContinuation(marked.replace('|', ''), cursor);
  return { out: text.slice(0, next) + '|' + text.slice(next), kind };
};

const cases = [
  ['"1. a" continues to "2. "', '1. a|', '1. a\n2. |', 'continue'],
  ['"9. x" continues to "10. "', '9. x|', '9. x\n10. |', 'continue'],
  ['empty "2. " ends the list', '1. a\n2. |', '1. a\n|', 'end'],
  ['empty marker with trailing spaces ends the list', '1. a\n2.   |', '1. a\n|', 'end'],
  ['non-list line is a plain newline', 'Thanks|', 'Thanks\n|', 'plain'],
  ['cursor mid-item splits into next item', '1. abc|def', '1. abc\n2. |def', 'continue'],
  ['indented "  1. a" keeps the indent', '  1. a|', '  1. a\n  2. |', 'continue'],
  ['last item of three', 'Answers:\n1. Yes\n2. No\n3. Maybe|', 'Answers:\n1. Yes\n2. No\n3. Maybe\n4. |', 'continue'],
  ['list item in the middle of the text', '1. a|\nlater text', '1. a\n2. |\nlater text', 'continue'],
  ['cursor inside the marker is a plain newline', '1|. a', '1\n|. a', 'plain'],
  ['"1.5" without a space is not a list', '1.5 kg|', '1.5 kg\n|', 'plain'],
  ['empty text', '|', '\n|', 'plain'],
];

let failures = 0;
for (const [name, input, expected, expectedKind] of cases) {
  const { out, kind } = run(input);
  const ok = out === expected && kind === expectedKind;
  if (!ok) failures++;
  const show = (s) => JSON.stringify(s);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(48)} ${show(input)} → ${show(out)} (${kind})${ok ? '' : `  expected ${show(expected)} (${expectedKind})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
