// Run: node scripts/check-issue-tags.mjs
import fs from 'node:fs';
import { createCodec } from '../renderer/src/data/issueTags.ts';

const fixture = fs.readFileSync(new URL('./fixtures/issue-tags-ticket.md', import.meta.url), 'utf8');
const TAG_1 = '<issue id="1" label="ROWS-1" href="https://linear.app/x/issue/ROWS-1/a" />';
const TAG_2 = '<issue id="2" label="ROWS-2" href="https://linear.app/x/issue/ROWS-2/b" />';
const LINK_1 = '[ROWS-1](https://linear.app/x/issue/ROWS-1/a "grok-issue-0")';
const LINK_2 = '[ROWS-2](https://linear.app/x/issue/ROWS-2/b "grok-issue-1")';

const two = createCodec(`See ${TAG_1} and ${TAG_2}.`);
const fx = createCodec(fixture);
const angled = createCodec('See [spec](<https://e.com/s>) and [plain](https://e.com/p).');
const odd = createCodec('<issue id="3" label="ROWS-3" /> <issue label="a" href="https://x.com/(y)" />');

const cases = [
  ['two tags on one line become links', two.markdown, `See ${LINK_1} and ${LINK_2}.`],
  ['links come back as the exact tags', two.decode(two.markdown), `See ${TAG_1} and ${TAG_2}.`],
  ['fixture has no tags left for MDXEditor', /<issue\b/.test(fx.markdown), false],
  ['fixture round-trips byte for byte', fx.decode(fx.markdown) === fixture, true],
  ['angle brackets: output without them gets them back',
    angled.decode('See [spec](https://e.com/s) and [plain](https://e.com/p).'), 'See [spec](<https://e.com/s>) and [plain](https://e.com/p).'],
  ['angle brackets: output that kept them is unchanged',
    angled.decode('See [spec](<https://e.com/s>) and [plain](https://e.com/p).'), 'See [spec](<https://e.com/s>) and [plain](https://e.com/p).'],
  ['token link written with angle brackets still restores',
    two.decode('[ROWS-1](<https://linear.app/x/issue/ROWS-1/a> "grok-issue-0")'), TAG_1],
  ['escaped label still restores', createCodec('<issue label="A_[b]" href="https://x.com/a" />').decode('[A\\_\\[b\\]](https://x.com/a "grok-issue-0")'),
    '<issue label="A_[b]" href="https://x.com/a" />'],
  ['edited label becomes a plain link', two.decode('[ROWS-1 fixed](https://linear.app/x/issue/ROWS-1/a "grok-issue-0")'),
    '[ROWS-1 fixed](https://linear.app/x/issue/ROWS-1/a)'],
  ['edited url becomes a plain link', two.decode('[ROWS-1](https://linear.app/x/other "grok-issue-0")'), '[ROWS-1](https://linear.app/x/other)'],
  ['a link Noah adds stays a link', two.decode('[ROWS-1](https://linear.app/x/issue/ROWS-1/a)'), '[ROWS-1](https://linear.app/x/issue/ROWS-1/a)'],
  ['unknown token index becomes a plain link', two.decode('[x](https://a.com "grok-issue-9")'), '[x](https://a.com)'],
  ['moved tag text still restores', two.decode(`${LINK_2} first, then ${LINK_1}`), `${TAG_2} first, then ${TAG_1}`],
  ['tags without href or with odd urls are left alone', odd.markdown, '<issue id="3" label="ROWS-3" /> <issue label="a" href="https://x.com/(y)" />'],
  ['text without tags is unchanged', createCodec('# Hi\n\n`{id}`\n').markdown, '# Hi\n\n`{id}`\n'],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(56)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
