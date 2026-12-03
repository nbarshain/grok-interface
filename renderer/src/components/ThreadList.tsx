import { useEffect, useState, type MouseEvent } from 'react';
import type { Thread, ThreadActivity } from '../data/types';
import { formatThreadTime } from '../data/formatThreadTime';
import { AppearanceButton } from './AppearanceButton';

const TIME_REFRESH_MS = 30_000;

const ACTIVITY_ICONS: Record<ThreadActivity, { label: string; path: string }> = {
  waiting: { label: 'Waiting for reply', path: 'M2 1h8M2 11h8M3 1c0 3 3 3.5 3 5S3 8 3 11M9 1c0 3-3 3.5-3 5s3 2 3 5' },
  // Wrench (head top-right) crossed with a screwdriver (square handle top-left).
  building: {
    label: 'Building',
    path: 'M7.35 3.15a.5.5 0 0 0 0 .7l.8.8a.5.5 0 0 0 .7 0l1.885-1.885a3 3 0 0 1-3.97 3.97l-3.455 3.455a1.06 1.06 0 0 1-1.5-1.5l3.455-3.455a3 3 0 0 1 3.97-3.97l-1.88 1.88zM1.2 2.6l1.4-1.4 1.9 1.9-1.4 1.4zM3.8 3.8L10.6 10.6',
  },
  // Open book with a magnifier over its lower right; book lines stop short of the lens so it stays legible.
  researching: {
    label: 'Researching',
    path: 'M5.2 2.4C4 1.6 2.6 1.4.8 1.6v6.2c1.6-.2 3.1 0 4.4.8M5.2 2.4v4M5.2 2.4C6.4 1.6 7.8 1.4 9.6 1.6v2.6M10.2 7.4a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 0 1 4.8 0zM9.6 9.2l1.8 1.8',
  },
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
  isUnread: (threadId: string) => boolean;
  onSetUnread: (threadId: string, unread: boolean) => void;
  totalDecisions: number;
}

const MENU_WIDTH = 170;
const MENU_HEIGHT = 40;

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
  isUnread,
  onSetUnread,
  totalDecisions,
}: ThreadListProps) {
  const [menu, setMenu] = useState<{ threadId: string; x: number; y: number } | null>(null);
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
    };
  }, [menu]);

  const openMenu = (threadId: string, e: MouseEvent) => {
    e.preventDefault();
    setMenu({
      threadId,
      x: Math.min(e.clientX, window.innerWidth - MENU_WIDTH - 4),
      y: Math.min(e.clientY, window.innerHeight - MENU_HEIGHT - 4),
    });
  };
  const menuUnread = menu ? isUnread(menu.threadId) : false;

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
      unread={isUnread(thread.id)}
      onContextMenu={openMenu}
      now={now}
    />
  );

  return (
    <div className="thread-list">
      <div className="thread-list-header">
        <h2>Conversations</h2>
        <div className="thread-list-header-right">
          <div className="decision-badge">{totalDecisions} open</div>
          <AppearanceButton />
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
            <div className="thread-group-title">Needs attention</div>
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
      {menu && (
        <div className="context-menu-backdrop" onMouseDown={() => setMenu(null)} onContextMenu={(e) => { e.preventDefault(); setMenu(null); }}>
          <div
            className="context-menu"
            role="menu"
            style={{ left: menu.x, top: menu.y, minWidth: MENU_WIDTH }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              role="menuitem"
              className="context-menu-item"
              autoFocus
              onClick={() => {
                onSetUnread(menu.threadId, !menuUnread);
                setMenu(null);
              }}
            >
              {menuUnread ? 'Mark as read' : 'Mark as unread'}
            </button>
          </div>
        </div>
      )}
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
  unread: boolean;
  onContextMenu: (threadId: string, e: MouseEvent) => void;
  now: number;
}

function ThreadItem({
  thread,
  isSelected,
  onSelect,
  onDelete,
  decisionCount,
  lastMessageAt,
  activity,
  draft,
  unread,
  onContextMenu,
  now,
}: ThreadItemProps) {
  return (
    <div className="thread-row" onContextMenu={(e) => onContextMenu(thread.id, e)}>
      <button
        className={`thread-item ${isSelected ? 'selected' : ''} ${unread ? 'unread' : ''}`}
        onClick={() => onSelect(thread.id)}
      >
        {unread && <span className="thread-item-unread-dot" aria-label="Unread" />}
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
