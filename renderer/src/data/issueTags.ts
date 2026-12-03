/**
 * MDXEditor can't parse Linear's inline `<issue id=".." label=".." href=".." />` tags, so the drawer shows
 * each one as a link whose title carries a token, and turns it back into the exact original tag on save.
 * Links Noah adds have no token and stay links. Links the file wrote as `[x](<url>)` get their angle
 * brackets back, since MDXEditor drops them.
 */
const ISSUE_TAG = /<issue\b[^>]*\/>/g;
const TOKEN = 'grok-issue-';
const TOKEN_LINK = new RegExp(`\\[((?:[^\\]\\\\]|\\\\.)*)\\]\\(<?([^\\s<>]*?)>?\\s+"${TOKEN}(\\d+)"\\)`, 'g');
const ANGLE_LINK = /\]\(<([^<>\n]*)>/g;
const PLAIN_LINK = /\]\(([^\s()<>]+)(?=[\s)])/g;

const attr = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const escapeLabel = (label: string) => label.replace(/[\\[\]]/g, '\\$&');
const unescape = (text: string) => text.replace(/\\(.)/g, '$1');

export interface MarkdownCodec {
  /** What MDXEditor gets. */
  markdown: string;
  /** Turns MDXEditor's output back into the file's own syntax. */
  decode: (markdown: string) => string;
}

export function createCodec(text: string): MarkdownCodec {
  const tags: { tag: string; label: string; href: string }[] = [];
  const markdown = text.replace(ISSUE_TAG, (tag) => {
    const label = attr(tag, 'label');
    const href = attr(tag, 'href');
    if (!label || !href || /[\s<>"()]/.test(href)) return tag;
    tags.push({ tag, label, href });
    return `[${escapeLabel(label)}](${href} "${TOKEN}${tags.length - 1}")`;
  });
  // Encoded tags never use angle brackets, so these are all links the file wrote itself.
  const angled = new Set([...text.matchAll(ANGLE_LINK)].map((m) => m[1]));

  const decode = (output: string) => {
    const restored = output.replace(TOKEN_LINK, (_link, label: string, href: string, index: string) => {
      const original = tags[Number(index)];
      if (original && unescape(label) === original.label && href === original.href) return original.tag;
      return `[${label}](${href})`;
    });
    if (angled.size === 0) return restored;
    return restored.replace(PLAIN_LINK, (match, href: string) => (angled.has(href) ? `](<${href}>` : match));
  };
  return { markdown, decode };
}
