const fs = require('fs');
const path = require('path');

/** Keep in sync with renderer/src/data/diffFiles.ts. @type {[string, RegExp][]} */
const PATTERNS = [
  ['ticket', /^ticket-([A-Za-z0-9-]+)-proposed-rewrite\.md$/],
  ['pr', /^pr-([A-Za-z0-9-]+)-body-proposed\.md$/],
  ['new', /^ticket-([A-Za-z0-9-]+)-new\.md$/],
  ['plan', /^feature-plans\/([A-Za-z0-9][A-Za-z0-9._-]*\.(?:md|html))$/],
];

/** openDiff result codes; keep in sync with renderer/src/data/diffFiles.ts. Only OK means Cursor opened. */
const OPEN_RESULT = { OK: 0, INVALID: 1, MISSING: 2, NO_CLI: 3, LAUNCH_FAILED: 4 };

const CURSOR_FALLBACKS = [
  '/Applications/Cursor.app/Contents/Resources/app/bin/cursor',
  '/usr/local/bin/cursor',
  '/opt/homebrew/bin/cursor',
];

/**
 * Paths come only from fixed folders plus a name that passed the strict pattern,
 * so the name can never contain "/" or "..".
 * @param {unknown} fileName
 * @param {string} home
 * @returns {{ kind: string, current: string | null, proposed: string } | null}
 */
function diffTarget(fileName, home) {
  if (typeof fileName !== 'string') return null;
  const root = path.join(home, 'rows', 'grok');
  for (const [kind, re] of PATTERNS) {
    const m = re.exec(fileName);
    if (!m) continue;
    const name = m[1];
    if (kind === 'ticket') {
      return {
        kind,
        current: path.join(root, 'tickets', 'backups', `ticket-${name}-current.md`),
        proposed: path.join(root, 'tickets', 'proposed-versions', `ticket-${name}-proposed-rewrite.md`),
      };
    }
    if (kind === 'pr') {
      return {
        kind,
        current: path.join(root, 'pr-descriptions', 'backups', `pr-${name}-body-current.md`),
        proposed: path.join(root, 'pr-descriptions', 'proposed-versions', `pr-${name}-body-proposed.md`),
      };
    }
    if (kind === 'plan') {
      const dir = path.join(root, 'feature-plans');
      const proposed = path.resolve(dir, name);
      return path.dirname(proposed) === dir ? { kind, current: null, proposed } : null;
    }
    return { kind, current: null, proposed: path.join(root, 'tickets', 'proposed-versions', `ticket-${name}-new.md`) };
  }
  return null;
}

const FILES_EXIST_MAX = 500;

const exists = (/** @type {string} */ file) => fs.promises.access(file).then(() => true, () => false);

/**
 * Where the drawer offers "See the diff": every ticket rewrite (a missing backup is fetched first) and a PR body
 * whose backup is on disk. New tickets have no backup.
 * @param {{ kind: string, current: string | null }} target
 */
async function hasDiff(target) {
  return target.current !== null && (target.kind === 'ticket' || (await exists(target.current)));
}

/**
 * For each link's file (the proposed one, which the link opens): 'missing' when it isn't on disk, else 'diff' when
 * it has a diff (hasDiff) or 'file'. Names are resolved exactly like openDiff, so the renderer can't probe other
 * paths; names that aren't ticket/PR files are left out.
 * @param {unknown} fileNames
 * @param {string} home
 * @returns {Promise<Record<string, 'missing' | 'file' | 'diff'>>}
 */
async function filesExist(fileNames, home) {
  if (!Array.isArray(fileNames)) return {};
  const checked = await Promise.all(
    fileNames.slice(0, FILES_EXIST_MAX).map(async (fileName) => {
      const target = diffTarget(fileName, home);
      if (!target) return null;
      const state = !(await exists(target.proposed)) ? 'missing' : (await hasDiff(target)) ? 'diff' : 'file';
      return /** @type {[string, 'missing' | 'file' | 'diff']} */ ([fileName, state]);
    }),
  );
  return Object.fromEntries(checked.filter((entry) => entry !== null));
}

/**
 * Apps opened from Finder usually get a minimal PATH, hence the fixed fallbacks.
 * @param {string | undefined} pathEnv
 * @param {(file: string) => boolean} isExecutable
 * @returns {string | null}
 */
function findCursorCli(pathEnv, isExecutable) {
  const fromPath = (pathEnv || '')
    .split(path.delimiter)
    .filter((dir) => path.isAbsolute(dir))
    .map((dir) => path.join(dir, 'cursor'));
  return [...fromPath, ...CURSOR_FALLBACKS].find(isExecutable) ?? null;
}

module.exports = { diffTarget, filesExist, findCursorCli, CURSOR_FALLBACKS, OPEN_RESULT, PATTERNS };
