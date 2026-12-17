// Run: node scripts/check-question-drafts.mjs
import { loadQuestionDrafts, pruneQuestionDrafts, saveQuestionDrafts, withoutQuestionDrafts, withQuestionDraft } from '../renderer/src/data/questionDrafts.ts';

const memory = (initial) => {
  const items = new Map(initial === undefined ? [] : [['grok-question-drafts', initial]]);
  return { getItem: (k) => items.get(k) ?? null, setItem: (k, v) => items.set(k, v) };
};

// Noah types into 2 of 3 questions on message m1, and picks B on a choice question.
let drafts = {};
drafts = withQuestionDraft(drafts, 'm1:1', { text: 'Fake answer one' });
drafts = withQuestionDraft(drafts, 'm1:2', { text: 'Fake answer two\n- with a list' });
drafts = withQuestionDraft(drafts, 'm1:3', { text: '' });
drafts = withQuestionDraft(drafts, 'm1:4', { pick: 'B' });
const storage = memory();
saveQuestionDrafts(storage, drafts);
const restored = loadQuestionDrafts(storage);
const afterOne = withoutQuestionDrafts(restored, ['m1:1']);
const afterAll = withoutQuestionDrafts(afterOne, ['m1:2', 'm1:4']);

const cases = [
  ['saves each question separately; blank boxes save nothing', drafts, { 'm1:1': { text: 'Fake answer one' }, 'm1:2': { text: 'Fake answer two\n- with a list' }, 'm1:4': { pick: 'B' } }],
  ['restores exactly what was saved (after a reload)', restored, drafts],
  ['clearing a box removes its draft; whitespace counts as blank', [withQuestionDraft(drafts, 'm1:1', { text: '' })['m1:1'], withQuestionDraft(drafts, 'm1:1', { text: '  \n ' })['m1:1']], [undefined, undefined]],
  ['typed text keeps its spaces and line breaks', withQuestionDraft({}, 'm1:1', { text: '  indented\n\nnext ' }), { 'm1:1': { text: '  indented\n\nnext ' } }],
  ['Send on one question clears only that one', afterOne, { 'm1:2': { text: 'Fake answer two\n- with a list' }, 'm1:4': { pick: 'B' } }],
  ['Send all clears every sent question', afterAll, {}],
  ['other cards are untouched by a Send', withoutQuestionDrafts({ 'm1:1': { text: 'a' }, 'm2:1': { text: 'b' } }, ['m1:1']), { 'm2:1': { text: 'b' } }],
  ['missing or corrupt storage loads as nothing', [loadQuestionDrafts(memory()), loadQuestionDrafts(memory('{not json')), loadQuestionDrafts(memory('[1,2]')), loadQuestionDrafts(memory('null')), loadQuestionDrafts(memory('"text"'))], [{}, {}, {}, {}, {}]],
  ['odd entries are dropped, good ones kept', loadQuestionDrafts(memory(JSON.stringify({ 'm1:1': { text: 'ok' }, 'm1:2': 'bare string', 'm1:3': { text: 5, pick: '' }, 'm1:4': null, 'm1:5': { text: '  ', pick: 'A', extra: true } }))), { 'm1:1': { text: 'ok' }, 'm1:5': { pick: 'A' } }],
  ['a storage that throws on save is ignored', (() => {
    saveQuestionDrafts({ getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } }, drafts);
    return 'no throw';
  })(), 'no throw'],
  ['prune keeps drafts only for messages that still exist (ids with colons too)', pruneQuestionDrafts({ 'm1:1': { text: 'a' }, 'gone:1': { text: 'b' }, 'msg:with:colon:2': { text: 'c' }, 'm1:other': { text: 'd' } }, new Set(['m1', 'msg:with:colon'])), { 'm1:1': { text: 'a' }, 'msg:with:colon:2': { text: 'c' }, 'm1:other': { text: 'd' } }],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(70)} → ${JSON.stringify(actual).slice(0, 100)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
