export type SlackInline =
  | { type: 'text'; text: string }
  | { type: 'link'; url: string; label: string }
  | { type: 'mention'; id: string; label?: string }
  | { type: 'code'; text: string }
  | { type: 'bold' | 'italic' | 'strike'; children: SlackInline[] };

export type SlackBlock = { type: 'code'; text: string } | { type: 'line'; quote: boolean; bullet: boolean; children: SlackInline[] };

const SAFE = /^(https?:\/\/|mailto:)\S+$/i;
// No word character (or the same marker) right outside, and no space just inside, so foo_bar_baz and 2*3*4 stay plain.
const marked = (m: string) => `(?<![\\p{L}\\p{N}_${m}])${m}(?=\\S)([^${m}\\n]*?\\S)${m}(?![\\p{L}\\p{N}_${m}])`;
const INLINE = new RegExp(
  [
    '`([^`\\n]+)`',
    '<([^<>|\\s]+)(?:\\|([^<>\\n]+))?>',
    '\\[([^\\]\\n]+)\\]\\(([^()\\s]+)\\)',
    '(https?:\\/\\/[^\\s<>]*[^\\s<>.,;:!?)\'"])',
    marked('\\*'),
    marked('_'),
    marked('~'),
  ].join('|'),
  'gu',
);
const STYLE = ['bold', 'italic', 'strike'] as const;

/** Slack mrkdwn spans as nodes: links only for http(s) and mailto URLs; anything else stays as its raw text. */
export function parseInline(text: string): SlackInline[] {
  const out: SlackInline[] = [];
  const push = (t: string) => {
    if (!t) return;
    const last = out[out.length - 1];
    if (last?.type === 'text') last.text += t;
    else out.push({ type: 'text', text: t });
  };
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    push(text.slice(at, m.index));
    at = m.index + m[0].length;
    const [all, code, slackUrl, slackLabel, mdLabel, mdUrl, bare, ...styled] = m;
    const url = slackUrl ?? mdUrl ?? bare;
    const mention = slackUrl !== undefined ? /^@([UW][A-Z0-9]{6,})$/.exec(slackUrl) : null;
    if (code !== undefined) out.push({ type: 'code', text: code });
    else if (mention) out.push({ type: 'mention', id: mention[1], ...(slackLabel ? { label: slackLabel } : {}) });
    else if (url !== undefined) {
      if (SAFE.test(url)) out.push({ type: 'link', url, label: slackLabel ?? mdLabel ?? url.replace(/^mailto:/i, '') });
      else push(all);
    } else {
      const i = styled.findIndex((s) => s !== undefined);
      out.push({ type: STYLE[i], children: parseInline(styled[i]) });
    }
  }
  push(text.slice(at));
  return out;
}

/** Lines (blank ones kept), with "• " / "- " / "* " bullets and "> " quotes marked, and ``` fenced code blocks. */
export function parseSlack(text: string): SlackBlock[] {
  const blocks: SlackBlock[] = [];
  const parts = text.split('```');
  parts.forEach((part, i) => {
    if (i % 2) return blocks.push({ type: 'code', text: part.replace(/^\n/, '').replace(/\n$/, '') });
    const lines = part.split('\n');
    // A fence's own line break isn't a blank line.
    if (i > 0 && lines[0] === '') lines.shift();
    if (i < parts.length - 1 && lines[lines.length - 1] === '') lines.pop();
    for (const raw of lines) {
      const quote = /^(>|&gt;) ?/.exec(raw);
      const line = quote ? raw.slice(quote[0].length) : raw;
      const bullet = /^\s*[•\-*] (?=\S)/.exec(line);
      blocks.push({ type: 'line', quote: !!quote, bullet: !!bullet, children: parseInline(bullet ? line.slice(bullet[0].length) : line) });
    }
  });
  return blocks;
}
