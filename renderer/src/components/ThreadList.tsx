import { useEffect, useState } from 'react';
import type { Thread } from '../data/types';
import { formatThreadTime } from '../data/formatThreadTime';

const TIME_REFRESH_MS = 30_000;

interface ThreadListProps {
  threads: Thread[];
  selectedThreadId: string | null;
  onSelectThread: (id: string) => void;
  onNewThread: () => void;
  onDeleteThread: (id: string) => void;
  onOpenSettings?: () => void;
  getDecisionCount: (threadId: string) => number;
  isEmpty: (threadId: string) => boolean;
  getLastMessageAt: (threadId: string) => number | undefined;
  isWaiting: (threadId: string) => boolean;
  hasDraft: (threadId: string) => boolean;
  totalDecisions: number;
}

/** Sidebar order: threads with open decisions first, then newest first. */
export function orderThreads(threads: Thread[], getDecisionCount: (threadId: string) => number): Thread[] {
  const sorted = [...threads].sort((a, b) => {
    const aCount = getDecisionCount(a.id);
    const bCount = getDecisionCount(b.id);
    if (aCount !== bCount) return bCount - aCount;
    return b.createdAt - a.createdAt;
  });
  return [
    ...sorted.filter((t) => getDecisionCount(t.id) > 0),
    ...sorted.filter((t) => getDecisionCount(t.id) === 0),
  ];
}

export function ThreadList({
  threads,
  selectedThreadId,
  onSelectThread,
  onNewThread,
  onDeleteThread,
  onOpenSettings,
  getDecisionCount,
  isEmpty,
  getLastMessageAt,
  isWaiting,
  hasDraft,
  totalDecisions,
}: ThreadListProps) {
  // The timer only forces a re-render; reading the clock per render keeps labels exact when data changes.
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), TIME_REFRESH_MS);
    return () => clearInterval(timer);
  }, []);
  const now = Date.now();

  const ordered = orderThreads(threads, getDecisionCount);
  const threadsWithDecisions = ordered.filter((t) => getDecisionCount(t.id) > 0);
  const threadsWithoutDecisions = ordered.filter((t) => getDecisionCount(t.id) === 0);

  const renderItem = (thread: Thread) => (
    <ThreadItem
      key={thread.id}
      thread={thread}
      isSelected={thread.id === selectedThreadId}
      onSelect={onSelectThread}
      onDelete={isEmpty(thread.id) ? onDeleteThread : undefined}
      decisionCount={getDecisionCount(thread.id)}
      lastMessageAt={getLastMessageAt(thread.id)}
      waiting={isWaiting(thread.id)}
      draft={hasDraft(thread.id)}
      now={now}
    />
  );

  return (
    <div className="thread-list">
      <div className="thread-list-header">
        <h2>Conversations</h2>
        <div className="thread-list-header-right">
          <div className="decision-badge">{totalDecisions} open</div>
          {onOpenSettings && (
            <button className="settings-btn" onClick={onOpenSettings} title="Settings" aria-label="Settings">
              ⚙
            </button>
          )}
        </div>
      </div>
      <button className="new-thread-btn" onClick={onNewThread}>
        + New discussion
      </button>
      <div className="thread-items">
        {threadsWithDecisions.length > 0 && (
          <div className="thread-group">
            <div className="thread-group-title">Open decisions</div>
            {threadsWithDecisions.map(renderItem)}
          </div>
        )}
        {threadsWithoutDecisions.length > 0 && threadsWithDecisions.length > 0 && (
          <div className="thread-group">
            <div className="thread-group-title">Other threads</div>
            {threadsWithoutDecisions.map(renderItem)}
          </div>
        )}
        {threadsWithDecisions.length === 0 && threadsWithoutDecisions.map(renderItem)}
      </div>
    </div>
  );
}

interface ThreadItemProps {
  thread: Thread;
  isSelected: boolean;
  onSelect: (id: string) => void;
  onDelete?: (id: string) => void;
  decisionCount: number;
  lastMessageAt?: number;
  waiting: boolean;
  draft: boolean;
  now: number;
}

function ThreadItem({ thread, isSelected, onSelect, onDelete, decisionCount, lastMessageAt, waiting, draft, now }: ThreadItemProps) {
  return (
    <div className="thread-row">
      <button
        className={`thread-item ${isSelected ? 'selected' : ''}`}
        onClick={() => onSelect(thread.id)}
      >
        <div className="thread-item-title">{thread.title}</div>
        {draft && <span className="thread-item-draft">Draft</span>}
        {waiting && (
          <span className="thread-item-waiting" title="Waiting for reply" aria-label="Waiting for reply">
            <svg width="10" height="12" viewBox="0 0 10 12" aria-hidden="true">
              <path
                d="M1 1h8M1 11h8M2 1c0 3 3 3.5 3 5S2 8 2 11M8 1c0 3-3 3.5-3 5s3 2 3 5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.2"
                strokeLinecap="round"
              />
            </svg>
          </span>
        )}
        {lastMessageAt !== undefined && (
          <time className="thread-item-time" dateTime={new Date(lastMessageAt).toISOString()}>
            {formatThreadTime(lastMessageAt, now)}
          </time>
        )}
        {decisionCount > 0 && <div className="thread-item-badge">{decisionCount}</div>}
      </button>
      {onDelete && (
        <button
          className="thread-row-delete"
          title="Delete empty discussion"
          aria-label={`Delete ${thread.title}`}
          onClick={() => onDelete(thread.id)}
        >
          ×
        </button>
      )}
    </div>
  );
}
