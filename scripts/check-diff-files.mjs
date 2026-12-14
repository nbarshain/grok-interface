// Run: node scripts/check-diff-files.mjs
import { createRequire } from 'node:module';
import {
  OPEN_RESULT, backupFetchMessage, createClickGate, diffRef, fallbackMessage, panelFetchMessage, parseDiffFile, proposedPath, splitDiffFiles,
} from '../renderer/src/data/diffFiles.ts';

const require = createRequire(import.meta.url);
const { diffTarget, findCursorCli, CURSOR_FALLBACKS, OPEN_RESULT: MAIN_RESULT } = require('../electron/diffTargets.js');

const gate = createClickGate(5000);
const gateRuns = [
  gate('t1\npr-1-body-proposed.md', 0),
  gate('t1\npr-1-body-proposed.md', 300),
  gate('t1\npr-1-body-proposed.md', 4999),
  gate('t1\nticket-1-proposed-rewrite.md', 400),
  gate('t2\npr-1-body-proposed.md', 500),
  gate('t1\npr-1-body-proposed.md', 5000),
];
const CMD = '/diff-tickets-and-pr-descriptions';

// names: always links; ifExists: bare feature-plan names, links only when the file is in feature-plans/.
const names = (text) => splitDiffFiles(text).filter((p) => typeof p !== 'string' && !p.ifExists).map((p) => p.fileName);
const ifExists = (text) => splitDiffFiles(text).filter((p) => typeof p !== 'string' && p.ifExists).map((p) => p.fileName);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const HOME = '/Users/example';
const G = `${HOME}/rows/grok`;

const cases = [
  ['ticket rewrite', names('See ticket-4999-proposed-rewrite.md for the rewrite.'), ['ticket-4999-proposed-rewrite.md']],
  ['new ticket', names('New ticket: ticket-ab1-export-widgets-to-csv-new.md'), ['ticket-ab1-export-widgets-to-csv-new.md']],
  ['PR body', names('PR body in pr-1467-body-proposed.md.'), ['pr-1467-body-proposed.md']],
  ['path-prefixed', names('Wrote proposed-versions/ticket-4999-proposed-rewrite.md'), ['ticket-4999-proposed-rewrite.md']],
  ['inside inline code', names('`proposed-versions/pr-1467-body-proposed.md`'), ['pr-1467-body-proposed.md']],
  ['all three in list items', names('1. ticket-1-proposed-rewrite.md\n2. pr-2-body-proposed.md\n- ticket-x-new.md'), ['ticket-1-proposed-rewrite.md', 'pr-2-body-proposed.md', 'ticket-x-new.md']],
  ['text kept around matches', same(splitDiffFiles('a pr-1-body-proposed.md b'), ['a ', { fileName: 'pr-1-body-proposed.md', text: 'pr-1-body-proposed.md' }, ' b']), true],
  ['plan: full path always links, text kept', same(splitDiffFiles('See ~/rows/grok/feature-plans/qa-roundtable-pay-breakdown-2026-12-14.md now'),
    ['See ', { fileName: 'feature-plans/qa-roundtable-pay-breakdown-2026-12-14.md', text: '~/rows/grok/feature-plans/qa-roundtable-pay-breakdown-2026-12-14.md' }, ' now']), true],
  ['plan: full path in inline code', names('`~/rows/grok/feature-plans/fake-plan.md`'), ['feature-plans/fake-plan.md']],
  ['plan: bare name links only if it exists', [names('Plan: fake-plan.md'), ifExists('Plan: fake-plan.md')], [[], ['feature-plans/fake-plan.md']]],
  ['plan: bare README.md is only a maybe', ifExists('see README.md'), ['feature-plans/README.md']],
  ['plan: ticket/PR patterns win', [names('ticket-1-new.md pr-2-body-proposed.md'), ifExists('ticket-1-new.md pr-2-body-proposed.md')], [['ticket-1-new.md', 'pr-2-body-proposed.md'], []]],
  ['plan: another folder never links', [names('docs/fake-plan.md'), ifExists('docs/fake-plan.md'), ifExists('/tmp/feature-plans/x.md')], [[], [], []]],
  ['plan: longer prefix is not the plans path', names('x~/rows/grok/feature-plans/fake-plan.md'), []],
  ['html plan: full path always links', names('Open ~/rows/grok/feature-plans/fake-plan.html'), ['feature-plans/fake-plan.html']],
  ['html plan: bare name links only if it exists', [names('fake-plan.html'), ifExists('see fake-plan.html.')], [[], ['feature-plans/fake-plan.html']]],
  ['html plan: other extensions and folders never link', [names('x.htm x.html.bak x.htmlx docs/x.html'), ifExists('x.htm x.html.bak x.htmlx docs/x.html')], [[], []]],
  ['html plan: traversal never parses', [parseDiffFile('feature-plans/../x.html'), parseDiffFile('feature-plans/a/b.html'), parseDiffFile('feature-plans/x.htm')], [null, null, null]],
  ['html plan: proposed path', proposedPath('feature-plans/fake-plan.html'), '~/rows/grok/feature-plans/fake-plan.html'],
  ['plan: traversal never parses', [parseDiffFile('feature-plans/../x.md'), parseDiffFile('feature-plans/a/b.md'), parseDiffFile('feature-plans/.hidden.md')], [null, null, null]],
  ['rejects ../x.md', names('../x.md'), []],
  ['rejects ticket-.md', names('ticket-.md'), []],
  ['rejects .txt extension', names('ticket-4999-proposed-rewrite.txt'), []],
  ['rejects .md.bak', names('ticket-4999-proposed-rewrite.md.bak'), []],
  ['rejects longer name prefix', names('myticket-1-proposed-rewrite.md'), []],
  ['rejects pr body without -proposed', names('pr-1467-body.md'), []],
  ['parse: slash in name', parseDiffFile('ticket-../etc-proposed-rewrite.md'), null],
  ['parse: path is not a bare name', parseDiffFile('proposed-versions/pr-1-body-proposed.md'), null],
  ['parse: ticket', same(parseDiffFile('ticket-4999-proposed-rewrite.md'), { kind: 'ticket', name: '4999' }), true],
  ['parse: new ticket', same(parseDiffFile('ticket-be1-x-new.md'), { kind: 'new', name: 'be1-x' }), true],
  ['parse: ticket-foo-new.md is only a new ticket', same(parseDiffFile('ticket-foo-new.md'), { kind: 'new', name: 'foo' }), true],
  ['parse: name "new" is still a rewrite', same(parseDiffFile('ticket-new-proposed-rewrite.md'), { kind: 'ticket', name: 'new' }), true],
  ['parse: name "proposed-rewrite" is a new ticket', same(parseDiffFile('ticket-proposed-rewrite-new.md'), { kind: 'new', name: 'proposed-rewrite' }), true],
  ['parse: ticket-new.md has no name', parseDiffFile('ticket-new.md'), null],
  ['rejects old ticket-draft-x.md', names('Old style: ticket-draft-x.md and ticket-draft-ab1-export.md'), []],
  ['parse: ticket-draft-x.md', parseDiffFile('ticket-draft-x.md'), null],
  ['main: ticket paths', same(diffTarget('ticket-4999-proposed-rewrite.md', HOME), {
    kind: 'ticket',
    current: `${G}/tickets/backups/ticket-4999-current.md`,
    proposed: `${G}/tickets/proposed-versions/ticket-4999-proposed-rewrite.md`,
  }), true],
  ['main: PR paths', same(diffTarget('pr-1467-body-proposed.md', HOME), {
    kind: 'pr',
    current: `${G}/pr-descriptions/backups/pr-1467-body-current.md`,
    proposed: `${G}/pr-descriptions/proposed-versions/pr-1467-body-proposed.md`,
  }), true],
  ['main: new ticket path, no backup', same(diffTarget('ticket-be1-x-new.md', HOME), {
    kind: 'new',
    current: null,
    proposed: `${G}/tickets/proposed-versions/ticket-be1-x-new.md`,
  }), true],
  ['main: name "new" rewrite diffs against its backup', diffTarget('ticket-new-proposed-rewrite.md', HOME)?.current, `${G}/tickets/backups/ticket-new-current.md`],
  ['main: ticket-foo-new.md has no backup', diffTarget('ticket-foo-new.md', HOME)?.current, null],
  ['main: rejects ticket-draft-x.md', diffTarget('ticket-draft-x.md', HOME), null],
  ['main: rejects ../x.md', diffTarget('../x.md', HOME), null],
  ['main: rejects path-prefixed name', diffTarget('../../ticket-1-proposed-rewrite.md', HOME), null],
  ['main: plan path, no backup', same(diffTarget('feature-plans/qa-roundtable-pay-breakdown-2026-12-14.md', HOME), {
    kind: 'plan',
    current: null,
    proposed: `${G}/feature-plans/qa-roundtable-pay-breakdown-2026-12-14.md`,
  }), true],
  ['main: plan rejects traversal and folders', ['feature-plans/../x.md', 'feature-plans/a/b.md', 'feature-plans/..md', '../feature-plans/x.md', 'feature-plans/x.md/'].map((f) => diffTarget(f, HOME)), [null, null, null, null, null]],
  ['main: html plan path', diffTarget('feature-plans/fake-plan.html', HOME)?.proposed, `${G}/feature-plans/fake-plan.html`],
  ['main: html plan rejects traversal and other types', ['feature-plans/../x.html', 'feature-plans/a/b.html', 'feature-plans/x.htm', 'feature-plans/x.js'].map((f) => diffTarget(f, HOME)), [null, null, null, null]],
  ['main: a bare .md is not a plan', diffTarget('fake-plan.md', HOME), null],
  ['main: rejects non-string', diffTarget({ toString: () => 'pr-1-body-proposed.md' }, HOME), null],
  ['cli: PATH first', findCursorCli('/bin:/opt/x', (f) => f === '/opt/x/cursor' || f === CURSOR_FALLBACKS[0]), '/opt/x/cursor'],
  ['cli: app bundle fallback', findCursorCli('/usr/bin:/bin', (f) => CURSOR_FALLBACKS.includes(f)), CURSOR_FALLBACKS[0]],
  ['cli: homebrew fallback', findCursorCli(undefined, (f) => f === '/opt/homebrew/bin/cursor'), '/opt/homebrew/bin/cursor'],
  ['cli: relative PATH entry ignored', findCursorCli('.:bin', () => true), CURSOR_FALLBACKS[0]],
  ['cli: none found', findCursorCli('/bin', () => false), null],
  ['result codes match main, OK is the only 0', same(OPEN_RESULT, MAIN_RESULT) && new Set(Object.values(OPEN_RESULT)).size === 5 && OPEN_RESULT.OK === 0, true],
  ['ref: ticket', diffRef('ticket-4999-proposed-rewrite.md'), 'ROWS-4999'],
  ['ref: PR', diffRef('pr-1467-body-proposed.md'), 'PR-1467'],
  ['ref: new ticket is the file name', diffRef('ticket-ab1-export-widgets-to-csv-new.md'), 'ticket-ab1-export-widgets-to-csv-new.md'],
  ['ref: rewrite named "new"', diffRef('ticket-new-proposed-rewrite.md'), 'ROWS-new'],
  ['ref: invalid', diffRef('../x.md'), null],
  ['fallback: OK sends nothing', fallbackMessage('pr-1467-body-proposed.md', { code: OPEN_RESULT.OK }), null],
  ['fallback: INVALID sends nothing', fallbackMessage('pr-1467-body-proposed.md', { code: OPEN_RESULT.INVALID }), null],
  ['fallback: invalid name sends nothing', fallbackMessage('../x.md', { code: OPEN_RESULT.MISSING, missing: 'backup' }), null],
  ['fallback: backup missing', fallbackMessage('ticket-4999-proposed-rewrite.md', { code: OPEN_RESULT.MISSING, missing: 'backup' }), `${CMD} ROWS-4999 (app: backup missing)`],
  ['fallback: proposed missing', fallbackMessage('pr-1467-body-proposed.md', { code: OPEN_RESULT.MISSING, missing: 'proposed' }), `${CMD} PR-1467 (app: proposed file missing)`],
  ['fallback: new ticket missing', fallbackMessage('ticket-ab1-x-new.md', { code: OPEN_RESULT.MISSING, missing: 'proposed' }), `${CMD} ticket-ab1-x-new.md (app: new ticket file missing)`],
  ['fallback: no CLI', fallbackMessage('pr-1467-body-proposed.md', { code: OPEN_RESULT.NO_CLI }), `${CMD} PR-1467 (app: Cursor CLI not found)`],
  ['fallback: new ticket launch failed', fallbackMessage('ticket-ab1-x-new.md', { code: OPEN_RESULT.LAUNCH_FAILED }), `${CMD} ticket-ab1-x-new.md (app: Cursor launch failed)`],
  ['debounce: same link at 0, 300, 4999, then 5000 ms', [gateRuns[0], gateRuns[1], gateRuns[2], gateRuns[5]], [true, false, false, true]],
  ['debounce: other link or thread not blocked', [gateRuns[3], gateRuns[4]], [true, true]],
];

const samples = [
  'ticket-4999-proposed-rewrite.md', 'ticket-ab1-export-widgets-to-csv-new.md', 'pr-1467-body-proposed.md', 'ticket-new-proposed-rewrite.md', 'ticket-draft-x.md',
  '../x.md', 'ticket-.md', 'ticket-4999-proposed-rewrite.txt', 'pr-a/b-body-proposed.md', 'ticket-a..b-proposed-rewrite.md',
  'feature-plans/fake-plan.md', 'feature-plans/a..b.md', 'feature-plans/../x.md', 'feature-plans/x/y.md',
];
for (const s of samples) {
  cases.push([`renderer and main agree: ${s}`, (parseDiffFile(s) === null) === (diffTarget(s, HOME) === null), true]);
  const at = proposedPath(s);
  cases.push([`proposed path matches main: ${s}`, at && at.replace('~', HOME), diffTarget(s, HOME)?.proposed ?? null]);
}
const ASK = "Don't open Cursor; the app opens it in its panel.";
cases.push(
  ['panel fetch: ticket names the path and skips the diff command', panelFetchMessage('ticket-9102-proposed-rewrite.md'),
    `ROWS-9102: ticket-9102-proposed-rewrite.md isn't on disk (app: proposed file missing). Please save it to ~/rows/grok/tickets/proposed-versions/ticket-9102-proposed-rewrite.md and reply here. ${ASK}`],
  ['panel fetch: PR', panelFetchMessage('pr-1467-body-proposed.md'),
    `PR-1467: pr-1467-body-proposed.md isn't on disk (app: proposed file missing). Please save it to ~/rows/grok/pr-descriptions/proposed-versions/pr-1467-body-proposed.md and reply here. ${ASK}`],
  ['panel fetch: new ticket is named once', panelFetchMessage('ticket-ab1-x-new.md'),
    `ticket-ab1-x-new.md isn't on disk (app: proposed file missing). Please save it to ~/rows/grok/tickets/proposed-versions/ticket-ab1-x-new.md and reply here. ${ASK}`],
  ['panel fetch: plan names the plans folder', panelFetchMessage('feature-plans/fake-plan.md'),
    `feature-plans/fake-plan.md isn't on disk (app: proposed file missing). Please save it to ~/rows/grok/feature-plans/fake-plan.md and reply here. ${ASK}`],
  ['fallback: plans never send the diff command', fallbackMessage('feature-plans/fake-plan.md', { code: OPEN_RESULT.NO_CLI }), null],
  ['panel fetch: invalid name sends nothing', panelFetchMessage('../x.md'), null],
  ['backup fetch: ticket rewrite names the exact path', backupFetchMessage('ticket-9102-proposed-rewrite.md', `${G}/tickets/backups/ticket-9102-current.md`),
    `The backup for ROWS-9102 is missing. Please fetch the current ROWS-9102 description from Linear and save it, unchanged, to ${G}/tickets/backups/ticket-9102-current.md, then reply in this thread when it's saved.`],
  ['backup fetch: PR bodies are not fetched from Linear', backupFetchMessage('pr-1467-body-proposed.md', '/x'), null],
  ['backup fetch: new tickets have no backup', backupFetchMessage('ticket-ab1-x-new.md', '/x'), null],
  ['backup fetch: invalid name sends nothing', backupFetchMessage('../x.md', '/x'), null],
);

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = same(actual, expected);
  if (!ok) failures++;
  const shown = JSON.stringify(actual);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(62)} → ${shown}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
