import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Message, Thread } from '../data/types';
import { MessageText } from './MessageText';
import { formatClock } from '../data/formatThreadTime';
import { optionLetter } from '../data/decisions';
import { listContinuation } from '../data/listContinuation';

const NEAR_BOTTOM_PX = 80;

interface ThreadViewProps {
  thread: Thread | null;
  messages: Message[];
  onRenameThread: (threadId: string, title: string) => void;
  onDeleteThread: (threadId: string) => void;
  onSendMessage: (text: string) => void;
  draft: string;
  onDraftChange: (text: string) => void;
  onAnswerDecision: (messageId: string, picks: string[]) => void;
  onRetry: (messageId: string) => void;
  onDiffFallback: (threadId: string, text: string) => void;
  /** Noah clicked or tabbed into the open thread. */
  onActivate: () => void;
}

export function ThreadView({
  thread,
  messages,
  onRenameThread,
  onDeleteThread,
  onSendMessage,
  draft: input,
  onDraftChange: setInput,
  onAnswerDecision,
  onRetry,
  onDiffFallback,
  onActivate,
}: ThreadViewProps) {
  const threadId = thread?.id ?? null;
  const listRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);
  const forceScrollRef = useRef(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [showJump, setShowJump] = useState(false);
  const [unseen, setUnseen] = useState(false);
  const seenCountRef = useRef(messages.length);

  const scrollToBottom = () => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  };

  // ThreadView stays mounted across thread switches, so autoFocus alone would only fire once,
  // and the clicked sidebar button would keep focus.
  useLayoutEffect(() => {
    scrollToBottom();
    nearBottomRef.current = true;
    setShowJump(false);
    setUnseen(false);
    seenCountRef.current = messages.length;
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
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
    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight <= NEAR_BOTTOM_PX;
    nearBottomRef.current = nearBottom;
    setShowJump(!nearBottom);
    if (nearBottom) setUnseen(false);
  };

  const jumpToLatest = () => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });

  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
  }, [input]);

  const send = () => {
    if (input.trim()) {
      forceScrollRef.current = true;
      onSendMessage(input);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    send();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    if (!e.shiftKey) {
      e.preventDefault();
      send();
      return;
    }
    const el = e.currentTarget;
    if (el.selectionStart !== el.selectionEnd) return;
    const edit = listContinuation(el.value, el.selectionStart);
    if (edit.kind === 'plain') return;
    e.preventDefault();
    el.setSelectionRange(edit.start, edit.end);
    // execCommand keeps the edit on the native undo stack; setRangeText is the fallback.
    const applied = edit.insert
      ? document.execCommand('insertText', false, edit.insert)
      : document.execCommand('delete');
    if (!applied) {
      el.setRangeText(edit.insert, edit.start, edit.end, 'end');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    el.setSelectionRange(edit.cursor, edit.cursor);
  };

  const handleAnswer = (messageId: string, picks: string[]) => {
    forceScrollRef.current = true;
    onAnswerDecision(messageId, picks);
  };

  const hasMessages = messages.length > 0;
  const latestDeliveredId = messages.filter((m) => m.author === 'me' && m.delivery === 'sent').pop()?.id;

  return (
    <div className="thread-view" onMouseDown={onActivate} onFocus={onActivate}>
      {thread && (
        <div className="thread-header">
          <ThreadTitle key={thread.id} thread={thread} onRename={onRenameThread} />
          {!hasMessages && (
            <button className="thread-delete-btn" onClick={() => onDeleteThread(thread.id)}>
              Delete
            </button>
          )}
        </div>
      )}
      <div className="messages-wrap">
        <div className="messages" ref={listRef} onScroll={handleScroll}>
          {hasMessages ? (
            messages.map((msg) => (
              <MessageItem
                key={msg.id}
                message={msg}
                showDelivered={msg.id === latestDeliveredId}
                onAnswer={handleAnswer}
                onRetry={onRetry}
                onDiffFallback={onDiffFallback}
              />
            ))
          ) : (
            <div className="empty-state">
              <p>Start a new conversation by typing a message below</p>
            </div>
          )}
        </div>
        {showJump && (
          <button className="jump-latest-btn" onClick={jumpToLatest} title="Jump to latest" aria-label="Jump to latest">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <path d="M7 2.5v9M3 7.5l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {unseen && <span className="jump-latest-dot" aria-label="New messages" />}
          </button>
        )}
      </div>
      <form className="composer" onSubmit={handleSubmit}>
        <textarea
          ref={inputRef}
          className="composer-input"
          rows={1}
          placeholder="Type a message... (Shift+Enter for a new line)"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        <button type="submit" className="composer-send">
          Send
        </button>
      </form>
    </div>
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
  onAnswer: (messageId: string, picks: string[]) => void;
  onRetry: (messageId: string) => void;
  onDiffFallback: (threadId: string, text: string) => void;
  showDelivered: boolean;
}

function MessageItem({ message, showDelivered, onAnswer, onRetry, onDiffFallback }: MessageItemProps) {
  const isBot = message.author === 'bot';
  const isDecision = message.kind === 'decision';
  const isFyi = message.kind === 'fyi';
  const isAnswered =
    message.status.type === 'decision' && message.status.answered;
  const isRead = message.status.type === 'fyi' && message.status.read;
  const choice = message.status.type === 'decision' ? message.status.choice : undefined;
  const choices = message.status.type === 'decision' ? message.status.choices : undefined;
  const [picked, setPicked] = useState<string[]>([]);
  const isChosen = (option: string) => (isAnswered ? choice === option || !!choices?.includes(option) : picked.includes(option));
  const handleOption = (option: string) => {
    if (isAnswered) return;
    if (!message.multi) return onAnswer(message.id, [option]);
    setPicked((prev) => (prev.includes(option) ? prev.filter((p) => p !== option) : [...prev, option]));
  };

  return (
    <div className={`message ${isBot ? 'bot' : 'me'}`}>
      <div className="message-header">
        <span className="message-author">{isBot ? message.from || 'Bot' : 'Me'}</span>
        {isDecision && !isAnswered && <span className="message-kind-badge decision">Decision</span>}
        {isFyi && !isRead && <span className="message-kind-badge fyi">FYI</span>}
        <span className="message-time">{formatTime(message.createdAt)}</span>
      </div>
      <MessageText text={message.text} threadId={message.threadId} onDiffFallback={onDiffFallback} />
      {message.delivery === 'sending' && <div className="delivery">Sending…</div>}
      {showDelivered && <div className="delivery">Delivered</div>}
      {message.delivery === 'failed' && (
        <div className="delivery failed">
          Not sent ·{' '}
          <button className="retry-btn" onClick={() => onRetry(message.id)}>
            Retry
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
          {isAnswered && !choice && !choices && (
            <div className="answered-in-reply">Answered in reply</div>
          )}
        </div>
      )}
    </div>
  );
}

function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  if (date.toDateString() === new Date().toDateString()) return formatClock(date);
  return `${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${formatClock(date)}`;
}
