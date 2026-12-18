const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

/** @typedef {{ hash: string, approvedAt: number, snapshotFile: string }} ApprovalRecord */
/** @typedef {{ state: 'none' } | { state: 'approved' | 'changed', approvedAt: number }} ApprovalState */

const NONE = /** @type {const} */ ({ state: 'none' });

/** @param {Buffer} bytes */
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

/** Plans are keyed `feature-plans/<name>`; the snapshot folder is flat. @param {string} key */
const snapshotName = (key) => key.replace(/\//g, '__');

/** @param {string} file @returns {Buffer | null} */
function readBytes(file) {
  try {
    return fs.readFileSync(file);
  } catch {
    return null;
  }
}

/** @param {string} file @param {string | Buffer} data */
function writeAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, data);
  fs.renameSync(`${file}.tmp`, file);
}

/** @param {unknown} r @returns {r is ApprovalRecord} */
const isRecord = (r) =>
  !!r && typeof r === 'object' && typeof (/** @type {any} */ (r).hash) === 'string' && typeof (/** @type {any} */ (r).approvedAt) === 'number';

/**
 * Noah's approvals of drawer files: `<dir>/approvals.json` maps the file name (as fileStatuses keys it) to the SHA-256
 * of the bytes he approved, and `<dir>/approved-snapshots/` keeps those bytes for "Diff since approved". Callers pass
 * a name that already resolved to `file`; the snapshot's path comes from the name, never from the JSON.
 * @param {string} dir
 */
function createApprovals(dir) {
  const recordsFile = path.join(dir, 'approvals.json');
  const snapshotPath = (/** @type {string} */ key) => path.join(dir, 'approved-snapshots', snapshotName(key));

  /** @returns {Record<string, ApprovalRecord>} */
  const load = () => {
    try {
      const data = JSON.parse(fs.readFileSync(recordsFile, 'utf8'));
      if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
      return Object.fromEntries(Object.entries(data).filter(([, r]) => isRecord(r)));
    } catch {
      return {};
    }
  };
  const save = (/** @type {Record<string, ApprovalRecord>} */ records) => writeAtomic(recordsFile, JSON.stringify(records, null, 2));

  /** A file removed since approval counts as changed. @returns {ApprovalState} */
  const stateOf = (/** @type {ApprovalRecord | undefined} */ record, /** @type {string} */ file) => {
    if (!record) return NONE;
    const bytes = readBytes(file);
    return { state: bytes && sha256(bytes) === record.hash ? 'approved' : 'changed', approvedAt: record.approvedAt };
  };

  return {
    /** Snapshots the file's bytes on disk; null when it isn't there. @param {string} key @param {string} file */
    approve(key, file, now = Date.now()) {
      const bytes = readBytes(file);
      if (!bytes) return null;
      writeAtomic(snapshotPath(key), bytes);
      const records = load();
      records[key] = { hash: sha256(bytes), approvedAt: now, snapshotFile: snapshotName(key) };
      save(records);
      return /** @type {const} */ ({ state: 'approved', approvedAt: now });
    },
    /** @param {string} key @returns {ApprovalState} */
    unapprove(key) {
      fs.rmSync(snapshotPath(key), { force: true });
      const records = load();
      if (key in records) {
        delete records[key];
        save(records);
      }
      return NONE;
    },
    /** @param {[key: string, file: string][]} entries @returns {Record<string, ApprovalState>} */
    check(entries) {
      const records = load();
      return Object.fromEntries(entries.map(([key, file]) => [key, stateOf(records[key], file)]));
    },
    /**
     * The approved snapshot and the file as on disk now ('' once removed); null without an approval or snapshot.
     * @param {string} key @param {string} file
     */
    diffSince(key, file) {
      const record = load()[key];
      const before = record && readBytes(snapshotPath(key));
      if (!record || !before) return null;
      return { before: before.toString('utf8'), after: readBytes(file)?.toString('utf8') ?? '', approvedAt: record.approvedAt };
    },
  };
}

module.exports = { createApprovals, snapshotName };
