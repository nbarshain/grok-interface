export type DiffFileKind = 'ticket' | 'pr' | 'new';

/** Keep in sync with electron/diffTargets.js, which re-validates every name before opening it. */
const PATTERNS: [DiffFileKind, RegExp][] = [
  ['ticket', /^ticket-([A-Za-z0-9-]+)-proposed-rewrite\.md$/],
  ['pr', /^pr-([A-Za-z0-9-]+)-body-proposed\.md$/],
  ['new', /^ticket-([A-Za-z0-9-]+)-new\.md$/],
];

/** Strict whole-string match of a bare file name (no folders); the suffixes are mutually exclusive, so the full suffix decides the kind. */
export function parseDiffFile(fileName: string): { kind: DiffFileKind; name: string } | null {
  for (const [kind, re] of PATTERNS) {
    const m = re.exec(fileName);
    if (m) return { kind, name: m[1] };
  }
  return null;
}

/**
 * Candidates may follow a folder ("proposed-versions/"), but not another name character,
 * and must not run on into a longer name or extension ("x.md.bak", "x.mdx").
 */
const CANDIDATE = /(?<![A-Za-z0-9_.-])(?:ticket|pr)-[A-Za-z0-9-]*\.md(?![A-Za-z0-9_-]|\.[A-Za-z0-9])/g;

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
  if (!ref) return null;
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

export type TextPart = string | { fileName: string };

/** Splits text into plain strings and recognized ticket/PR file names. */
export function splitDiffFiles(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const m of text.matchAll(CANDIDATE)) {
    if (!parseDiffFile(m[0])) continue;
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push({ fileName: m[0] });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}
