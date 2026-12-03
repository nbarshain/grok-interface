// Run: node scripts/check-diff-files.mjs
import { createRequire } from 'node:module';
import {
  OPEN_RESULT, createClickGate, diffRef, fallbackMessage, parseDiffFile, splitDiffFiles,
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

const names = (text) => splitDiffFiles(text).filter((p) => typeof p !== 'string').map((p) => p.fileName);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const HOME = '/Users/example';
const G = `${HOME}/rows/grok`;

const cases = [
  ['ticket rewrite', names('See ticket-4999-proposed-rewrite.md for the rewrite.'), ['ticket-4999-proposed-rewrite.md']],
  ['new-ticket draft', names('Draft: ticket-draft-ab1-export-widgets-to-csv.md'), ['ticket-draft-ab1-export-widgets-to-csv.md']],
  ['PR body', names('PR body in pr-1467-body-proposed.md.'), ['pr-1467-body-proposed.md']],
  ['path-prefixed', names('Wrote proposed-versions/ticket-4999-proposed-rewrite.md'), ['ticket-4999-proposed-rewrite.md']],
  ['inside inline code', names('`proposed-versions/pr-1467-body-proposed.md`'), ['pr-1467-body-proposed.md']],
  ['all three in list items', names('1. ticket-1-proposed-rewrite.md\n2. pr-2-body-proposed.md\n- ticket-draft-x.md'), ['ticket-1-proposed-rewrite.md', 'pr-2-body-proposed.md', 'ticket-draft-x.md']],
  ['text kept around matches', same(splitDiffFiles('a pr-1-body-proposed.md b'), ['a ', { fileName: 'pr-1-body-proposed.md' }, ' b']), true],
  ['rejects ../x.md', names('../x.md'), []],
  ['rejects ticket-.md', names('ticket-.md'), []],
  ['rejects .txt extension', names('ticket-4999-proposed-rewrite.txt'), []],
  ['rejects .md.bak', names('ticket-4999-proposed-rewrite.md.bak'), []],
  ['rejects longer name prefix', names('myticket-1-proposed-rewrite.md'), []],
  ['rejects pr body without -proposed', names('pr-1467-body.md'), []],
  ['parse: slash in name', parseDiffFile('ticket-../etc-proposed-rewrite.md'), null],
  ['parse: path is not a bare name', parseDiffFile('proposed-versions/pr-1-body-proposed.md'), null],
  ['parse: ticket', same(parseDiffFile('ticket-4999-proposed-rewrite.md'), { kind: 'ticket', name: '4999' }), true],
  ['parse: draft', same(parseDiffFile('ticket-draft-be1-x.md'), { kind: 'draft', name: 'be1-x' }), true],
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
  ['main: draft path, no backup', same(diffTarget('ticket-draft-be1-x.md', HOME), {
    kind: 'draft',
    current: null,
    proposed: `${G}/tickets/proposed-versions/ticket-draft-be1-x.md`,
  }), true],
  ['main: rejects ../x.md', diffTarget('../x.md', HOME), null],
  ['main: rejects path-prefixed name', diffTarget('../../ticket-1-proposed-rewrite.md', HOME), null],
  ['main: rejects non-string', diffTarget({ toString: () => 'pr-1-body-proposed.md' }, HOME), null],
  ['cli: PATH first', findCursorCli('/bin:/opt/x', (f) => f === '/opt/x/cursor' || f === CURSOR_FALLBACKS[0]), '/opt/x/cursor'],
  ['cli: app bundle fallback', findCursorCli('/usr/bin:/bin', (f) => CURSOR_FALLBACKS.includes(f)), CURSOR_FALLBACKS[0]],
  ['cli: homebrew fallback', findCursorCli(undefined, (f) => f === '/opt/homebrew/bin/cursor'), '/opt/homebrew/bin/cursor'],
  ['cli: relative PATH entry ignored', findCursorCli('.:bin', () => true), CURSOR_FALLBACKS[0]],
  ['cli: none found', findCursorCli('/bin', () => false), null],
  ['result codes match main, OK is the only 0', same(OPEN_RESULT, MAIN_RESULT) && new Set(Object.values(OPEN_RESULT)).size === 5 && OPEN_RESULT.OK === 0, true],
  ['ref: ticket', diffRef('ticket-4999-proposed-rewrite.md'), 'ROWS-4999'],
  ['ref: PR', diffRef('pr-1467-body-proposed.md'), 'PR-1467'],
  ['ref: draft is the file name', diffRef('ticket-draft-ab1-export-widgets-to-csv.md'), 'ticket-draft-ab1-export-widgets-to-csv.md'],
  ['ref: invalid', diffRef('../x.md'), null],
  ['fallback: OK sends nothing', fallbackMessage('pr-1467-body-proposed.md', { code: OPEN_RESULT.OK }), null],
  ['fallback: INVALID sends nothing', fallbackMessage('pr-1467-body-proposed.md', { code: OPEN_RESULT.INVALID }), null],
  ['fallback: invalid name sends nothing', fallbackMessage('../x.md', { code: OPEN_RESULT.MISSING, missing: 'backup' }), null],
  ['fallback: backup missing', fallbackMessage('ticket-4999-proposed-rewrite.md', { code: OPEN_RESULT.MISSING, missing: 'backup' }), `${CMD} ROWS-4999 (app: backup missing)`],
  ['fallback: proposed missing', fallbackMessage('pr-1467-body-proposed.md', { code: OPEN_RESULT.MISSING, missing: 'proposed' }), `${CMD} PR-1467 (app: proposed file missing)`],
  ['fallback: draft missing', fallbackMessage('ticket-draft-ab1-x.md', { code: OPEN_RESULT.MISSING, missing: 'proposed' }), `${CMD} ticket-draft-ab1-x.md (app: draft file missing)`],
  ['fallback: no CLI', fallbackMessage('pr-1467-body-proposed.md', { code: OPEN_RESULT.NO_CLI }), `${CMD} PR-1467 (app: Cursor CLI not found)`],
  ['fallback: launch failed', fallbackMessage('ticket-draft-ab1-x.md', { code: OPEN_RESULT.LAUNCH_FAILED }), `${CMD} ticket-draft-ab1-x.md (app: Cursor launch failed)`],
  ['debounce: same link at 0, 300, 4999, then 5000 ms', [gateRuns[0], gateRuns[1], gateRuns[2], gateRuns[5]], [true, false, false, true]],
  ['debounce: other link or thread not blocked', [gateRuns[3], gateRuns[4]], [true, true]],
];

const samples = [
  'ticket-4999-proposed-rewrite.md', 'ticket-draft-ab1-export-widgets-to-csv.md', 'pr-1467-body-proposed.md',
  '../x.md', 'ticket-.md', 'ticket-4999-proposed-rewrite.txt', 'pr-a/b-body-proposed.md', 'ticket-a..b-proposed-rewrite.md',
];
for (const s of samples) {
  cases.push([`renderer and main agree: ${s}`, (parseDiffFile(s) === null) === (diffTarget(s, HOME) === null), true]);
}

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = same(actual, expected);
  if (!ok) failures++;
  const shown = JSON.stringify(actual);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(62)} → ${shown}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
