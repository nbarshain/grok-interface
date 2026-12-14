export type DiffFileKind = 'ticket' | 'pr' | 'new' | 'plan';

/**
 * Keep in sync with electron/diffTargets.js, which re-validates every name before opening it. Feature plans are keyed
 * `feature-plans/<name>.md` or `.html` (any name without a folder); the others are bare names.
 */
const PATTERNS: [DiffFileKind, RegExp][] = [
  ['ticket', /^ticket-([A-Za-z0-9-]+)-proposed-rewrite\.md$/],
  ['pr', /^pr-([A-Za-z0-9-]+)-body-proposed\.md$/],
  ['new', /^ticket-([A-Za-z0-9-]+)-new\.md$/],
  ['plan', /^feature-plans\/([A-Za-z0-9][A-Za-z0-9._-]*\.(?:md|html))$/],
];

/** Strict whole-string match of a file key (no other folders); the suffixes are mutually exclusive, so the full suffix decides the kind. */
export function parseDiffFile(fileName: string): { kind: DiffFileKind; name: string } | null {
  for (const [kind, re] of PATTERNS) {
    const m = re.exec(fileName);
    if (m) return { kind, name: m[1] };
  }
  return null;
}

/** Any .md or .html name, not inside a longer name and not running on into a longer one or an extension ("x.md.bak", "x.mdx"). */
const CANDIDATE = /(?<![A-Za-z0-9_.-])[A-Za-z0-9][A-Za-z0-9._-]*\.(?:md|html)(?![A-Za-z0-9_-]|\.[A-Za-z0-9])/g;
export const PLANS_DIR = '~/rows/grok/feature-plans/';

/** openDiff result codes; keep in sync with electron/diffTargets.js. Only OK means Cursor opened. */
export const OPEN_RESULT = { OK: 0, INVALID: 1, MISSING: 2, NO_CLI: 3, LAUNCH_FAILED: 4 } as const;

export interface OpenDiffResult {
  code: number;
  missing?: 'backup' | 'proposed';
}

/** How the bot names the item: ROWS-<name>, PR-<name>, or a new ticket's full file name. */
export function diffRef(fileName: string): string | null {
  const parsed = parseDiffFile(fileName);
  if (!parsed) return null;
  if (parsed.kind === 'ticket') return `ROWS-${parsed.name}`;
  if (parsed.kind === 'pr') return `PR-${parsed.name}`;
  return fileName;
}

/** Message that asks the bot to produce the diff, or null when the local open worked or the name is invalid. */
export function fallbackMessage(fileName: string, result: OpenDiffResult): string | null {
  const ref = diffRef(fileName);
  if (!ref || parseDiffFile(fileName)?.kind === 'plan') return null;
  const isNew = parseDiffFile(fileName)?.kind === 'new';
  let reason: string;
  switch (result.code) {
    case OPEN_RESULT.MISSING:
      reason = result.missing === 'backup' ? 'backup missing' : isNew ? 'new ticket file missing' : 'proposed file missing';
      break;
    case OPEN_RESULT.NO_CLI:
      reason = 'Cursor CLI not found';
      break;
    case OPEN_RESULT.LAUNCH_FAILED:
      reason = 'Cursor launch failed';
      break;
    default:
      return null;
  }
  return `/diff-tickets-and-pr-descriptions ${ref} (app: ${reason})`;
}

/** Where the link's own file lives; keep in sync with diffTarget's proposed path in electron/diffTargets.js. */
export function proposedPath(fileName: string): string | null {
  const parsed = parseDiffFile(fileName);
  if (!parsed) return null;
  if (parsed.kind === 'plan') return `${PLANS_DIR}${parsed.name}`;
  return `~/rows/grok/${parsed.kind === 'pr' ? 'pr-descriptions' : 'tickets'}/proposed-versions/${fileName}`;
}

/**
 * Asks the bot to put a missing link file back where the app reads it. Deliberately not the diff command, which
 * makes the bot open Cursor; the app opens the file in its drawer once it's there.
 */
export function panelFetchMessage(fileName: string): string | null {
  const ref = diffRef(fileName);
  const at = proposedPath(fileName);
  if (!ref || !at) return null;
  const subject = ref === fileName ? fileName : `${ref}: ${fileName}`;
  return `${subject} isn't on disk (app: proposed file missing). Please save it to ${at} and reply here. Don't open Cursor; the app opens it in its panel.`;
}

/** Asks the bot for a ticket rewrite's missing backup, so the drawer can show the diff. */
export function backupFetchMessage(fileName: string, backupPath: string): string | null {
  const ref = parseDiffFile(fileName)?.kind === 'ticket' ? diffRef(fileName) : null;
  if (!ref) return null;
  return `The backup for ${ref} is missing. Please fetch the current ${ref} description from Linear and save it, unchanged, to ${backupPath}, then reply in this thread when it's saved.`;
}

/** Returns a check that lets each key through at most once per window, measured from the first click. */
export function createClickGate(windowMs: number) {
  const last = new Map<string, number>();
  return (key: string, now: number): boolean => {
    const previous = last.get(key);
    if (previous !== undefined && now - previous < windowMs) return false;
    last.set(key, now);
    return true;
  };
}

/** `text` is what the message says; `ifExists`: a bare name that's a link only if the plan is on disk. */
export type TextPart = string | { fileName: string; text: string; ifExists?: true };

/**
 * Splits text into plain strings and file links. Ticket and PR names link anywhere, after a folder too. A feature
 * plan links as `~/rows/grok/feature-plans/<name>.md` (or .html), or as a bare name (no folder before it) only when
 * that file exists; ticket/PR names always mean their own kind.
 */
export function splitDiffFiles(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const m of text.matchAll(CANDIDATE)) {
    const before = text.slice(0, m.index);
    let part: Exclude<TextPart, string>;
    if (parseDiffFile(m[0])) part = { fileName: m[0], text: m[0] };
    else if (before.endsWith(PLANS_DIR) && !/[A-Za-z0-9_.-]$/.test(before.slice(0, -PLANS_DIR.length))) part = { fileName: `feature-plans/${m[0]}`, text: PLANS_DIR + m[0] };
    else if (!before.endsWith('/') && !before.endsWith('\\')) part = { fileName: `feature-plans/${m[0]}`, text: m[0], ifExists: true };
    else continue;
    const start = m.index + m[0].length - part.text.length;
    if (start > last) parts.push(text.slice(last, start));
    parts.push(part);
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}
