import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { ForkedMessage, Message, ReplyRef, Thread, TicketFileStatus } from '../data/types';
import { previewLines, replyRef } from '../data/reply';
import { COMPOSER_MAX_SHARE, clampComposerHeight, loadComposerHeight, saveComposerHeight } from '../data/composerHeight';
import { ContextMenu, copyItems, menuPosition, type MenuItem, type MenuPosition } from './ContextMenu';
import { MessageText } from './MessageText';
import { formatMessageTime } from '../data/formatThreadTime';
import { NotAddressedPanel } from './NotAddressedPanel';
import { flaggedIds } from '../data/notAddressedPanel';
import { decisionOpen, optionLetter } from '../data/decisions';
import { continueList } from './continueList';
import type { MarkdownDoc } from '../data/markdownDrawer';
import { useStableCallback } from '../useStableCallback';
import { FindBar } from './FindBar';
import { isFindShortcut, type FindOptions } from '../data/findText';
import { QuestionCard } from './QuestionCard';
import { clearQuestionDrafts, questionDraft, setQuestionDraft } from '../data/questionDrafts';
import { DraftCard } from './DraftCard';
import { parseDrafts, parseSentSlackDraft, resolveDraftThreadUrl, type DraftAction } from '../data/messageDrafts';
import { SentSlackDraft } from './SlackMrkdwn';
import type { KeyedAnswer } from '../data/questionItems';
import { lastReplyTimes, questionCardShown, repliedSince } from '../data/needsReply';
import { unsendText } from '../data/sendHold';
import { attachFiles, looksAttachable, type Attachment } from '../data/attachments';
import { MessageImages } from './MessageImages';
import { SeeFilesButton, ThreadFilesPanel, useThreadFiles } from './ThreadFiles';
import { firstRenderStart, nextRenderStart } from '../data/renderWindow';

const NEAR_BOTTOM_PX = 80;
const FLASH_MS = 1600;
const MOD_SHIFT = navigator.platform.startsWith('Mac') ? '⌘⇧' : 'Ctrl+Shift+';
const FIND_HIGHLIGHTS = { match: 'thread-find-match', current: 'thread-find-current' };
const FIND_OPTIONS: FindOptions = { matchCase: false, wholeWord: false, regex: false };
/** Message bodies (and fork copies), not the author, time, buttons or quote chips around them. */
const FIND_SCOPE = '.message-text, .draft-card-body';
/** These take Escape first. */
const FIND_OTHER_POPUPS = '.markdown-drawer:focus-within, .context-menu-backdrop, .appearance-popover';
const noop = () => {};

interface ThreadViewProps {
  thread: Thread | null;
  messages: Message[];
  onRenameThread: (threadId: string, title: string) => void;
  /** A ticket's status pill; only the Chats header shows them. */
  onSetFileStatus?: (threadId: string, fileName: string, status: TicketFileStatus) => void;
  onDeleteThread: (threadId: string) => void;
  /** False when the message didn't make it into the thread; the composer then keeps its text. */
  onSendMessage: (text: string, replyTo?: ReplyRef, attachments?: Attachment[], keepDraft?: boolean) => boolean;
  /** The open thread's saved draft; read when the thread opens, the composer owns it after that. */
  draft: string;
  onDraftChange: (threadId: string, text: string) => void;
  onAnswerDecision: (messageId: string, picks: string[], other?: string) => void;
  onRetry: (messageId: string) => void;
  /** Cancels the held send of this message's thread; returns the messages it took back, oldest first. */
  onUnsend: (messageId: string) => Message[];
  /** When the thread's held send goes out (ms), or undefined with none held. */
  getHoldEnd: (threadId: string) => number | undefined;
  onSetNotAddressed: (messageId: string, flagged: boolean) => void;
  onAnswerQuestions: (messageId: string, answers: KeyedAnswer[]) => void;
  onDraftAction: (messageId: string, key: string, action: DraftAction) => void;
  onDraftEdit: (messageId: string, key: string, text: string) => void;
  onShareDraftEdit: (messageId: string, key: string, text: string, comment: string) => void;
  onDiffFallback: (threadId: string, text: string) => void;
  onOpenMarkdown: (doc: MarkdownDoc) => void;
  /** Noah clicked or tabbed into the open thread. */
  onActivate: () => void;
  /** Starts a new thread with the history up to and including this message. */
  onForkThread: (messageId: string) => void;
  /** Right-click label for that action. The To-do and Follow-up chats use "Start a new chat". */
  forkMenuLabel?: string;
  onAddTodo: (message: Message) => void;
  onOpenThread: (threadId: string) => void;
  /** A search result to scroll to and flash; seq changes on every click, even on the same message. */
  jumpTo: { messageId: string; seq: number } | null;
  /** The To-dos or Follow-ups tab's chat: no header or Not addressed panel. */
  embedded?: boolean;
  /** Shown while the thread is empty. */
  emptyText?: string;
}

export function ThreadView({
  thread,
  messages,
  onRenameThread,
  onSetFileStatus,
  onDeleteThread,
  onSendMessage,
  draft,
  onDraftChange,
  onAnswerDecision,
  onRetry,
  onUnsend,
  getHoldEnd,
  onSetNotAddressed,
  onAnswerQuestions,
  onDraftAction,
  onDraftEdit,
  onShareDraftEdit,
  onDiffFallback,
  onOpenMarkdown,
  onActivate,
  onForkThread,
  forkMenuLabel = 'Fork thread',
  onAddTodo,
  onOpenThread,
  jumpTo: jumpRequest,
  embedded = false,
  emptyText = 'Start a new conversation by typing a message below',
}: ThreadViewProps) {
  const threadId = thread?.id ?? null;
  const listRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);
  const jumpedAtRef = useRef(0);
  const forceScrollRef = useRef(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [showJump, setShowJump] = useState(false);
  const [showTop, setShowTop] = useState(false);
  const [unseen, setUnseen] = useState(false);
  const [replyTo, setReplyTo] = useState<ReplyRef | null>(null);
  const [restore, setRestore] = useState<{ held: Message[]; seq: number } | null>(null);
  /** Files attached in the composer, already copied into attachments/ by main. */
  const [pending, setPending] = useState<Attachment[]>([]);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);
  const seenCountRef = useRef(messages.length);
  /** Bumped by each Cmd+F; null while the find bar is closed. */
  const [findCount, setFindCount] = useState<number | null>(null);
  const [filesOpen, setFilesOpen] = useState(false);
  const closeFind = useCallback(() => setFindCount(null), []);
  const getFindRoot = useCallback(() => listRef.current, []);
  // Newest messages first (data/renderWindow.ts). Reset in render, not an effect, so a switch never renders them all.
  const [renderWindow, setRenderWindow] = useState(() => ({ threadId, start: firstRenderStart(messages.length) }));
  let renderStart = renderWindow.start;
  if (renderWindow.threadId !== threadId) {
    renderStart = firstRenderStart(messages.length);
    setRenderWindow({ threadId, start: renderStart });
  }
  const growRender = useCallback((start: (prev: number) => number) => {
    setRenderWindow((w) => (w.start ? { ...w, start: start(w.start) } : w));
  }, []);
  const renderAll = useCallback(() => growRender(() => 0), [growRender]);
  /** A jump to a message not rendered yet; done once they all are. */
  const pendingJumpRef = useRef<string | null>(null);

  const scrollToBottom = () => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  };

  /**
   * The message at the top of the view and how far it sits below the list's top, saved on each scroll. When content
   * above it changes height (older messages rendering in, images or file links loading), it's put back in place.
   * The browser's own scroll anchoring doesn't hold in this list.
   */
  const anchorRef = useRef<{ id: string; offset: number } | null>(null);
  const restoredTopRef = useRef<number | null>(null);
  const lastScrollTopRef = useRef(0);
  const saveAnchor = () => {
    const list = listRef.current;
    if (!list) return;
    const items = list.querySelectorAll<HTMLElement>('.message[data-message-id]');
    const top = list.getBoundingClientRect().top;
    let lo = 0;
    let hi = items.length - 1;
    let found: HTMLElement | null = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (items[mid].getBoundingClientRect().bottom > top) {
        found = items[mid];
        hi = mid - 1;
      } else lo = mid + 1;
    }
    anchorRef.current = found ? { id: found.dataset.messageId!, offset: found.getBoundingClientRect().top - top } : null;
  };
  const restoreAnchor = () => {
    const list = listRef.current;
    const anchor = anchorRef.current;
    if (!list || !anchor || nearBottomRef.current || Date.now() - jumpedAtRef.current <= FLASH_MS) return;
    const el = list.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(anchor.id)}"]`);
    if (!el) return;
    const shift = el.getBoundingClientRect().top - list.getBoundingClientRect().top - anchor.offset;
    if (Math.abs(shift) < 1) return;
    list.scrollTop += shift;
    restoredTopRef.current = list.scrollTop;
  };

  // ThreadView stays mounted across thread switches, so autoFocus alone would only fire once,
  // and the clicked sidebar button would keep focus.
  useLayoutEffect(() => {
    scrollToBottom();
    nearBottomRef.current = true;
    anchorRef.current = null;
    lastScrollTopRef.current = listRef.current?.scrollTop ?? 0;
    setShowJump(false);
    setUnseen(false);
    setReplyTo(null);
    setPending([]);
    setFindCount(null);
    seenCountRef.current = messages.length;
    setFilesOpen(false);
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    el.scrollTop = el.scrollHeight;
  }, [threadId]);

  // The composer growing (typing or dragged) shortens the list; stay pinned to the bottom if he was there.
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    // Not right after a jump: its smooth scroll still reads as near the bottom, and the list resizes when the
    // Chats tab is shown for an Open chat, so re-pinning would undo it.
    const observer = new ResizeObserver(() => nearBottomRef.current && Date.now() - jumpedAtRef.current > FLASH_MS && scrollToBottom());
    observer.observe(list);
    // An image loading (or turning into "image missing") after its message arrived changes the list's height without
    // resizing it; a frame later the placeholder is laid out too.
    const onImage = () => nearBottomRef.current && Date.now() - jumpedAtRef.current > FLASH_MS && requestAnimationFrame(scrollToBottom);
    list.addEventListener('load', onImage, true);
    list.addEventListener('error', onImage, true);
    // Every message, including ones rendered in later (videos grow without a load event); fires before paint.
    const messageSizes = new ResizeObserver(() => {
      if (!nearBottomRef.current) restoreAnchor();
      else if (Date.now() - jumpedAtRef.current > FLASH_MS) scrollToBottom();
    });
    const observeMessages = () => list.querySelectorAll('.message').forEach((el) => messageSizes.observe(el));
    observeMessages();
    const added = new MutationObserver(observeMessages);
    added.observe(list, { childList: true });
    return () => {
      observer.disconnect();
      messageSizes.disconnect();
      added.disconnect();
      list.removeEventListener('load', onImage, true);
      list.removeEventListener('error', onImage, true);
    };
  }, [threadId]);

  // Sending always scrolls; incoming messages only follow if he was already at the bottom.
  useLayoutEffect(() => {
    if (forceScrollRef.current || nearBottomRef.current) scrollToBottom();
    else if (messages.length > seenCountRef.current) setUnseen(true);
    seenCountRef.current = messages.length;
    forceScrollRef.current = false;
  }, [messages]);

  const handleScroll = () => {
    const list = listRef.current;
    if (!list) return;
    // Only scrolling up unpins: content below growing (a video's size arriving) in the same frame isn't him leaving.
    const movedUp = list.scrollTop < lastScrollTopRef.current - 1;
    lastScrollTopRef.current = list.scrollTop;
    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight <= NEAR_BOTTOM_PX || (nearBottomRef.current && !movedUp);
    nearBottomRef.current = nearBottom;
    setShowJump(!nearBottom);
    setShowTop(list.scrollTop > NEAR_BOTTOM_PX);
    if (nearBottom) setUnseen(false);
    // Our own restore keeps the same anchor; anything else (him, a jump) moves it to what's at the top now.
    if (restoredTopRef.current !== null && Math.abs(list.scrollTop - restoredTopRef.current) < 1) restoredTopRef.current = null;
    else saveAnchor();
  };

  const jumpToLatest = () => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  const jumpToTop = () => listRef.current?.scrollTo({ top: 0, behavior: 'smooth' });

  const send = (text: string) => {
    forceScrollRef.current = true;
    const sent = onSendMessage(text, replyTo ?? undefined, pending);
    if (sent) {
      setReplyTo(null);
      setPending([]);
    }
    return sent;
  };

  const attach = useStableCallback(async (files: File[]) => {
    const { saved, errors } = await attachFiles(files);
    if (saved.length) setPending((prev) => [...prev, ...saved]);
    setAttachError(errors[0] ?? null);
    inputRef.current?.focus();
  });
  const hasAttachFiles = (e: React.DragEvent) =>
    [...e.dataTransfer.items].some((item) => {
      if (item.kind !== 'file') return false;
      const file = item.getAsFile();
      return file ? looksAttachable(file) : false;
    });

  const unsend = useStableCallback((messageId: string) => {
    const held = onUnsend(messageId);
    if (held.length) setRestore((prev) => ({ held, seq: (prev?.seq ?? 0) + 1 }));
    setPending((prev) => [...prev, ...held.flatMap((m) => m.attachments ?? [])]);
  });

  const startReply = useStableCallback((message: Message) => {
    setReplyTo(replyRef(message));
    inputRef.current?.focus();
  });
  const sendBro = useStableCallback((message: Message) => {
    onSendMessage('/bro', replyRef(message), undefined, true);
  });

  const jumpTo = useStableCallback((messageId: string) => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(messageId)}"]`);
    if (!el) {
      if (renderStart > 0) {
        pendingJumpRef.current = messageId;
        renderAll();
      }
      return;
    }
    jumpedAtRef.current = Date.now();
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.remove('message-flash');
    void el.offsetWidth;
    el.classList.add('message-flash');
    window.setTimeout(() => el.classList.remove('message-flash'), FLASH_MS);
  });

  // Bubble phase, so the drawer's find bar and Monaco keep Cmd+F while they handle it.
  useEffect(() => {
    if (!threadId) return;
    const onKey = (e: KeyboardEvent) => {
      // Both tabs have a thread view; only the visible one finds.
      if (e.defaultPrevented || !isFindShortcut(e) || !listRef.current?.offsetParent) return;
      e.preventDefault();
      // Find searches the rendered messages, so it needs them all.
      renderAll();
      setFindCount((n) => (n ?? 0) + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [threadId, renderAll]);

  // After the first paint, one more chunk of older messages per frame until they're all in.
  useEffect(() => {
    if (renderStart === 0) return;
    let timer = 0;
    const frame = requestAnimationFrame(() => {
      timer = window.setTimeout(() => growRender(nextRenderStart));
    });
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [renderStart, threadId, growRender]);

  // Older messages go in above: stay at the bottom if he was there, otherwise keep what he's reading in place. Then
  // do a jump that was waiting for them.
  useLayoutEffect(() => {
    if (nearBottomRef.current && Date.now() - jumpedAtRef.current > FLASH_MS) scrollToBottom();
    else restoreAnchor();
    const pending = pendingJumpRef.current;
    if (renderStart === 0 && pending) {
      pendingJumpRef.current = null;
      jumpTo(pending);
    }
  }, [renderStart, jumpTo]);

  // After the thread-switch layout effect above, which scrolls to the bottom.
  useEffect(() => {
    if (jumpRequest) jumpTo(jumpRequest.messageId);
  }, [jumpRequest, jumpTo]);

  const handleAnswer = useStableCallback((messageId: string, picks: string[], other?: string) => {
    forceScrollRef.current = true;
    onAnswerDecision(messageId, picks, other);
  });

  const hasMessages = messages.length > 0;
  const fork = thread?.forkedFrom;
  const lastHeldId = messages.filter((m) => m.author === 'me' && m.delivery === 'held').pop()?.id;
  const latestDeliveredId = messages.filter((m) => m.author === 'me' && m.delivery === 'sent').pop()?.id;
  const flaggedSet = useMemo(() => flaggedIds(messages, threadId), [messages, threadId]);
  const replies = useMemo(() => lastReplyTimes(messages), [messages]);
  const files = useThreadFiles(thread, messages);
  const hasFiles = files.plans.length + files.tickets.length > 0;

  return (
    <div className="thread-area" onMouseDown={onActivate} onFocus={onActivate}>
      {thread && !embedded && (
        <NotAddressedPanel threadId={thread.id} messages={messages} onJump={jumpTo} onReply={startReply} onBro={sendBro} onSetNotAddressed={onSetNotAddressed} />
      )}
      <div
        className={`thread-view${dropping ? ' dropping-images' : ''}`}
        onDragOver={(e) => {
          if (!hasAttachFiles(e)) return;
          e.preventDefault();
          setDropping(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
        }}
        onDrop={(e) => {
          setDropping(false);
          if (!hasAttachFiles(e)) return;
          e.preventDefault();
          void attach([...e.dataTransfer.files]);
        }}
      >
        {thread && !embedded && (
          <div className="thread-header">
            <ThreadTitle key={thread.id} thread={thread} onRename={onRenameThread} />
            {hasFiles && (
              <SeeFilesButton thread={thread} messages={messages} open={filesOpen} onToggle={() => setFilesOpen((o) => !o)} />
            )}
            {!hasMessages && (
              <button className="thread-delete-btn" onClick={() => onDeleteThread(thread.id)}>
                Delete
              </button>
            )}
            {hasFiles && filesOpen && (
              <ThreadFilesPanel
                thread={thread}
                files={files}
                onSetStatus={(fileName, status) => onSetFileStatus?.(thread.id, fileName, status)}
                onDiffFallback={onDiffFallback}
                onOpenMarkdown={onOpenMarkdown}
              />
            )}
          </div>
        )}
        <div className="messages-wrap">
          {findCount !== null && (
            <FindBar
              getRoot={getFindRoot}
              scope={FIND_SCOPE}
              highlights={FIND_HIGHLIGHTS}
              prefill=""
              initialOptions={FIND_OPTIONS}
              onSearchChange={noop}
              openCount={findCount}
              top={0}
              otherPopups={FIND_OTHER_POPUPS}
              onClose={closeFind}
            />
          )}
          <div className="messages" ref={listRef} onScroll={handleScroll}>
            {fork && renderStart === 0 && (
              <>
                {fork.messages.map((m) => (
                  <ForkedMessageItem key={m.id} message={m} threadId={thread.id} onDiffFallback={onDiffFallback} onOpenMarkdown={onOpenMarkdown} />
                ))}
                <div className="fork-divider" role="separator">
                  <span>
                    Forked from{' '}
                    <button type="button" className="fork-divider-link" title="Open the original thread" onClick={() => onOpenThread(fork.threadId)}>
                      {fork.title}
                    </button>
                    {' · '}copied above
                  </span>
                </div>
              </>
            )}
            {hasMessages ? (
              messages.slice(renderStart).map((msg) => (
                <MessageItem
                  key={msg.id}
                  message={msg}
                  showDelivered={msg.id === latestDeliveredId}
                  onAnswer={handleAnswer}
                  onRetry={onRetry}
                  holdControls={msg.id === lastHeldId ? { onUnsend: unsend, getHoldEnd } : undefined}
                  notAddressed={flaggedSet.has(msg.id)}
                  onSetNotAddressed={onSetNotAddressed}
                  onAnswerQuestions={onAnswerQuestions}
                  onDraftAction={onDraftAction}
                  onDraftEdit={onDraftEdit}
                  onShareDraftEdit={onShareDraftEdit}
                  threadMessages={messages}
                  forkMessages={fork?.messages}
                  showQuestions={questionCardShown(msg, repliedSince(replies, msg))}
                  onDiffFallback={onDiffFallback}
                  onOpenMarkdown={onOpenMarkdown}
                  onReply={startReply}
                  onBro={sendBro}
                  onJumpTo={jumpTo}
                  onFork={onForkThread}
                  forkMenuLabel={forkMenuLabel}
                  onAddTodo={onAddTodo}
                />
              ))
            ) : fork ? null : (
              <div className="empty-state">
                <p>{emptyText}</p>
              </div>
            )}
          </div>
          {showTop && (
            <button className="jump-latest-btn jump-top-btn" onClick={jumpToTop} title="Jump to top" aria-label="Jump to top">
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                <path d="M7 11.5v-9M3 6.5l4-4 4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          )}
          {showJump && (
            <button className="jump-latest-btn" onClick={jumpToLatest} title="Jump to latest" aria-label="Jump to latest">
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                <path d="M7 2.5v9M3 7.5l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {unseen && <span className="jump-latest-dot" aria-label="New messages" />}
            </button>
          )}
        </div>
        {replyTo && (
          <div className="reply-chip">
            <div className="reply-chip-body">
              <span className="reply-chip-from">Replying to {replyTo.from}</span>
              <span className="reply-chip-text">{previewLines(replyTo.text).join('\n')}</span>
            </div>
            <button type="button" className="reply-chip-cancel" aria-label="Cancel reply" title="Cancel reply" onClick={() => setReplyTo(null)}>
              ×
            </button>
          </div>
        )}
        {pending.length > 0 && (
          <div className="composer-attachments">
            <MessageImages images={pending} onRemove={(index) => setPending((prev) => prev.filter((_, i) => i !== index))} />
          </div>
        )}
        {attachError && (
          <div className="attach-error" role="status">
            {attachError}
            <button type="button" className="inline-notice-close" aria-label="Dismiss" onClick={() => setAttachError(null)}>
              ×
            </button>
          </div>
        )}
        <Composer
          key={threadId}
          threadId={threadId}
          initialText={draft}
          inputRef={inputRef}
          onTextChange={onDraftChange}
          onSend={send}
          restore={restore}
          hasAttachments={pending.length > 0}
          onAttach={attach}
          onEscape={replyTo ? () => setReplyTo(null) : undefined}
        />
      </div>
    </div>
  );
}

interface ComposerProps {
  threadId: string | null;
  initialText: string;
  inputRef: RefObject<HTMLTextAreaElement>;
  onTextChange: (threadId: string, text: string) => void;
  onSend: (text: string) => boolean;
  /** Escape cancels a pending reply when one is set. */
  onEscape?: () => void;
  /** Unsent messages to put back; each new seq appends them once. */
  restore: { held: Message[]; seq: number } | null;
  /** Pending images let an empty message send. */
  hasAttachments: boolean;
  onAttach: (files: File[]) => void;
}

/** Keeps the text local so typing re-renders only the composer, not the thread. */
function Composer({ threadId, initialText, inputRef, onTextChange, onSend, onEscape, restore, hasAttachments, onAttach }: ComposerProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(initialText);
  const restoredSeq = useRef(restore?.seq);

  /** null: grows with the text up to 6 lines. A dragged height is fixed, and the text scrolls inside it. */
  const [height, setHeight] = useState(loadComposerHeight);
  const drag = useRef<{ startY: number; startHeight: number } | null>(null);

  const update = (next: string) => {
    setText(next);
    if (threadId) onTextChange(threadId, next);
  };

  useEffect(() => {
    if (!restore || restore.seq === restoredSeq.current) return;
    restoredSeq.current = restore.seq;
    update(unsendText(restore.held, text));
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
      el.scrollTop = el.scrollHeight;
    });
  }, [restore]);

  const send = () => {
    if (!text.trim() && !hasAttachments) return;
    let sent = false;
    try {
      sent = onSend(text);
    } catch (err) {
      console.error('[Renderer] send failed:', err);
      window.grok?.logError?.('composer', err instanceof Error ? (err.stack ?? err.message) : String(err));
    }
    if (sent) setText('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    send();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape' && onEscape) return onEscape();
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    if (!e.shiftKey) {
      e.preventDefault();
      send();
      return;
    }
    if (continueList(e.currentTarget)) e.preventDefault();
  };

  return (
    <form className="composer" onSubmit={handleSubmit}>
      <div
        className="composer-resize"
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize the message box"
        title="Drag to resize · double-click to reset"
        onPointerDown={(e) => {
          if (!inputRef.current) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { startY: e.clientY, startHeight: inputRef.current.offsetHeight };
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          setHeight(clampComposerHeight(drag.current.startHeight + drag.current.startY - e.clientY, window.innerHeight));
        }}
        onPointerUp={() => {
          if (!drag.current) return;
          drag.current = null;
          setHeight((h) => {
            saveComposerHeight(h);
            return h;
          });
        }}
        onDoubleClick={() => {
          setHeight(null);
          saveComposerHeight(null);
        }}
      />
      <button type="button" className="composer-attach" title="Attach images, PDFs, or videos (or paste or drop them)" aria-label="Attach files" onClick={() => fileRef.current?.click()}>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M21 11.5l-8.6 8.6a5.5 5.5 0 01-7.8-7.8l8.6-8.6a3.7 3.7 0 015.2 5.2l-8.6 8.6a1.8 1.8 0 01-2.6-2.6l7.9-7.9"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp,application/pdf,video/mp4,video/quicktime,video/x-m4v,video/webm,.pdf,.mp4,.mov,.m4v,.webm"
        multiple
        hidden
        onChange={(e) => {
          onAttach([...(e.target.files ?? [])]);
          e.target.value = '';
        }}
      />
      <textarea
        ref={inputRef}
        className="composer-input"
        rows={1}
        style={height === null ? undefined : { height, maxHeight: `${COMPOSER_MAX_SHARE * 100}vh` }}
        placeholder="Type a message... (Shift+Enter for a new line)"
        value={text}
        onChange={(e) => update(e.target.value)}
        onKeyDown={handleKeyDown}
        onPaste={(e) => {
          const files = [...e.clipboardData.files].filter(looksAttachable);
          if (!files.length) return;
          e.preventDefault();
          onAttach(files);
        }}
      />
      <button type="submit" className="composer-send">
        Send
      </button>
    </form>
  );
}

interface ThreadTitleProps {
  thread: Thread;
  onRename: (threadId: string, title: string) => void;
}

function ThreadTitle({ thread, onRename }: ThreadTitleProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef(false);
  const editing = draft !== null;

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  if (draft === null) {
    return (
      <h2 className="thread-title" title="Click to rename" onClick={() => setDraft(thread.title)}>
        {thread.title}
        <span className="thread-title-pencil" aria-hidden="true">
          ✎
        </span>
      </h2>
    );
  }

  const finish = () => {
    const next = draft.trim();
    if (!cancelRef.current && next && next !== thread.title) onRename(thread.id, next);
    cancelRef.current = false;
    setDraft(null);
  };

  return (
    <input
      ref={inputRef}
      className="thread-title-input"
      value={draft}
      aria-label="Thread name"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={finish}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur();
        if (e.key === 'Escape') {
          cancelRef.current = true;
          e.currentTarget.blur();
        }
      }}
    />
  );
}

interface MessageItemProps {
  message: Message;
  onAnswer: (messageId: string, picks: string[], other?: string) => void;
  onRetry: (messageId: string) => void;
  /** On the thread's newest held message only. */
  holdControls?: { onUnsend: (messageId: string) => void; getHoldEnd: (threadId: string) => number | undefined };
  /** Manually flagged, or by the automatic rules. */
  notAddressed: boolean;
  onSetNotAddressed: (messageId: string, flagged: boolean) => void;
  onAnswerQuestions: (messageId: string, answers: KeyedAnswer[]) => void;
  onDraftAction: (messageId: string, key: string, action: DraftAction) => void;
  onDraftEdit: (messageId: string, key: string, text: string) => void;
  onShareDraftEdit: (messageId: string, key: string, text: string, comment: string) => void;
  threadMessages: Message[];
  forkMessages?: ForkedMessage[];
  /** See questionCardShown. */
  showQuestions: boolean;
  onDiffFallback: (threadId: string, text: string) => void;
  onOpenMarkdown: (doc: MarkdownDoc) => void;
  onReply: (message: Message) => void;
  onBro: (message: Message) => void;
  onJumpTo: (messageId: string) => void;
  onFork: (messageId: string) => void;
  forkMenuLabel: string;
  onAddTodo: (message: Message) => void;
  showDelivered: boolean;
}

interface ForkedMessageItemProps {
  message: ForkedMessage;
  threadId: string;
  onDiffFallback: (threadId: string, text: string) => void;
  onOpenMarkdown: (doc: MarkdownDoc) => void;
}

/** Read-only: the history a fork was made with. Its links still open, but it has no actions. */
const ForkedMessageItem = memo(function ForkedMessageItem({ message, threadId, onDiffFallback, onOpenMarkdown }: ForkedMessageItemProps) {
  const isBot = message.author === 'bot';
  const sentDraft = isBot ? null : parseSentSlackDraft(message.text);
  return (
    <div className={`message ${isBot ? 'bot' : 'me'} forked`}>
      <div className="message-header">
        <span className="message-author">{isBot ? message.from || 'Bot' : 'Me'}</span>
        <span className="message-time">{formatMessageTime(message.createdAt)}</span>
      </div>
      {sentDraft ? <SentSlackDraft {...sentDraft} /> : <MessageText text={message.text} threadId={threadId} onDiffFallback={onDiffFallback} onOpenMarkdown={onOpenMarkdown} />}
    </div>
  );
});

// Memoized: typing, scrolling and other threads' updates must not re-parse every message's markdown.
const MessageItem = memo(function MessageItem({ message, showDelivered, onAnswer, onRetry, holdControls, notAddressed: flagged, onSetNotAddressed, onAnswerQuestions, onDraftAction, onDraftEdit, onShareDraftEdit, threadMessages, forkMessages, showQuestions, onDiffFallback, onOpenMarkdown, onReply, onBro, onJumpTo, onFork, forkMenuLabel, onAddTodo }: MessageItemProps) {
  const [menu, setMenu] = useState<{ at: MenuPosition; copy: MenuItem[] } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const isBot = message.author === 'bot';
  const toggleFlag = () => onSetNotAddressed(message.id, !flagged);
  const flagLabel = flagged ? 'Mark addressed' : 'Mark not addressed';
  const menuItems = [
    { label: 'Reply', onSelect: () => onReply(message) },
    { label: 'bro', onSelect: () => onBro(message) },
    ...(isBot ? [{ label: flagLabel, onSelect: toggleFlag }] : []),
    { label: forkMenuLabel, onSelect: () => onFork(message.id) },
    { label: 'Add to to-dos', onSelect: () => onAddTodo(message) },
  ];
  const isDecision = message.kind === 'decision';
  const { drafts, rest } = useMemo(() => (isBot ? parseDrafts(message.text) : { drafts: [], rest: message.text }), [isBot, message.text]);
  const sentDraft = useMemo(() => (isBot ? null : parseSentSlackDraft(message.text)), [isBot, message.text]);
  const isFyi = message.kind === 'fyi';
  const isAnswered = !decisionOpen(message);
  const isRead = message.status.type === 'fyi' && message.status.read;
  const showDecisionBadge = isDecision && !isAnswered;
  const choice = message.status.type === 'decision' ? message.status.choice : undefined;
  const choices = message.status.type === 'decision' ? message.status.choices : undefined;
  const [picked, setPicked] = useState<string[]>([]);
  const otherDraftId = `${message.id}:other`;
  const [other, setOtherText] = useState(() => questionDraft(otherDraftId).text ?? '');
  const setOther = (text: string) => {
    setQuestionDraft(otherDraftId, { text });
    setOtherText(text);
  };
  // However it was answered (an option, the multi-pick send, Other), the Other draft is done with.
  useEffect(() => {
    if (isAnswered && questionDraft(otherDraftId).text) clearQuestionDrafts([otherDraftId]);
  }, [isAnswered, otherDraftId]);
  const otherAnswer = message.status.type === 'decision' ? message.status.other : undefined;
  const sendOther = () => {
    if (!isAnswered && other.trim()) onAnswer(message.id, [], other.trim());
  };
  const isChosen = (option: string) => (isAnswered ? choice === option || !!choices?.includes(option) : picked.includes(option));
  const handleOption = (option: string) => {
    if (isAnswered) return;
    if (!message.multi) return onAnswer(message.id, [option]);
    setPicked((prev) => (prev.includes(option) ? prev.filter((p) => p !== option) : [...prev, option]));
  };

  return (
    <div
      className={`message ${isBot ? 'bot' : 'me'}${flagged ? ' not-addressed' : ''}${message.delivery === 'failed' ? ' not-sent' : ''}`}
      data-message-id={message.id}
      onContextMenu={(e) => {
        const copy = copyItems(e);
        setMenu({ at: menuPosition(e, copy.length + menuItems.length), copy });
      }}
    >
      <div className="message-header">
        <span className="message-author">{isBot ? message.from || 'Bot' : 'Me'}</span>
        {flagged && !showDecisionBadge && <span className="not-addressed-pill">Not addressed</span>}
        {showDecisionBadge && <span className="message-kind-badge decision">Decision</span>}
        {isFyi && !isRead && <span className="message-kind-badge fyi">FYI</span>}
        <span className="message-time">{formatMessageTime(message.createdAt)}</span>
        <button type="button" className="reply-btn" onClick={() => onReply(message)}>
          Reply
        </button>
        {isBot && (
          <button type="button" className="reply-btn flag-btn" onClick={toggleFlag}>
            {flagLabel}
          </button>
        )}
        <button type="button" className="reply-btn todo-btn" title={`Add to to-dos (${MOD_SHIFT}T)`} onClick={() => onAddTodo(message)}>
          To-do
        </button>
      </div>
      {menu && <ContextMenu at={menu.at} onClose={closeMenu} items={[...menu.copy, ...menuItems]} />}
      {message.replyTo && (
        <button type="button" className="message-quote" title="Show the original message" onClick={() => onJumpTo(message.replyTo!.id)}>
          <span className="message-quote-from">{message.replyTo.from}</span>
          <span className="message-quote-text">{previewLines(message.replyTo.text, 3).join('\n')}</span>
        </button>
      )}
      {sentDraft ? (
        <SentSlackDraft {...sentDraft} />
      ) : (
        (rest || !!message.attachments?.length) && (
          <MessageText text={rest} threadId={message.threadId} onDiffFallback={onDiffFallback} onOpenMarkdown={onOpenMarkdown}>
            {!!message.attachments?.length && <MessageImages images={message.attachments} />}
          </MessageText>
        )
      )}
      {drafts.map((d) => (
        <DraftCard
          key={d.key}
          draft={d}
          done={message.draftActions?.[d.key]}
          edit={message.draftEdits?.[d.key]}
          onAct={(action) => onDraftAction(message.id, d.key, action)}
          onEdit={(text) => onDraftEdit(message.id, d.key, text)}
          onShare={(text, comment) => onShareDraftEdit(message.id, d.key, text, comment)}
          threadUrl={resolveDraftThreadUrl(d, [...(forkMessages ?? []), ...threadMessages])}
        />
      ))}
      {isBot && !isDecision && showQuestions && <QuestionCard message={message} onSend={onAnswerQuestions} />}
      {message.delivery === 'held' && holdControls && (
        <div className="delivery held-controls">
          <button type="button" className="diff-chip" onClick={() => holdControls.onUnsend(message.id)}>
            Unsend
          </button>
          <HoldCountdown end={() => holdControls.getHoldEnd(message.threadId)} />
          <button type="button" className="retry-btn" title="Skip the wait" onClick={() => onRetry(message.id)}>
            Send now
          </button>
        </div>
      )}
      {message.delivery === 'sending' && <div className="delivery">Sending…</div>}
      {showDelivered && <div className="delivery">Delivered</div>}
      {message.delivery === 'failed' && (
        <div className="delivery failed">
          Not sent ·{' '}
          <button className="retry-btn" onClick={() => onRetry(message.id)}>
            Retry
          </button>
          {' · '}
          <button className="retry-btn" title="Copy the message text" onClick={() => void window.grok?.copyText(message.text)}>
            Copy
          </button>
        </div>
      )}
      {isDecision && message.options && (
        <div className="message-options">
          {message.options.map((option, i) => (
            <button
              key={i}
              className={`option-btn ${isChosen(option) ? 'option-chosen' : isAnswered ? 'option-disabled' : ''}`}
              onClick={() => handleOption(option)}
              disabled={isAnswered}
              aria-pressed={message.multi && !isAnswered ? isChosen(option) : undefined}
            >
              <span className="option-letter" aria-hidden="true">
                {optionLetter(i)}
              </span>
              <span>
                {isChosen(option) && '✓ '}
                {option}
              </span>
            </button>
          ))}
          {message.multi && !isAnswered && (
            <button
              className="options-send-btn"
              disabled={picked.length === 0}
              onClick={() => onAnswer(message.id, picked)}
            >
              Send{picked.length > 0 ? ` (${picked.length})` : ''}
            </button>
          )}
          {!isAnswered && (
            <div className="decision-other">
              <textarea
                rows={1}
                className="decision-other-input"
                aria-label="Other answer"
                placeholder="Other… (Shift+Enter for a new line)"
                value={other}
                onChange={(e) => setOther(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    sendOther();
                  }
                }}
              />
              <button type="button" className="decision-other-send" disabled={!other.trim()} onClick={sendOther}>
                Send
              </button>
            </div>
          )}
          {isAnswered && otherAnswer && <div className="decision-other-answer">✓ Other: {otherAnswer}</div>}
          {isAnswered && !choice && !choices && !otherAnswer && (
            <div className="answered-in-reply">{message.status.type === 'decision' && message.status.answered ? 'Answered in reply' : 'Marked addressed'}</div>
          )}
        </div>
      )}
    </div>
  );
});

function HoldCountdown({ end }: { end: () => number | undefined }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);
  const at = end();
  return <span className="hold-countdown">{at === undefined ? 'Sending…' : `Sending in ${Math.max(0, Math.ceil((at - now) / 1000))}s`}</span>;
}
