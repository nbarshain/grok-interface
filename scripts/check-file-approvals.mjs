// Run: node scripts/check-file-approvals.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApprovalStore, statusAfterApprove } from '../renderer/src/data/fileApprovals.ts';

const { createApprovals, snapshotName } = createRequire(import.meta.url)('../electron/approvals.js');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'approvals-check-'));
const userData = path.join(dir, 'userData');
const tickets = path.join(dir, 'proposed-versions');
fs.mkdirSync(tickets, { recursive: true });

const KEY = 'ticket-fe-sample-new.md';
const FILE = path.join(tickets, KEY);
const OTHER = 'ticket-fake-other-new.md';
const OTHER_FILE = path.join(tickets, OTHER);
const PLAN = 'feature-plans/fake-plan.md';
const PLAN_FILE = path.join(dir, 'fake-plan.md');
const ORIGINAL = '# Fake sample ticket\n\n- Step one\n- Step two\n';
const EDITED = '# Fake sample ticket\n\n- Step one\n- Step two, reworded\n- Step three\n';
const T1 = 1797000000000;
const T2 = 1797000600000;

const records = () => JSON.parse(fs.readFileSync(path.join(userData, 'approvals.json'), 'utf8'));
const snapshot = (key) => path.join(userData, 'approved-snapshots', snapshotName(key));
const readSnapshot = (key) => fs.readFileSync(snapshot(key), 'utf8');

const approvals = createApprovals(userData);
fs.writeFileSync(FILE, ORIGINAL);
fs.writeFileSync(OTHER_FILE, 'Fake other ticket\n');
fs.writeFileSync(PLAN_FILE, '# Fake plan\n');

const before = approvals.check([[KEY, FILE]]);
const approved = approvals.approve(KEY, FILE, T1);
const record = records()[KEY];
const firstSnapshot = readSnapshot(KEY);
const afterApprove = approvals.check([[KEY, FILE], [OTHER, OTHER_FILE]]);

fs.writeFileSync(FILE, EDITED);
const afterEdit = approvals.check([[KEY, FILE]]);
const diffAfterEdit = approvals.diffSince(KEY, FILE);
const snapshotAfterEdit = readSnapshot(KEY);

fs.writeFileSync(FILE, ORIGINAL);
const afterRevert = approvals.check([[KEY, FILE]]);

fs.writeFileSync(FILE, EDITED);
const reapproved = approvals.approve(KEY, FILE, T2);
const reRecord = records()[KEY];
const reSnapshot = readSnapshot(KEY);
const afterReapprove = approvals.check([[KEY, FILE]]);

const planApproved = approvals.approve(PLAN, PLAN_FILE, T1);
const planSnapshot = readSnapshot(PLAN);

const unapproved = approvals.unapprove(KEY);
const afterUnapprove = approvals.check([[KEY, FILE]]);
const cleanup = [KEY in records(), fs.existsSync(snapshot(KEY)), PLAN in records()];
const unapproveTwice = approvals.unapprove(KEY);

fs.rmSync(PLAN_FILE);
const planMissing = approvals.check([[PLAN, PLAN_FILE]]);
const planMissingDiff = approvals.diffSince(PLAN, PLAN_FILE);
const approveMissing = approvals.approve(OTHER, path.join(tickets, 'ticket-fake-gone-new.md'), T1);
const missingStored = OTHER in records();
const noApprovalDiff = approvals.diffSince(OTHER, OTHER_FILE);

fs.writeFileSync(path.join(userData, 'approvals.json'), 'not json');
const corrupt = approvals.check([[KEY, FILE]]);
const fresh = createApprovals(path.join(dir, 'empty'));
const freshCheck = fresh.check([[KEY, FILE]]);

// Renderer store: keeps main's answers and notifies on change only.
let notified = 0;
const lookups = [];
let answer = { [KEY]: { state: 'approved', approvedAt: T1 } };
const store = createApprovalStore(async (names) => {
  lookups.push(names);
  return answer;
});
store.subscribe(() => notified++);
const unmount = store.mount([KEY]);
await store.refresh();
const storeApproved = [store.get(KEY), notified];
await store.refresh();
const storeSame = notified;
answer = { [KEY]: { state: 'changed', approvedAt: T1 } };
await store.refresh([KEY]);
const storeChanged = [store.get(KEY), notified];
store.set(KEY, { state: 'none' });
const storeSet = store.get(KEY);
unmount();
await store.refresh();
const lookupsAfterUnmount = lookups.length;
answer = { error: 'failed' };
await store.refresh([KEY]);
const storeAfterError = store.get(KEY);

fs.rmSync(dir, { recursive: true, force: true });

const cases = [
  ['no record -> none', before, { [KEY]: { state: 'none' } }],
  ['approve -> approved, with approvedAt', approved, { state: 'approved', approvedAt: T1 }],
  ['approve stores hash, approvedAt and snapshotFile keyed by file name', [record.hash.length, record.approvedAt, record.snapshotFile], [64, T1, KEY]],
  ['approve saves the exact bytes as the snapshot', firstSnapshot, ORIGINAL],
  ['check after approve: approved; another file stays none', afterApprove, { [KEY]: { state: 'approved', approvedAt: T1 }, [OTHER]: { state: 'none' } }],
  ['edit on disk -> changed', afterEdit, { [KEY]: { state: 'changed', approvedAt: T1 } }],
  ['edit on disk keeps the approved snapshot', snapshotAfterEdit, ORIGINAL],
  ['diff since approved: approved snapshot vs current file', diffAfterEdit, { before: ORIGINAL, after: EDITED, approvedAt: T1 }],
  ['edit back to the original bytes -> approved again', afterRevert, { [KEY]: { state: 'approved', approvedAt: T1 } }],
  ['re-approve -> approved with the new time', [reapproved, afterReapprove], [{ state: 'approved', approvedAt: T2 }, { [KEY]: { state: 'approved', approvedAt: T2 } }]],
  ['re-approve updates the hash and snapshot', [reRecord.hash !== record.hash, reSnapshot], [true, EDITED]],
  ['plans are keyed feature-plans/<name> with a flat snapshot name', [planApproved.state, planSnapshot, snapshotName(PLAN)], ['approved', '# Fake plan\n', 'feature-plans__fake-plan.md']],
  ['unapprove -> none', [unapproved, afterUnapprove], [{ state: 'none' }, { [KEY]: { state: 'none' } }]],
  ['unapprove removes the record and deletes the snapshot', cleanup, [false, false, true]],
  ['unapprove twice is harmless', unapproveTwice, { state: 'none' }],
  ['approved file removed from disk -> changed, no crash', planMissing, { [PLAN]: { state: 'changed', approvedAt: T1 } }],
  ['diff of a removed file: snapshot vs empty', planMissingDiff, { before: '# Fake plan\n', after: '', approvedAt: T1 }],
  ['approving a missing file -> null, nothing stored', [approveMissing, missingStored], [null, false]],
  ['diff without an approval -> null', noApprovalDiff, null],
  ['unreadable approvals.json -> none', corrupt, { [KEY]: { state: 'none' } }],
  ['no approvals.json yet -> none', freshCheck, { [KEY]: { state: 'none' } }],

  ['store: refresh keeps main\'s answer and notifies', storeApproved, [{ state: 'approved', approvedAt: T1 }, 1]],
  ['store: same answer again does not notify', storeSame, 1],
  ['store: changed answer notifies', storeChanged, [{ state: 'changed', approvedAt: T1 }, 2]],
  ['store: set takes an approve/unapprove answer', storeSet, { state: 'none' }],
  ['store: refresh() with nothing on screen asks nothing', lookupsAfterUnmount, 3],
  ['store: a failed lookup keeps the last state', storeAfterError, { state: 'none' }],

  ['approve moves Draft and Waiting to Ready', [statusAfterApprove('draft'), statusAfterApprove('waiting')], ['ready', 'ready']],
  ['approve keeps Ready, Filed and Dropped', [statusAfterApprove('ready'), statusAfterApprove('filed'), statusAfterApprove('dropped')], ['ready', 'filed', 'dropped']],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(80)} → ${JSON.stringify(actual).slice(0, 100)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
