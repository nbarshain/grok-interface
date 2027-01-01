import type { Message } from './types';

/** An outgoing message the bot drafted for Noah to approve, from a `slack-draft` or `message-draft` fenced block. */
export interface MessageDraft {
  /** By position in the message: `d1` is the first draft. */
  key: string;
  /** "Slack" for slack-draft blocks, else the block's `via:` (default "outgoing"). */
  via: string;
  to?: string;
  channel?: string;
  thread?: string;
  /** Slack thread permalink from `url:`, `link:`, or `thread_url:`. */
  url?: string;
  body: string;
}

export type DraftAction = { action: 'send'; text: string } | { action: 'discard' };

/** shared: Chief of Staff has seen this exact text (attached to a message, or via Share edit). */
export interface DraftEdit {
  text: string;
  shared?: boolean;
}

type DraftMessage = Pick<Message, 'text' | 'draftActions' | 'draftEdits' | 'notAddressed'>;

// The closing fence must match the opening one exactly, so a body with ``` lines can use a ```` fence.
const BLOCK = /^(`{3,}|~{3,})[ \t]*(slack|message)-draft[ \t]*\r?\n([\s\S]*?)^\1[ \t]*$\n?/gm;
const FIELD = /^(to|channel|thread_url|thread|via|url|link):[ \t]*(.*?)[ \t]*$/i;
const SLACK_TS = /^\d+\.\d+$/;
const SLACK_ARCHIVE = /^\/archives\/([^/]+)\/p(\d+)\/?$/i;

/** http(s) only; anything else (javascript:, relative, empty) is ignored. */
export function httpUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? value : null;
  } catch {
    return null;
  }
}

function parseBlock(kind: string, content: string, key: string): MessageDraft {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const fields: Record<string, string> = {};
  let i = 0;
  for (; i < lines.length; i++) {
    const m = lines[i].match(FIELD);
    if (!m) break;
    if (m[2]) fields[m[1].toLowerCase()] = m[2];
  }
  const body = lines.slice(i).join('\n').replace(/^\n+/, '').replace(/\s+$/, '');
  const via = kind === 'slack' ? 'Slack' : fields.via || 'outgoing';
  const url = httpUrl(fields.url || fields.link || fields.thread_url);
  return {
    key,
    via,
    body,
    ...(fields.to && { to: fields.to }),
    ...(fields.channel && { channel: fields.channel }),
    ...(fields.thread && { thread: fields.thread }),
    ...(url && { url }),
  };
}

/** The message's drafts, and its text without the draft blocks (rendered as usual above the cards). */
export function parseDrafts(text: string): { drafts: MessageDraft[]; rest: string } {
  const drafts: MessageDraft[] = [];
  const rest = text.replace(BLOCK, (_all, _fence, kind: string, content: string) => {
    drafts.push(parseBlock(kind, content, `d${drafts.length + 1}`));
    return '';
  });
  return { drafts, rest: drafts.length ? rest.replace(/\n{3,}/g, '\n\n').trim() : text };
}

/** Text for previews and quotes: the prose around the drafts, or "Slack draft to …" lines when there is none. */
export function draftPreviewText(text: string): string {
  const { drafts, rest } = parseDrafts(text);
  return rest || drafts.map((d) => `${d.via} draft to ${draftDestination(d)}`).join('\n');
}

/** "@maria in #eng" or whatever of to/channel the block gave. */
export function draftWhere(draft: Pick<MessageDraft, 'to' | 'channel'>): string {
  return draft.to && draft.channel ? `${draft.to} in ${draft.channel}` : draft.to || draft.channel || 'an unspecified recipient';
}

/** "@maria in #eng, in thread 1712.33"; whatever of to/channel/thread the block gave. */
export function draftDestination(draft: Pick<MessageDraft, 'to' | 'channel' | 'thread'>): string {
  const where = draftWhere(draft);
  return draft.thread ? `${where}, in thread ${draft.thread}` : where;
}

type LinkSource = { text?: string; links?: unknown };

function sourceTexts(source: LinkSource): string[] {
  const texts = source.text ? [source.text] : [];
  if (!Array.isArray(source.links)) return texts;
  for (const link of source.links) {
    if (typeof link === 'string') texts.push(link);
    else if (link && typeof link === 'object' && 'url' in link && typeof link.url === 'string') texts.push(link.url);
  }
  return texts;
}

type SlackArchive = { host: string; channel: string; p: string; threadTs: string | null };

// Every draft card scans its whole conversation, so a thread with many cards would re-parse the same URLs per card.
const ARCHIVE_CACHE_LIMIT = 50_000;
const archivesByText = new Map<string, SlackArchive[]>();

function slackArchives(text: string): SlackArchive[] {
  let cached = archivesByText.get(text);
  if (!cached) {
    if (archivesByText.size >= ARCHIVE_CACHE_LIMIT) archivesByText.clear();
    cached = findSlackArchives(text);
    archivesByText.set(text, cached);
  }
  return cached;
}

function findSlackArchives(text: string): SlackArchive[] {
  const found: SlackArchive[] = [];
  for (const raw of text.match(/https?:\/\/[^\s<>"'`]+/gi) ?? []) {
    const cleaned = raw.replace(/[),.;]+$/, '');
    let parsed: URL;
    try {
      parsed = new URL(cleaned);
    } catch {
      continue;
    }
    if (!parsed.hostname.toLowerCase().endsWith('.slack.com')) continue;
    const path = parsed.pathname.match(SLACK_ARCHIVE);
    if (!path) continue;
    found.push({ host: parsed.hostname, channel: path[1], p: path[2], threadTs: parsed.searchParams.get('thread_ts') });
  }
  return found;
}

function threadPermalink(host: string, channel: string, ts: string): string {
  return `https://${host}/archives/${channel}/p${ts.replace('.', '')}`;
}

/**
 * Slack thread URL for a draft card: explicit url, thread-as-URL, then a Slack archive link in the same conversation.
 * Never invents a workspace.
 */
export function resolveDraftThreadUrl(draft: Pick<MessageDraft, 'url' | 'thread'>, threadMessages: LinkSource[]): string | null {
  const explicit = httpUrl(draft.url);
  if (explicit) return explicit;
  const threadAsUrl = httpUrl(draft.thread);
  if (threadAsUrl) return threadAsUrl;
  const ts = draft.thread && SLACK_TS.test(draft.thread) ? draft.thread : null;
  if (!ts) return null;
  const compact = ts.replace('.', '');
  const archives = [...threadMessages].reverse().flatMap((source) => sourceTexts(source).flatMap(slackArchives));
  const exact = archives.find((item) => item.p === compact || item.threadTs === ts);
  const hit = exact ?? archives[0];
  return hit ? threadPermalink(hit.host, hit.channel, ts) : null;
}

/** Every body line quoted with "> ", so stripping one "> " (or a bare ">") per line gives the exact text back. */
export function draftSendText(draft: MessageDraft, body: string): string {
  const quoted = body.split('\n').map((line) => (line ? `> ${line}` : '>')).join('\n');
  return `Send this exact ${draft.via} message to ${draftDestination(draft)}:\n\n${quoted}`;
}

const SENT_SLACK = /^(Send this exact Slack message to [^\n]+:)\n\n([\s\S]+)$/;

/** draftSendText in reverse, for a sent Slack draft: its lead-in line and exact body; null for any other text. */
export function parseSentSlackDraft(text: string): { lead: string; body: string } | null {
  const m = SENT_SLACK.exec(text);
  const lines = m?.[2].split('\n') ?? [];
  if (!m || !lines.every((line) => line === '>' || line.startsWith('> '))) return null;
  return { lead: m[1], body: lines.map((line) => line.slice(2)).join('\n') };
}

/** Names the destination only when the message has several drafts, so the bot knows which one. */
export function draftDiscardText(draft: MessageDraft, draftCount: number): string {
  return draftCount > 1 ? `Discard this draft (to ${draftDestination(draft)}).` : 'Discard this draft.';
}

function withEdits<M extends DraftMessage>(message: M, edits: Record<string, DraftEdit>): M {
  const { draftEdits: _, ...rest } = message;
  return (Object.keys(edits).length ? { ...rest, draftEdits: edits } : rest) as M;
}

/**
 * Records what Noah did with a draft; acting on the last open draft also clears a manual Not addressed flag.
 * Sending clears the draft's edit, since the sent text is kept in the action.
 */
export function withDraftAction<M extends DraftMessage>(message: M, key: string, action: DraftAction): M {
  const { [key]: _edit, ...edits } = message.draftEdits ?? {};
  const next = { ...(action.action === 'send' ? withEdits(message, edits) : message), draftActions: { ...message.draftActions, [key]: action } };
  if (parseDrafts(message.text).drafts.some((d) => !next.draftActions[d.key])) return next;
  const { notAddressed: _flag, ...addressed } = next;
  return addressed as M;
}

/** Saves Noah's edited text for a draft; a changed text is unshared again, and the original body drops the edit. */
export function withDraftEdit<M extends DraftMessage>(message: M, key: string, text: string, shared = false): M {
  const draft = parseDrafts(message.text).drafts.find((d) => d.key === key);
  const prev = message.draftEdits?.[key];
  if (!draft || message.draftActions?.[key]?.action === 'send' || (prev?.text === text && (prev.shared || !shared))) return message;
  const { [key]: _, ...others } = message.draftEdits ?? {};
  return withEdits(message, text === draft.body ? others : { ...others, [key]: shared ? { text, shared } : { text } });
}

export const DRAFT_EDIT_HEADER = 'Current edited version of the draft card, not approved to send yet:';

export const DRAFT_EDIT_FEEDBACK =
  'Review this edit, incorporate this feedback, and re-present the updated draft card:';

/** The header and the text in a fence longer than any backtick run in it, so the text comes back exactly. A non-empty comment follows as feedback for Chief of Staff. */
export function draftEditBlock(text: string, comment = ''): string {
  const fence = '`'.repeat(Math.max(2, ...(text.match(/`+/g) ?? []).map((run) => run.length)) + 1);
  const block = `${DRAFT_EDIT_HEADER}\n\n${fence}\n${text}\n${fence}`;
  const note = comment.trim();
  return note ? `${block}\n\n${DRAFT_EDIT_FEEDBACK}\n${note}` : block;
}

/** Cmd/Ctrl+Enter sends the share comment; Escape cancels. */
export function shareCommentAction(key: string, metaKey: boolean, ctrlKey: boolean): 'send' | 'cancel' | null {
  if (key === 'Escape') return 'cancel';
  if (key === 'Enter' && (metaKey || ctrlKey)) return 'send';
  return null;
}

/** Edits in the thread that are neither sent nor already shared, oldest first. */
export function unsharedDraftEdits(messages: Message[], threadId: string): { messageId: string; key: string; text: string }[] {
  return messages
    .filter((m) => m.threadId === threadId && m.author !== 'me' && m.draftEdits)
    .flatMap((m) =>
      Object.entries(m.draftEdits!)
        .filter(([key, e]) => !e.shared && m.draftActions?.[key]?.action !== 'send')
        .map(([key, e]) => ({ messageId: m.id, key, text: e.text })),
    );
}
