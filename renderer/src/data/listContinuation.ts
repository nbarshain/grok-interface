export interface ListEdit {
  /** "continue" adds the next numbered item, "end" clears an empty item, "plain" is an ordinary newline. */
  kind: 'continue' | 'end' | 'plain';
  /** Replace text[start, end) with insert. */
  start: number;
  end: number;
  insert: string;
  text: string;
  cursor: number;
}

const ITEM = /^(\s*)(\d+)\. /;

/** What Shift+Enter does at `cursor` in `text`, with numbered-list continuation. */
export function listContinuation(text: string, cursor: number): ListEdit {
  const lineStart = text.lastIndexOf('\n', cursor - 1) + 1;
  const nextBreak = text.indexOf('\n', cursor);
  const lineEnd = nextBreak === -1 ? text.length : nextBreak;
  const line = text.slice(lineStart, lineEnd);
  const match = ITEM.exec(line);
  const markerEnd = match ? lineStart + match[0].length : -1;

  const edit = (kind: ListEdit['kind'], start: number, end: number, insert: string): ListEdit => ({
    kind,
    start,
    end,
    insert,
    text: text.slice(0, start) + insert + text.slice(end),
    cursor: start + insert.length,
  });

  if (!match || cursor < markerEnd) return edit('plain', cursor, cursor, '\n');
  if (line.slice(match[0].length).trim() === '') return edit('end', lineStart, lineEnd, '');
  const [, indent, number] = match;
  return edit('continue', cursor, cursor, `\n${indent}${Number(number) + 1}. `);
}
