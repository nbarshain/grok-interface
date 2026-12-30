/** Slack user ids the lookup accepts: U or W, then at least 6 letters or digits. */
export const SLACK_USER_ID = /^[UW][A-Z0-9]{6,}$/;

const MENTION = /<@([UW][A-Z0-9]{6,})(?:\|([^<>\n]+))?>/g;

export type SlackMentionPart = string | { id: string; label?: string; raw: string };

/** Split text on `<@U…>` and `<@U…|label>`. Other text stays as-is. */
export function splitSlackMentions(text: string): SlackMentionPart[] {
  const parts: SlackMentionPart[] = [];
  let at = 0;
  for (const m of text.matchAll(MENTION)) {
    if (m.index > at) parts.push(text.slice(at, m.index));
    parts.push({ id: m[1], ...(m[2] ? { label: m[2] } : {}), raw: m[0] });
    at = m.index + m[0].length;
  }
  if (at < text.length) parts.push(text.slice(at));
  return parts.length ? parts : [text];
}

/** Pill text: stored name, else the tag's label, else a short unknown marker. */
export function slackMentionLabel(id: string, label: string | undefined, users: Record<string, string>): { text: string; known: boolean } {
  const name = users[id];
  if (name) return { text: `@${name}`, known: true };
  const fallback = label?.trim();
  if (fallback) return { text: fallback.startsWith('@') ? fallback : `@${fallback}`, known: false };
  return { text: `@unknown user (${id.slice(0, 4)}…)`, known: false };
}
