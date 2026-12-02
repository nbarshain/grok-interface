import { useState } from 'react';
import type { Message } from '../data/types';

interface ThreadViewProps {
  messages: Message[];
  onSendMessage: (text: string) => void;
  onAnswerDecision: (messageId: string, answer: string) => void;
  onRetry: (messageId: string) => void;
}

export function ThreadView({ messages, onSendMessage, onAnswerDecision, onRetry }: ThreadViewProps) {
  const [input, setInput] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (input.trim()) {
      onSendMessage(input);
      setInput('');
    }
  };

  const hasMessages = messages.length > 0;

  return (
    <div className="thread-view">
      <div className="messages">
        {hasMessages ? (
          messages.map((msg) => (
            <MessageItem key={msg.id} message={msg} onAnswer={onAnswerDecision} onRetry={onRetry} />
          ))
        ) : (
          <div className="empty-state">
            <p>Start a new conversation by typing a message below</p>
          </div>
        )}
      </div>
      <form className="composer" onSubmit={handleSubmit}>
        <input
          type="text"
          className="composer-input"
          placeholder="Type a message..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          autoFocus
        />
        <button type="submit" className="composer-send">
          Send
        </button>
      </form>
    </div>
  );
}

interface MessageItemProps {
  message: Message;
  onAnswer: (messageId: string, answer: string) => void;
  onRetry: (messageId: string) => void;
}

function MessageItem({ message, onAnswer, onRetry }: MessageItemProps) {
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
      <div className="message-text">{message.text}</div>
      {message.delivery === 'sending' && <div className="delivery">Sending…</div>}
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
              {choice === option && '✓ '}
              {option}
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
