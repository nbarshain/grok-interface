import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Message, Thread } from '../data/types';
import { MessageText } from './MessageText';

const NEAR_BOTTOM_PX = 80;

interface ThreadViewProps {
  thread: Thread | null;
  messages: Message[];
  onRenameThread: (threadId: string, title: string) => void;
  onDeleteThread: (threadId: string) => void;
  onSendMessage: (text: string) => void;
  onAnswerDecision: (messageId: string, answer: string) => void;
  onRetry: (messageId: string) => void;
}

export function ThreadView({
  thread,
  messages,
  onRenameThread,
  onDeleteThread,
  onSendMessage,
  onAnswerDecision,
  onRetry,
}: ThreadViewProps) {
  const threadId = thread?.id ?? null;
  const [input, setInput] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);
  const forceScrollRef = useRef(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const scrollToBottom = () => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  };

  // ThreadView stays mounted across thread switches, so autoFocus alone would only fire once,
  // and the clicked sidebar button would keep focus.
  useLayoutEffect(() => {
    scrollToBottom();
    inputRef.current?.focus();
  }, [threadId]);

  // Sending always scrolls; incoming messages only follow if he was already at the bottom.
  useLayoutEffect(() => {
    if (forceScrollRef.current || nearBottomRef.current) scrollToBottom();
    forceScrollRef.current = false;
  }, [messages]);

  const handleScroll = () => {
    const list = listRef.current;
    if (!list) return;
    nearBottomRef.current = list.scrollHeight - list.scrollTop - list.clientHeight < NEAR_BOTTOM_PX;
  };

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
      setInput('');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    send();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  const handleAnswer = (messageId: string, answer: string) => {
    forceScrollRef.current = true;
    onAnswerDecision(messageId, answer);
  };

  const hasMessages = messages.length > 0;
  const latestDeliveredId = messages.filter((m) => m.author === 'me' && m.delivery === 'sent').pop()?.id;

  return (
    <div className="thread-view">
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
      <div className="messages" ref={listRef} onScroll={handleScroll}>
        {hasMessages ? (
          messages.map((msg) => (
            <MessageItem
              key={msg.id}
              message={msg}
              showDelivered={msg.id === latestDeliveredId}
              onAnswer={handleAnswer}
              onRetry={onRetry}
            />
          ))
        ) : (
          <div className="empty-state">
            <p>Start a new conversation by typing a message below</p>
          </div>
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
  onAnswer: (messageId: string, answer: string) => void;
  onRetry: (messageId: string) => void;
  showDelivered: boolean;
}

function MessageItem({ message, showDelivered, onAnswer, onRetry }: MessageItemProps) {
  const isBot = message.author === 'bot';
  const isDecision = message.kind === 'decision';
  const isFyi = message.kind === 'fyi';
  const isAnswered =
    message.status.type === 'decision' && message.status.answered;
  const isRead = message.status.type === 'fyi' && message.status.read;
  const choice = message.status.type === 'decision' ? message.status.choice : undefined;

  return (
    <div className={`message ${isBot ? 'bot' : 'me'}`}>
      <div className="message-header">
        <span className="message-author">{isBot ? message.from || 'Bot' : 'Me'}</span>
        {isDecision && !isAnswered && <span className="message-kind-badge decision">Decision</span>}
        {isFyi && !isRead && <span className="message-kind-badge fyi">FYI</span>}
        <span className="message-time">{formatTime(message.createdAt)}</span>
      </div>
      <MessageText text={message.text} />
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
              className={`option-btn ${
                isAnswered
                  ? choice === option
                    ? 'option-chosen'
                    : 'option-disabled'
                  : ''
              }`}
              onClick={() => !isAnswered && onAnswer(message.id, option)}
              disabled={isAnswered}
            >
              <span className="option-letter" aria-hidden="true">
                {String.fromCharCode(65 + i)}
              </span>
              <span>
                {choice === option && '✓ '}
                {option}
              </span>
            </button>
          ))}
          {isAnswered && !choice && (
            <div className="answered-in-reply">Answered in reply</div>
          )}
        </div>
      )}
    </div>
  );
}

function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();

  if (isToday) {
    return date.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  }

  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}
