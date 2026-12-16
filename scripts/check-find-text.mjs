// Run: node scripts/check-find-text.mjs
import { findMatches, isFindShortcut, joinPieces, locate, matchCountLabel, pieceMatches, stepMatch } from '../renderer/src/data/findText.ts';

const plain = { matchCase: false, wholeWord: false, regex: false };
const text = 'Widget widget WIDGETS sub-widget widget_v2 (widget) a.b a+b';
const spans = (q, o = {}) => findMatches(text, q, { ...plain, ...o }).map((m) => text.slice(m.start, m.end));
const key = (k, mods = {}) => ({ key: k, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...mods });

const pieces = joinPieces([
  { text: 'Hello ', newBlock: true },
  { text: 'bold', newBlock: false },
  { text: ' world', newBlock: false },
  { text: 'Next para', newBlock: true },
]);
const lengths = [6, 4, 6, 9];

const cases = [
  ['empty query finds nothing', findMatches(text, '', plain), []],
  ['ignores case by default', spans('widget').length, 6],
  ['Match Case', spans('widget', { matchCase: true }), ['widget', 'widget', 'widget', 'widget']],
  ['Whole Word skips WIDGETS and widget_v2', spans('widget', { wholeWord: true }), ['Widget', 'widget', 'widget', 'widget']],
  ['Whole Word + Match Case', spans('Widget', { wholeWord: true, matchCase: true }), ['Widget']],
  ['special characters are literal without Regex', [spans('a.b'), spans('a+b'), spans('(widget)')], [['a.b'], ['a+b'], ['(widget)']]],
  ['Regex', spans('w\\w+s', { regex: true }), ['WIDGETS']],
  ['Regex with Match Case', spans('^W\\w+', { regex: true, matchCase: true }), ['Widget']],
  ['invalid regex finds nothing', spans('(', { regex: true }), []],
  ['empty regex matches are skipped', spans('x*', { regex: true }), []],
  ['unicode word boundary', findMatches('café cafés', 'café', { ...plain, wholeWord: true }).length, 1],
  ['next wraps to the first', [stepMatch(0, 3, 1), stepMatch(2, 3, 1)], [1, 0]],
  ['previous wraps to the last', [stepMatch(0, 3, -1), stepMatch(2, 3, -1)], [2, 1]],
  ['no matches: no index', stepMatch(0, 0, 1), -1],
  ['count label', [matchCountLabel(1, 7, 'x'), matchCountLabel(0, 0, 'x'), matchCountLabel(0, 0, '')], ['2 of 7', 'No results', '']],
  ['Cmd+F and Ctrl+F only', [isFindShortcut(key('f', { metaKey: true })), isFindShortcut(key('F', { ctrlKey: true })), isFindShortcut(key('f', { metaKey: true, shiftKey: true })), isFindShortcut(key('f', { altKey: true, metaKey: true })), isFindShortcut(key('f'))], [true, true, false, false, false]],
  ['pieces join inline text, split blocks', pieces, { text: 'Hello bold world\nNext para', starts: [0, 6, 10, 17] }],
  ['a match across inline pieces', findMatches(pieces.text, 'o bold w', plain), [{ start: 4, end: 12 }]],
  ['no match across blocks', findMatches(pieces.text, 'world Next', plain), []],
  ['locate maps into pieces', [locate(pieces.starts, lengths, 4), locate(pieces.starts, lengths, 8), locate(pieces.starts, lengths, 12)], [{ piece: 0, offset: 4 }, { piece: 1, offset: 2 }, { piece: 2, offset: 2 }]],
  ['piece matches: [piece, offset, piece, offset], also across inline pieces', pieceMatches([{ text: 'Hello ', newBlock: true }, { text: 'bold', newBlock: false }, { text: ' world bold', newBlock: true }], 'o bold', plain), [[0, 4, 1, 4]]],
  ['piece matches: all of them, none across blocks', [pieceMatches([{ text: 'Fake plan', newBlock: true }, { text: 'plan B plan', newBlock: true }], 'plan', plain), pieceMatches([{ text: 'a', newBlock: true }, { text: 'b', newBlock: true }], 'ab', plain)], [[[0, 5, 0, 9], [1, 0, 1, 4], [1, 7, 1, 11]], []]],
  ['locate at a piece boundary and the end', [locate(pieces.starts, lengths, 6), locate(pieces.starts, lengths, 16), locate(pieces.starts, lengths, 26)], [{ piece: 1, offset: 0 }, { piece: 2, offset: 6 }, { piece: 3, offset: 9 }]],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(44)} → ${JSON.stringify(actual).slice(0, 110)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
