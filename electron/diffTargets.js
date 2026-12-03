const path = require('path');

/** Keep in sync with renderer/src/data/diffFiles.ts. @type {[string, RegExp][]} */
const PATTERNS = [
  ['ticket', /^ticket-([A-Za-z0-9-]+)-proposed-rewrite\.md$/],
  ['pr', /^pr-([A-Za-z0-9-]+)-body-proposed\.md$/],
  ['draft', /^ticket-draft-([A-Za-z0-9-]+)\.md$/],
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
    return { kind, current: null, proposed: path.join(root, 'tickets', 'proposed-versions', `ticket-draft-${name}.md`) };
  }
  return null;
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

module.exports = { diffTarget, findCursorCli, CURSOR_FALLBACKS, OPEN_RESULT };
