/**
 * MDXEditor reads every `<` as the start of a JSX tag, so Linear's own tags (`<linear-comment>`, `<linear-embed>`, any
 * other unknown tag) and stray `<` in text ("a < b", "<5 days") stop it from parsing a file. The drawer gives it a
 * simplified copy instead: each unknown tag carries a `grok-tag` token and only the attributes its editor needs, a
 * `linear-embed` becomes one self-closing tag holding its body, and stray `<` are escaped. On save every token turns
 * back into the exact original text and the escapes come off again, as do the `\=` escapes MDXEditor adds. Code
 * spans and fenced code are left alone.
 */
const TAG = /<(\/?)([A-Za-z][\w.:-]*)((?:\s+[A-Za-z_:][\w.:-]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/y;
const COMMENT = /<!--[\s\S]*?-->/y;
const TOKEN_TAG = /<([A-Za-z][\w.:-]*)\s+grok-tag="(\d+)"[^>]*?(\/?)>/g;
const EMBED = 'linear-embed';

interface Token {
  name: string;
  /** The file's own text for this tag: the opening tag of a pair, or the whole tag or embed. */
  original: string;
  /** The file's closing tag, for a pair; an emptied pair comes back self-closing and needs it. */
  close?: string;
}

export interface RawTagCodec {
  markdown: string;
  decode: (markdown: string) => string;
}

/** [start, end) ranges of fenced code blocks and inline code spans. */
function codeRanges(text: string): [number, number][] {
  const ranges: [number, number][] = [];
  const fence = /^[ \t>]*(`{3,}|~{3,})[^\n]*$/gm;
  let m: RegExpExecArray | null;
  while ((m = fence.exec(text))) {
    const start = m.index;
    const marker = m[1];
    const close = new RegExp(`^[ \\t>]*${marker[0] === '`' ? '`' : '~'}{${marker.length},}[ \\t]*$`, 'gm');
    close.lastIndex = fence.lastIndex + 1;
    const end = close.exec(text);
    const stop = end ? end.index + end[0].length : text.length;
    ranges.push([start, stop]);
    fence.lastIndex = stop;
  }
  const span = /(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/g;
  const inside = (i: number) => ranges.some(([s, e]) => i >= s && i < e);
  const spans: [number, number][] = [];
  while ((m = span.exec(text))) if (!inside(m.index)) spans.push([m.index, m.index + m[0].length]);
  return [...ranges, ...spans].sort((a, b) => a[0] - b[0]);
}

function inCode(ranges: [number, number][], i: number): boolean {
  return ranges.some(([s, e]) => i >= s && i < e);
}

const matchAt = (re: RegExp, text: string, i: number) => {
  re.lastIndex = i;
  return re.exec(text);
};

/** Whether a `<` here is markup the parser reads as such; anything else is a literal `<`. */
function isMarkup(text: string, i: number): boolean {
  return matchAt(COMMENT, text, i) !== null || matchAt(TAG, text, i) !== null || text.startsWith('](', i - 2);
}

const attr = (tag: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>\`]+))`).exec(tag)?.slice(1).find((v) => v !== undefined);

/** `nativeTags` are HTML names the editor handles itself; those stay as they are. */
export function createRawTagCodec(text: string, nativeTags: readonly string[]): RawTagCodec {
  if (!text.includes('<')) return { markdown: text, decode: unescapeEquals };
  const native = new Set(nativeTags);
  const code = codeRanges(text);
  type Found = { start: number; end: number; close: boolean; self: boolean; name: string; raw: string };
  const found: Found[] = [];
  for (let i = text.indexOf('<'); i !== -1; i = text.indexOf('<', i + 1)) {
    if (inCode(code, i)) continue;
    const comment = matchAt(COMMENT, text, i);
    if (comment) {
      i += comment[0].length - 1;
      continue;
    }
    const tag = matchAt(TAG, text, i);
    if (tag && !native.has(tag[2])) {
      found.push({ start: i, end: i + tag[0].length, close: tag[1] === '/', self: tag[4] === '/', name: tag[2], raw: tag[0] });
      i += tag[0].length - 1;
    }
  }
  const partner = new Map<number, number>();
  const open = new Map<string, number[]>();
  found.forEach((f, k) => {
    if (f.self) return;
    const stack = open.get(f.name) ?? [];
    if (!f.close) {
      stack.push(k);
      open.set(f.name, stack);
    } else if (stack.length) {
      const o = stack.pop()!;
      partner.set(o, k);
      partner.set(k, o);
    }
  });

  const tokens: Token[] = [];
  const replaced = new Map<number, { end: number; text: string }>();
  for (let k = 0; k < found.length; k++) {
    const f = found[k];
    if (replaced.has(f.start) || [...replaced].some(([s, r]) => f.start > s && f.start < r.end)) continue;
    const pair = partner.get(k);
    const id = tokens.length;
    if (f.name === EMBED && !f.close && pair !== undefined) {
      const close = found[pair];
      const body = text.slice(f.end, close.start);
      tokens.push({ name: f.name, original: text.slice(f.start, close.end) });
      replaced.set(f.start, { end: close.end, text: `<${EMBED} grok-tag="${id}" data="${encodeURIComponent(body.trim())}" />` });
    } else if (!f.close && pair !== undefined) {
      const resolved = f.name === 'linear-comment' ? attr(f.raw, 'resolved') : undefined;
      tokens.push({ name: f.name, original: f.raw, close: found[pair].raw });
      const extra = resolved === 'true' || resolved === 'false' ? ` resolved="${resolved}"` : '';
      replaced.set(f.start, { end: f.end, text: `<${f.name} grok-tag="${id}"${extra}>` });
      replaced.set(found[pair].start, { end: found[pair].end, text: `</${f.name}>` });
    } else if (f.close && pair !== undefined) {
      continue;
    } else {
      tokens.push({ name: f.name, original: f.raw });
      replaced.set(f.start, { end: f.end, text: `<${f.name} grok-tag="${id}" />` });
    }
  }

  let markdown = '';
  let last = 0;
  for (let i = text.indexOf('<'); i !== -1; i = text.indexOf('<', i + 1)) {
    if (i < last) continue;
    const swap = replaced.get(i);
    if (swap) {
      markdown += text.slice(last, i) + swap.text;
      last = swap.end;
      continue;
    }
    if (inCode(code, i) || isMarkup(text, i)) {
      const comment = matchAt(COMMENT, text, i);
      if (comment && !inCode(code, i)) {
        markdown += text.slice(last, i + comment[0].length);
        last = i + comment[0].length;
      }
      continue;
    }
    if (text[i - 1] === '\\' && text[i - 2] !== '\\') continue;
    markdown += `${text.slice(last, i)}\\<`;
    last = i + 1;
  }
  markdown += text.slice(last);

  const decode = (output: string) => {
    const outCode = codeRanges(output);
    let unescaped = '';
    let from = 0;
    for (let i = output.indexOf('\\<'); i !== -1; i = output.indexOf('\\<', i + 2)) {
      if (inCode(outCode, i) || (output[i - 1] === '\\' && output[i - 2] !== '\\') || isMarkup(output, i + 1)) continue;
      unescaped += output.slice(from, i);
      from = i + 1;
    }
    unescaped += output.slice(from);
    return unescapeEquals(unescaped).replace(TOKEN_TAG, (tag, name: string, index: string, self: string) => {
      const token = tokens[Number(index)];
      if (!token || token.name !== name) return tag;
      return self && token.close ? token.original + token.close : token.original;
    });
  };
  return { markdown, decode };
}

/**
 * MDXEditor's highlight syntax (`==text==`) makes it escape every `=` it saves as `\=`. A single `=` can't start a
 * highlight, so only a lone `=` on its own line (a heading underline) keeps the escape.
 */
function unescapeEquals(output: string): string {
  if (!output.includes('\\=')) return output;
  const code = codeRanges(output);
  let result = '';
  let from = 0;
  for (let i = output.indexOf('\\='); i !== -1; i = output.indexOf('\\=', i + 2)) {
    const lineStart = output.lastIndexOf('\n', i) + 1;
    const lineEnd = output.indexOf('\n', i) === -1 ? output.length : output.indexOf('\n', i);
    const escaped = output[i - 1] === '\\' && output[i - 2] !== '\\';
    const doubled = output[i - 1] === '=' || output[i + 2] === '=' || output.startsWith('\\=', i + 2);
    if (inCode(code, i) || escaped || doubled || output.slice(lineStart, lineEnd).trim() === '\\=') continue;
    result += output.slice(from, i);
    from = i + 1;
  }
  return result + output.slice(from);
}

/** A `linear-embed`'s card: its title and link when the body is Linear's JSON, else the raw body. */
export function embedCard(data: string | undefined): { title: string; href?: string; raw?: string } {
  let body = '';
  try {
    body = decodeURIComponent(data ?? '');
    const parsed: unknown = JSON.parse(body);
    if (parsed && typeof parsed === 'object') {
      const { href, title } = parsed as { href?: unknown; title?: unknown };
      const link = typeof href === 'string' ? href : undefined;
      const name = typeof title === 'string' && title ? title : link;
      if (name) return { title: name, href: link };
    }
  } catch {}
  return { title: 'Embed', raw: body };
}
