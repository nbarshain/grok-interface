import { parseDiffFile, splitDiffFiles } from './diffFiles.ts';
import type { FileState } from './fileExistence';
import type { FileStatusEntry, Message, Thread, TicketFileStatus } from './types';

export const TICKET_STATUSES: { status: TicketFileStatus; label: string }[] = [
  { status: 'draft', label: 'Draft' },
  { status: 'waiting', label: 'Waiting' },
  { status: 'ready', label: 'Ready' },
  { status: 'filed', label: 'Filed' },
  { status: 'dropped', label: 'Dropped' },
];

export interface ThreadFiles {
  plans: string[];
  /** Ticket rewrites, new tickets and PR bodies. */
  tickets: string[];
  /** Bare plan names not yet checked on disk; shown once they're known to exist. */
  unchecked: string[];
}

/**
 * Every file the thread's own messages (oldest first) link to, as MessageText links them, once each, newest first:
 * newer messages above older ones, a message's files in its own order, and a file where its latest mention puts it.
 * Then any file with a saved status that they don't name, latest status first. A fork's copied history isn't scanned.
 */
export function threadFiles(
  thread: Pick<Thread, 'fileStatuses'> | null,
  messages: Pick<Message, 'text'>[],
  exists: (fileName: string) => FileState | undefined,
): ThreadFiles {
  const files: ThreadFiles = { plans: [], tickets: [], unchecked: [] };
  const seen = new Set<string>();
  const add = (fileName: string) => {
    const kind = parseDiffFile(fileName)?.kind;
    if (!kind || seen.has(fileName)) return;
    seen.add(fileName);
    (kind === 'plan' ? files.plans : files.tickets).push(fileName);
  };
  for (const { text } of [...messages].reverse()) {
    for (const part of splitDiffFiles(text)) {
      if (typeof part === 'string') continue;
      const state = part.ifExists ? exists(part.fileName) : 'file';
      if (state === undefined && !files.unchecked.includes(part.fileName)) files.unchecked.push(part.fileName);
      if (state && state !== 'missing') add(part.fileName);
    }
  }
  const byUpdate = Object.entries(thread?.fileStatuses ?? {}).sort(([, a], [, b]) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  for (const [fileName] of byUpdate) add(fileName);
  return files;
}

export const ticketStatus = (fileStatuses: Thread['fileStatuses'], fileName: string): TicketFileStatus => fileStatuses?.[fileName]?.status ?? 'draft';

/** Filed and Dropped are done; Draft, Waiting, Ready, and a ticket with no status yet still need attention. */
export const ticketUnfinished = (status: TicketFileStatus): boolean => status !== 'filed' && status !== 'dropped';

/**
 * Ticket files in the thread that still need attention. Plans, notes and other files don't count. A ticket with no
 * saved status is Draft, so it counts. The same files See files lists, without waiting on a disk check.
 */
export function unfinishedTicketCount(
  thread: Pick<Thread, 'fileStatuses'> | null,
  messages: Pick<Message, 'text'>[],
): number {
  return threadFiles(thread, messages, () => 'file').tickets.filter((file) => ticketUnfinished(ticketStatus(thread?.fileStatuses, file))).length;
}

/** Noah's pick on a status pill; keeps the Linear key. */
export function withFileStatus(thread: Thread, fileName: string, status: TicketFileStatus, now: number): Thread {
  const entry: FileStatusEntry = { ...thread.fileStatuses?.[fileName], status, updatedAt: now };
  return { ...thread, fileStatuses: { ...thread.fileStatuses, [fileName]: entry } };
}

/** Main's merged statuses from an inbox update, by thread id; they replace the thread's. */
export function withInboxFileStatuses(threads: Thread[], updates: Record<string, Thread['fileStatuses']> = {}): Thread[] {
  return threads.map((t) => (updates[t.id] ? { ...t, fileStatuses: updates[t.id] } : t));
}
