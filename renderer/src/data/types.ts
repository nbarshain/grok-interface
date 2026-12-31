import type { OpenDiffResult } from './diffFiles';
import type { DraftAction, DraftEdit } from './messageDrafts';
import type { FileState } from './fileExistence';
import type { Todo } from './todos';
import type { ScheduleRequest } from './followups';
import type { Attachment } from './attachments';
import type { ChatItems, FOLLOWUP_CHAT_TOPIC, TODO_CHAT_TOPIC } from './todoPane';

export interface Thread {
  id: string;
  title: string;
  createdAt: number;
  /** Set when Noah renames the thread; inbox titles never overwrite it. */
  named?: boolean;
  /** Set by "Mark as unread"; cleared when Noah opens or clicks into the thread. */
  markedUnread?: boolean;
  /** Pinned conversations stay in the sidebar's Pinned section across restarts. */
  pinned?: boolean;
  /** Set on a thread made with "Fork thread": the history it was forked with, shown read-only above its own messages. */
  forkedFrom?: ForkOrigin;
  /** By canonical file name (data/diffFiles.ts); set by Chief of Staff's `file_statuses` or the header's status pills. */
  fileStatuses?: Record<string, FileStatusEntry>;
}

export type TicketFileStatus = 'draft' | 'waiting' | 'ready' | 'filed' | 'dropped';

export interface FileStatusEntry {
  status: TicketFileStatus;
  linearKey?: string;
  updatedAt?: number;
}

export interface ForkOrigin {
  threadId: string;
  /** The original's title when it was forked. */
  title: string;
  messages: ForkedMessage[];
}

/** A copy, outside the store's messages, so decisions, flags and unread FYIs in it don't count twice. */
export type ForkedMessage = Pick<Message, 'id' | 'author' | 'from' | 'text' | 'createdAt'>;

export interface Message {
  id: string;
  threadId: string;
  author: 'me' | 'bot';
  kind: 'fyi' | 'decision' | 'chat';
  text: string;
  createdAt: number;
  status: MessageStatus;
  options?: string[];
  /** Decision allows several options, sent together with one Send. */
  multi?: boolean;
  from?: string;
  /** held: waiting out the send hold (data/sendHold.ts); kept across restarts and sent on the next launch. */
  delivery?: 'held' | 'sending' | 'sent' | 'failed';
  botStatus?: BotStatus;
  /** From inbox needs_reply: true; the bot is asking Noah something. */
  needsReply?: boolean;
  /** Noah's message answers this earlier message. */
  replyTo?: ReplyRef;
  /** Noah flagged this bot message as not addressed yet; only he can clear it. */
  notAddressed?: boolean;
  /** Noah chose "Mark addressed" on this bot message; the automatic not-addressed rules no longer apply to it. */
  markedAddressed?: boolean;
  /** Answers Noah sent from the question card, by question item key. */
  answers?: Record<string, string>;
  /** On Noah's message: sent from the question card of this bot message, so it doesn't count as a later reply. */
  answersFor?: string;
  /** A "Schedule call" / "Schedule meeting" request from the Follow-ups tab, with the follow-ups as they were. */
  schedule?: ScheduleRequest & { followups: Todo[] };
  /** What Noah did with each draft card in this bot message, by draft key (`d1` is the first). */
  /** A bot reply Noah hasn't seen yet (set by main on arrival; FYIs use status.read instead). */
  unread?: boolean;
  draftActions?: Record<string, DraftAction>;
  /** Noah's unsent edits to draft cards in this bot message, by draft key; the original body stays in text. */
  draftEdits?: Record<string, DraftEdit>;
  /** Images, by absolute path; text may be empty when there are some. */
  attachments?: Attachment[];
}

export interface ReplyRef {
  id: string;
  from: string;
  /** The replied-to text. The webhook keeps it in full when the quote is inlined. */
  text: string;
}

export type BotStatus = 'building' | 'researching';

/** At most one status icon per sidebar row. */
export type ThreadActivity = 'waiting' | BotStatus;

export type MessageStatus = 
  | { type: 'fyi'; read: boolean }
  | { type: 'decision'; answered: boolean; choice?: string; choices?: string[]; other?: string }
  | { type: 'chat' };

export interface AppState {
  threads: Thread[];
  messages: Message[];
  selectedThreadId: string | null;
}

export interface StoredState {
  threads: Thread[];
  messages: Message[];
}

export interface BotPayload {
  thread_id: string;
  message: string;
  /** `followups`: the full follow-ups of a schedule request. `items`: the to-dos / follow-ups, from their tab's chat. */
  context: { thread_title: string; recent: { role: 'user' | 'assistant'; text: string }[]; followups?: Todo[]; items?: ChatItems };
  /** Asks Chief of Staff to propose meeting times (data/followups.ts scheduleMessage). */
  schedule?: ScheduleRequest;
  reply_to?: ReplyRef;
  /** Every message in this POST, oldest first; `message` joins their texts. */
  message_ids?: string[];
  /** Earlier messages in the thread the bot hasn't replied to yet; this POST follows on from them. */
  continues?: { message_ids: string[]; text: string };
  /** "todo-chat" / "followup-chat" on messages from the To-dos / Follow-ups tab's chat. */
  topic?: typeof TODO_CHAT_TOPIC | typeof FOLLOWUP_CHAT_TOPIC;
  /** Every attachment in the POST's messages, oldest first: paths only, never file data. */
  attachments?: Pick<Attachment, 'path' | 'name' | 'mime'>[];
  /** Quick-win feedback (data/todoPane.ts quickFeedbackPayload). */
  feedback?: { type: 'quick-feedback'; todo_id: string; title: string; took_over_10: boolean };
  /** First send in a forked thread: the thread it was forked from. */
  forked_from?: { thread_id: string; title: string };
  /** Set when the copied history was too long to inline: absolute path of the full history under attachments/. */
  fork_context_file?: string;
  /** Set when the replied-to message was too long to inline: absolute path of the full message under attachments/. */
  reply_context_file?: string;
}

/** Slack Socket Mode connection for the message shortcut (electron/slackShortcut.js). */
export interface SlackStatus {
  state: 'unset' | 'connecting' | 'connected' | 'error';
  error?: string;
}

export interface SlackOwner {
  id: string;
  name: string;
}

/** Settings as main shares them: the webhook key and Slack token only as "is set". */
export interface AppConfig {
  webhookUrl: string;
  hasKey: boolean;
  hasSlackToken: boolean;
  slackUser: SlackOwner | null;
  slackStatus: SlackStatus;
}

export interface GrokApi {
  setBadge: (count: number) => void;
  loadState: () => Promise<StoredState | null>;
  loadSlackUsers: () => Promise<Record<string, string>>;
  saveSlackUser: (id: string, name: string) => Promise<Record<string, string> | null>;
  onSlackUsers: (callback: (users: Record<string, string>) => void) => () => void;
  saveState: (data: StoredState) => Promise<void>;
  loadTodos: () => Promise<unknown>;
  saveTodos: (items: Todo[]) => Promise<void>;
  onTodosUpdate: (callback: (items: unknown, removed?: string[]) => void) => () => void;
  loadFollowups: () => Promise<unknown>;
  saveFollowups: (items: Todo[]) => Promise<void>;
  onFollowupsUpdate: (callback: (items: unknown, removed?: string[]) => void) => () => void;
  /** Opens Google Calendar's week view in the browser, at that YYYY-MM-DD's week if given. */
  openCalendarWeek: (date: string | null) => Promise<void>;
  deleteThread: (threadId: string) => Promise<{ ok: boolean }>;
  unsendMessages: (ids: string[]) => Promise<void>;
  getConfig: () => Promise<AppConfig>;
  saveConfig: (config: { webhookUrl: string; webhookKey?: string; slackAppToken?: string }) => Promise<AppConfig>;
  /** Forgets the accepted Slack user, so the next shortcut click claims it again. */
  resetSlackUser: () => Promise<AppConfig>;
  onSlackStatus: (callback: (status: SlackStatus) => void) => () => void;
  onSlackUser: (callback: (user: SlackOwner) => void) => () => void;
  /** Links from the Slack message shortcut; registering also releases links main queued before the page was ready. */
  onSlackShortcut: (callback: (link: string) => void) => () => void;
  sendToBot: (payload: BotPayload) => Promise<{ ok: boolean; error?: string }>;
  /** Writes the full fork history to attachments/ and returns its absolute path. */
  saveForkContext: (threadId: string, markdown: string) => Promise<{ path: string } | { error: string }>;
  /** Writes the full replied-to message to attachments/ and returns its absolute path. */
  saveReplyContext: (messageId: string, markdown: string) => Promise<{ path: string } | { error: string }>;
  saveAttachment: (name: string, bytes: Uint8Array) => Promise<Pick<Attachment, 'path' | 'name' | 'mime'> | { error: string }>;
  pathForFile: (file: File) => string;
  saveAttachmentPath: (name: string, source: string) => Promise<Pick<Attachment, 'path' | 'name' | 'mime'> | { error: string }>;
  openAttachment: (file: string) => Promise<{ ok: true } | { error: string }>;
  logError: (where: string, message: string) => void;
  /** false after repeated failed syncs, true after the next successful one. */
  onConnection: (callback: (ok: boolean) => void) => () => void;
  /** `renamed`: ids of threads CoS renamed on Noah's request; those take the new title even if he named them. */
  onInboxUpdate: (
    callback: (update: StoredState & { renamed?: string[]; fileStatuses?: Record<string, Record<string, FileStatusEntry>> }) => void,
  ) => () => void;
  openDiff: (fileName: string) => Promise<OpenDiffResult>;
  copyText: (text: string) => Promise<void>;
  readClipboardText: () => Promise<string>;
  copyFilePath: (fileName: string) => Promise<string | null>;
  /** `current` is the backup's text, present only when the file has a current/proposed pair. */
  readMarkdown: (fileName: string) => Promise<OpenDiffResult & { text?: string; current?: string; backupPath?: string }>;
  /** Calls back with the open file's new text when it changes on disk, or null once it's removed; returns the stop. */
  watchMarkdown: (fileName: string, callback: (text: string | null) => void) => () => void;
  waitForBackup: (fileName: string, waitMs: number) => Promise<boolean>;
  saveMarkdown: (fileName: string, text: string) => Promise<{ ok: boolean }>;
  /** Names that aren't ticket/PR files are left out of the result. */
  filesExist: (fileNames: string[]) => Promise<Record<string, FileState>>;
  approveFile: (fileName: string) => Promise<ApprovalState | { error: string }>;
  unapproveFile: (fileName: string) => Promise<ApprovalState | { error: string }>;
  /** Names that aren't drawer Markdown files are left out of the result. */
  approvalStates: (fileNames: string[]) => Promise<Record<string, ApprovalState> | { error: string }>;
  /** The approved snapshot (before) and the file on disk (after); null without an approval. */
  approvalDiff: (fileName: string) => Promise<{ before: string; after: string; approvedAt: number } | { error: string } | null>;
}

/** A file's approval against its bytes on disk: `changed` once they differ from what Noah approved (or it's gone). */
export type ApprovalState = { state: 'none' } | { state: 'approved' | 'changed'; approvedAt: number };

declare global {
  interface Window {
    grok?: GrokApi;
  }
}
