import { needsForkContext, withForkContext } from './fork.ts';
import { payloadAttachments } from './attachments.ts';
import { outboundMessage, payloadReplyTo, replyMarkdown, replyNeedsFile, replyPreview } from './reply.ts';
import type { BotPayload, Message, ReplyRef, Thread } from './types';

/** A send waits this long, restarted by each keystroke in that thread's composer, so back-to-back messages go as one. */
export const SEND_HOLD_MS = 10_000;
const RECENT_CONTEXT = 10;

/** Unsend puts the held texts back in the composer, oldest first, one per line, after any draft typed since. */
export function unsendText(held: Message[], draft: string): string {
  const text = held.map((m) => m.text).filter(Boolean).join('\n');
  if (!text) return draft;
  return draft ? `${draft.replace(/\n+$/, '')}\n${text}` : text;
}

/**
 * Where a composer send goes: the open thread, else a new one. With none open (right after launch, or after the
 * open thread went away) Chats still shows a composer, and a send from it must not be dropped.
 */
export function sendTarget(threads: Thread[], selectedId: string | null, now: number): { threadId: string; newThread?: Thread } {
  if (selectedId && threads.some((t) => t.id === selectedId)) return { threadId: selectedId };
  const newThread = { id: `t${now}`, title: 'New discussion', createdAt: now };
  return { threadId: newThread.id, newThread };
}

/** Auto-retry waits while Chief of Staff is unreachable: 5 s, doubling up to 5 min. */
export const retryDelayMs = (attempt: number) => Math.min(5000 * 2 ** attempt, 300_000);

/** Noah's messages in the thread that went to the bot since its last reply, other than the ones going out now. */
export function unansweredMessages(threadMessages: Message[], exclude: ReadonlySet<string>): Message[] {
  const lastReply = Math.max(-Infinity, ...threadMessages.filter((m) => m.author !== 'me').map((m) => m.createdAt));
  return threadMessages.filter(
    (m) => m.author === 'me' && (m.delivery === 'sending' || m.delivery === 'sent') && m.createdAt > lastReply && !exclude.has(m.id),
  );
}

/**
 * One POST for the held messages of a thread (oldest first): their texts joined by a blank line, every id in
 * message_ids, and `continues` with the earlier messages the bot hasn't answered yet.
 */
export function batchPayload(thread: Thread | undefined, threadMessages: Message[], batch: Message[]): BotPayload & { forkMarkdown?: string; replyMarkdown?: string } {
  const ids = new Set(batch.map((m) => m.id));
  const first = batch[0];
  const fullRef = (ref: ReplyRef): ReplyRef => {
    const original = threadMessages.find((m) => m.id === ref.id);
    return original ? { ...ref, text: original.text } : ref;
  };
  let savedReply: ReplyRef | undefined;
  const text = batch
    .map((m) => {
      if (!m.replyTo) return m.text;
      const ref = fullRef(m.replyTo);
      if (replyNeedsFile(m.text, ref)) {
        savedReply = ref;
        return m.text;
      }
      return outboundMessage(m.text, ref);
    })
    .filter(Boolean)
    .join('\n\n');
  const attachments = payloadAttachments(batch);
  const recent = threadMessages
    .filter((m) => !ids.has(m.id) && m.createdAt <= first.createdAt)
    .slice(-RECENT_CONTEXT)
    .map((m) => ({ role: m.author === 'me' ? ('user' as const) : ('assistant' as const), text: m.text }));
  const replyTo = batch.find((m) => m.replyTo)?.replyTo;
  const replyRefFull = replyTo ? fullRef(replyTo) : undefined;
  const earlier = unansweredMessages(threadMessages, ids);
  // Two schedule requests held together: the later one wins.
  const schedule = [...batch].reverse().find((m) => m.schedule)?.schedule;
  const fork = needsForkContext(thread, threadMessages, first.id) ? withForkContext(text, thread!.forkedFrom!) : null;
  return {
    thread_id: first.threadId,
    message: fork ? fork.message : text,
    message_ids: batch.map((m) => m.id),
    ...(fork ? { forked_from: fork.forked_from } : {}),
    // Long history isn't in the webhook body. The sender saves it and fills in fork_context_file.
    ...(fork?.markdown ? { forkMarkdown: fork.markdown } : {}),
    // Long replied-to text isn't inlined. The sender saves it and fills in reply_context_file.
    ...(savedReply ? { replyMarkdown: replyMarkdown(savedReply) } : {}),
    context: { thread_title: thread?.title ?? '', recent, ...(schedule ? { followups: schedule.followups } : {}) },
    ...(schedule ? { schedule: { person: schedule.person, followup_ids: schedule.followup_ids, scope: schedule.scope } } : {}),
    ...(replyRefFull ? { reply_to: savedReply ? { id: replyRefFull.id, from: replyRefFull.from, text: replyPreview(replyRefFull.text) } : payloadReplyTo(replyRefFull) } : {}),
    ...(attachments.length ? { attachments } : {}),
    ...(earlier.length ? { continues: { message_ids: earlier.map((m) => m.id), text: earlier.map((m) => m.text).join('\n\n') } } : {}),
  };
}
