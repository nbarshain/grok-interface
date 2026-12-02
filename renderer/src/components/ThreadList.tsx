import { useEffect, useState } from 'react';
import type { Thread, ThreadActivity } from '../data/types';
import { formatThreadTime } from '../data/formatThreadTime';

const TIME_REFRESH_MS = 30_000;

const ACTIVITY_ICONS: Record<ThreadActivity, { label: string; path: string }> = {
  waiting: { label: 'Waiting for reply', path: 'M2 1h8M2 11h8M3 1c0 3 3 3.5 3 5S3 8 3 11M9 1c0 3-3 3.5-3 5s3 2 3 5' },
  building: { label: 'Building', path: 'M5.2 3.6l2.6-2.6 3.2 3.2-2.6 2.6zM6.5 4.9L1.5 9.9l.6.6 5-5' },
  researching: { label: 'Researching', path: 'M8.5 5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0zM7.5 7.5L11 11' },
};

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
  getActivity: (threadId: string) => ThreadActivity | undefined;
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
  getActivity,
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
      activity={getActivity(thread.id)}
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
  activity?: ThreadActivity;
  draft: boolean;
  now: number;
}

function ThreadItem({ thread, isSelected, onSelect, onDelete, decisionCount, lastMessageAt, activity, draft, now }: ThreadItemProps) {
  return (
    <div className="thread-row">
      <button
        className={`thread-item ${isSelected ? 'selected' : ''}`}
        onClick={() => onSelect(thread.id)}
      >
        <div className="thread-item-title">{thread.title}</div>
        {draft && <span className="thread-item-draft">Draft</span>}
        {activity && (
          <span
            className="thread-item-activity"
            data-activity={activity}
            title={ACTIVITY_ICONS[activity].label}
            aria-label={ACTIVITY_ICONS[activity].label}
          >
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path
                d={ACTIVITY_ICONS[activity].path}
                fill="none"
                stroke="currentColor"
                strokeWidth="1.2"
                strokeLinecap="round"
                strokeLinejoin="round"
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
