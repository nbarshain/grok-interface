export type DiffFileKind = 'ticket' | 'pr' | 'draft';

/** Keep in sync with electron/diffTargets.js, which re-validates every name before opening it. */
const PATTERNS: [DiffFileKind, RegExp][] = [
  ['ticket', /^ticket-([A-Za-z0-9-]+)-proposed-rewrite\.md$/],
  ['pr', /^pr-([A-Za-z0-9-]+)-body-proposed\.md$/],
  ['draft', /^ticket-draft-([A-Za-z0-9-]+)\.md$/],
];

/** Strict whole-string match of a bare file name (no folders). */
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
