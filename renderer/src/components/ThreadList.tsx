import type { Thread } from '../data/types';

interface ThreadListProps {
  threads: Thread[];
  selectedThreadId: string | null;
  onSelectThread: (id: string) => void;
  onNewThread: () => void;
  onOpenSettings?: () => void;
  getDecisionCount: (threadId: string) => number;
  totalDecisions: number;
}

export function ThreadList({
  threads,
  selectedThreadId,
  onSelectThread,
  onNewThread,
  onOpenSettings,
  getDecisionCount,
  totalDecisions,
}: ThreadListProps) {
  const sortedThreads = [...threads].sort((a, b) => {
    const aCount = getDecisionCount(a.id);
    const bCount = getDecisionCount(b.id);
    if (aCount !== bCount) return bCount - aCount;
    return b.createdAt - a.createdAt;
  });

  const threadsWithDecisions = sortedThreads.filter((t) => getDecisionCount(t.id) > 0);
  const threadsWithoutDecisions = sortedThreads.filter((t) => getDecisionCount(t.id) === 0);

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
            {threadsWithDecisions.map((thread) => (
              <ThreadItem
                key={thread.id}
                thread={thread}
                isSelected={thread.id === selectedThreadId}
                onSelect={onSelectThread}
                decisionCount={getDecisionCount(thread.id)}
              />
            ))}
          </div>
        )}
        {threadsWithoutDecisions.length > 0 && threadsWithDecisions.length > 0 && (
          <div className="thread-group">
            <div className="thread-group-title">Other threads</div>
            {threadsWithoutDecisions.map((thread) => (
              <ThreadItem
                key={thread.id}
                thread={thread}
                isSelected={thread.id === selectedThreadId}
                onSelect={onSelectThread}
                decisionCount={0}
              />
            ))}
          </div>
        )}
        {threadsWithDecisions.length === 0 &&
          threadsWithoutDecisions.map((thread) => (
            <ThreadItem
              key={thread.id}
              thread={thread}
              isSelected={thread.id === selectedThreadId}
              onSelect={onSelectThread}
              decisionCount={0}
            />
          ))}
      </div>
    </div>
  );
}

interface ThreadItemProps {
  thread: Thread;
  isSelected: boolean;
  onSelect: (id: string) => void;
  decisionCount: number;
}

function ThreadItem({ thread, isSelected, onSelect, decisionCount }: ThreadItemProps) {
  return (
    <button
      className={`thread-item ${isSelected ? 'selected' : ''}`}
      onClick={() => onSelect(thread.id)}
    >
      <div className="thread-item-title">{thread.title}</div>
      {decisionCount > 0 && <div className="thread-item-badge">{decisionCount}</div>}
    </button>
  );
}
