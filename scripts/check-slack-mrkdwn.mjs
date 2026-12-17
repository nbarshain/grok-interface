// Run: node scripts/check-slack-mrkdwn.mjs
import { parseInline, parseSlack } from '../renderer/src/data/slackMrkdwn.ts';

const text = (t) => ({ type: 'text', text: t });
const link = (url, label) => ({ type: 'link', url, label });
const line = (children, extra = {}) => ({ type: 'line', quote: false, bullet: false, children, ...extra });

const cases = [
  ['<url|label> is a link showing the label', parseInline('See <https://linear.app/rows/issue/ROWS-4927|4927> now'), [text('See '), link('https://linear.app/rows/issue/ROWS-4927', '4927'), text(' now')]],
  ['<url|label> with spaces in the label, http and mailto', parseInline('<https://example.com/page|Oct 30 Slack thread> <http://example.com|x> <mailto:fake@example.com|mail>'), [link('https://example.com/page', 'Oct 30 Slack thread'), text(' '), link('http://example.com', 'x'), text(' '), link('mailto:fake@example.com', 'mail')]],
  ['bare <url> is a link showing the URL', parseInline('<https://example.com/a_b_c>'), [link('https://example.com/a_b_c', 'https://example.com/a_b_c')]],
  ['[label](url) is a link', parseInline('a [Fake doc](https://example.com/doc) b'), [text('a '), link('https://example.com/doc', 'Fake doc'), text(' b')]],
  ['plain URL is a link, without trailing punctuation', parseInline('Go to https://example.com/x_y_z.'), [text('Go to '), link('https://example.com/x_y_z', 'https://example.com/x_y_z'), text('.')]],
  ['unsafe schemes stay raw text', [parseInline('<javascript:alert(1)|x>'), parseInline('[x](javascript:alert(1))'), parseInline('<data:text/html,hi>')], [[text('<javascript:alert(1)|x>')], [text('[x](javascript:alert(1))')], [text('<data:text/html,hi>')]]],
  ['*bold*, _italic_, ~strike~, `code`', parseInline('*b* _i_ ~s~ `c *not bold*`'), [{ type: 'bold', children: [text('b')] }, text(' '), { type: 'italic', children: [text('i')] }, text(' '), { type: 'strike', children: [text('s')] }, text(' '), { type: 'code', text: 'c *not bold*' }]],
  ['formatting nests, and wraps a link', parseInline('*Fix <https://example.com|this> _today_*'), [{ type: 'bold', children: [text('Fix '), link('https://example.com', 'this'), text(' '), { type: 'italic', children: [text('today')] }] }]],
  ['snake_case, 2*3*4 and lone markers stay plain', parseInline('use foo_bar_baz and 2*3*4, a * b, _ x _'), [text('use foo_bar_baz and 2*3*4, a * b, _ x _')]],
  ['underscores in a URL label link stay plain', parseInline('<https://example.com/_a_|my_file_name>'), [link('https://example.com/_a_', 'my_file_name')]],
  ['bullets (• - *), blank lines and line breaks', parseSlack('Hi team,\n\n• one <https://example.com|a>\n- two\n* three\nnot-a-bullet'), [line([text('Hi team,')]), line([]), line([text('one '), link('https://example.com', 'a')], { bullet: true }), line([text('two')], { bullet: true }), line([text('three')], { bullet: true }), line([text('not-a-bullet')])]],
  ['> quotes, and a quoted bullet', parseSlack('> quoted\n> • item\nafter'), [line([text('quoted')], { quote: true }), line([text('item')], { quote: true, bullet: true }), line([text('after')])]],
  ['``` code block kept verbatim, no formatting inside', parseSlack('Run:\n```\nnpm run *build* <https://x.com|x>\n```\nDone'), [line([text('Run:')]), { type: 'code', text: 'npm run *build* <https://x.com|x>' }, line([text('Done')])]],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(58)} → ${JSON.stringify(actual).slice(0, 110)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
