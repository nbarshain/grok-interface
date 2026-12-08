// Run: node scripts/check-raw-tags.mjs
// Parses with the same micromark extensions MDXEditor's core uses (mdxJsx + mdxMd) and serializes the way it saves.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createRawTagCodec, embedCard } from '../renderer/src/data/rawTags.ts';

const fromRenderer = createRequire(new URL('../renderer/package.json', import.meta.url));
const load = (name) => import(pathToFileURL(fromRenderer.resolve(name)).href);
const { htmlTags } = await load('@mdxeditor/editor');
const { fromMarkdown } = await load('mdast-util-from-markdown');
const { toMarkdown } = await load('mdast-util-to-markdown');
const { mdxJsx } = await load('micromark-extension-mdx-jsx');
const { mdxMd } = await load('micromark-extension-mdx-md');
const { mdxJsxFromMarkdown, mdxJsxToMarkdown } = await load('mdast-util-mdx-jsx');

const parse = (md) => fromMarkdown(md, { extensions: [mdxJsx(), mdxMd()], mdastExtensions: [mdxJsxFromMarkdown()] });
const serialize = (tree) => toMarkdown(tree, { extensions: [mdxJsxToMarkdown()], bullet: '-', rule: '-' });
const parses = (md) => {
  try {
    parse(md);
    return true;
  } catch {
    return false;
  }
};
/** Open, let the editor re-serialize, save. Like the drawer's saves, the output ends with a newline. */
const roundTrip = (text, edit = (tree) => tree) => {
  const codec = createRawTagCodec(text, htmlTags);
  return codec.decode(serialize(edit(parse(codec.markdown))));
};
const find = (tree, test) => {
  const stack = [tree];
  while (stack.length) {
    const node = stack.shift();
    if (test(node)) return node;
    if (node.children) stack.push(...node.children);
  }
  return null;
};
const fixture = fs.readFileSync(new URL('./fixtures/linear-tags-ticket.md', import.meta.url), 'utf8');
const COMMENT = '<linear-comment id="00000000-1111-2222-3333-444444444444" resolved="false">';
const EMBED = '<linear-embed type="figma">{"href":"https://www.figma.com/design/EXAMPLE/File?node-id=1-2","title":"Example Design","nodeName":null,"fetched":true}</linear-embed>';
const fx = createRawTagCodec(fixture, htmlTags);
const fxTree = parse(fx.markdown);
const edited = roundTrip(fixture, (tree) => {
  const text = find(tree, (n) => n.type === 'text' && n.value.startsWith('The fake widget export'));
  text.value = text.value.replace('The fake widget export', 'The edited fake widget export');
  return tree;
});
const emptied = roundTrip('Hi <linear-comment id="x" resolved="false">gone</linear-comment> there', (tree) => {
  find(tree, (n) => n.type === 'mdxJsxTextElement').children = [];
  return tree;
});

const cases = [
  ['fixture fails to parse as is (the bug)', parses(fixture), false],
  ['stray < alone fails to parse as is', parses('Done in <5 days and a < b.'), false],
  ['fixture parses once encoded', parses(fx.markdown), true],
  ['comment in a bullet is an inline element with its text', (() => {
    const el = find(fxTree, (n) => n.type === 'mdxJsxTextElement' && n.name === 'linear-comment');
    return [find(fxTree, (n) => n.type === 'listItem' && find(n, (c) => c === el)) !== null, el?.children[0]?.value];
  })(), [true, 'CSV and JSON']],
  ['resolved state is kept for the editor', find(fxTree, (n) => n.name === 'linear-comment' && n.attributes.some((a) => a.name === 'resolved' && a.value === 'true')) !== null, true],
  ['embed is one block element', find(fxTree, (n) => n.type === 'mdxJsxFlowElement' && n.name === 'linear-embed')?.children.length, 0],
  ['unknown tags pass through', ['sample-note', 'sample-marker'].map((name) => find(fxTree, (n) => n.name === name) !== null), [true, true]],
  ['code is untouched', fx.markdown.includes("`a < b`") && fx.markdown.includes("if (rows < 5) return '<linear-comment>';"), true],
  ['decode of the editor copy is byte for byte', fx.decode(fx.markdown) === fixture, true],
  ['fixture round-trips byte for byte through parse and save', roundTrip(fixture) === fixture, true],
  ['an unrelated edit changes only that text', edited === fixture.replace('The fake widget export', 'The edited fake widget export'), true],
  ['edited save keeps tags and attributes exactly', [COMMENT, EMBED, '<sample-marker id="m1" />', '</linear-comment>'].every((t) => edited.includes(t)), true],
  ['stray <: escaped for the editor', createRawTagCodec('Done in <5 days and a < b, x <= y, <-1.', htmlTags).markdown, 'Done in \\<5 days and a \\< b, x \\<= y, \\<-1.'],
  ['stray <: round-trips', roundTrip('Done in <5 days and a < b, x <= y, <-1.'), 'Done in <5 days and a < b, x <= y, <-1.' + '\n'],
  ['stray <: already escaped stays escaped', createRawTagCodec('a \\< b and c < d', htmlTags).markdown, 'a \\< b and c \\< d'],
  ['stray < before a letter that is no tag', roundTrip('if x<y then'), 'if x<y then' + '\n'],
  ['text Noah types that looks like a tag stays escaped', createRawTagCodec('x < 1', htmlTags).decode('x \\< 1 and \\<b> tag'), 'x < 1 and \\<b> tag'],
  ['link with angle-bracket destination is left alone', createRawTagCodec('[a](<https://e.com/a b>) < c', htmlTags).markdown, '[a](<https://e.com/a b>) \\< c'],
  ['HTML the editor handles stays as is', createRawTagCodec('<u>under</u> and <!-- note --> < 2', htmlTags).markdown, '<u>under</u> and <!-- note --> \\< 2'],
  ['odd attribute syntax still restores exactly', roundTrip("See <linear-comment  resolved=false id='a'>this</linear-comment>."), "See <linear-comment  resolved=false id='a'>this</linear-comment>." + '\n'],
  ['unclosed unknown tag becomes self-closing and restores', roundTrip('Line with <sample-open kind="x"> and text'), 'Line with <sample-open kind="x"> and text' + '\n'],
  ['comment with its text deleted comes back as an empty pair', emptied, 'Hi <linear-comment id="x" resolved="false"></linear-comment> there' + '\n'],
  ['braces and an "export" line survive a save', roundTrip('Use {name} here < 3\n\nexport the fake rows\n'), 'Use {name} here < 3\n\nexport the fake rows\n'],
  ['\\= the editor adds comes off; doubled or lone ones stay', createRawTagCodec('x < y', htmlTags).decode('x \\<\\= y, a \\= b, \\=\\=mark\\=\\= and `c \\= d`\n\nTitle\n\\=\n'),
    'x <= y, a = b, \\=\\=mark\\=\\= and `c \\= d`\n\nTitle\n\\=\n'],
  ['\\= comes off in files without < too', createRawTagCodec('a = b', htmlTags).decode('a \\= b\n'), 'a = b\n'],
  ['misnested tags still fail, so the drawer keeps its plain-text view', parses(createRawTagCodec('**a <linear-comment id="x">b** c</linear-comment>', htmlTags).markdown), false],
  ['text without < is untouched', createRawTagCodec('# Hi {x}\n', htmlTags).markdown, '# Hi {x}\n'],
  ['embed card: title and link', embedCard(encodeURIComponent('{"href":"https://www.figma.com/design/EXAMPLE","title":"Example Design"}')), { title: 'Example Design', href: 'https://www.figma.com/design/EXAMPLE' }],
  ['embed card: untitled uses the link', embedCard(encodeURIComponent('{"href":"https://e.com/x"}')), { title: 'https://e.com/x', href: 'https://e.com/x' }],
  ['embed card: bad JSON shows the raw text', embedCard(encodeURIComponent('not json')), { title: 'Embed', raw: 'not json' }],
];

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = same(actual, expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(60)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
if (roundTrip(fixture) !== fixture) console.log('--- round trip ---\n' + roundTrip(fixture));
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
