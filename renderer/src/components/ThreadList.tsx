import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { ContextMenu, menuPosition, type MenuPosition } from './ContextMenu';
import type { Message, Thread, ThreadActivity } from '../data/types';
import { formatThreadTime } from '../data/formatThreadTime';
import { orderThreads, splitPinned, threadMenuLabels } from '../data/orderThreads';
import { AppearanceButton } from './AppearanceButton';
import { ThreadSearch } from './ThreadSearch';
import { TicketCountBadge } from './TicketCountBadge';
import { CHATS_LIST, clampChatsListWidth, loadChatsListWidth, saveChatsListWidth } from '../data/todoPane';
import { dragResize } from '../dragResize';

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
  getTicketCount: (threadId: string) => number;
  isEmpty: (threadId: string) => boolean;
  getLastMessageAt: (threadId: string) => number | undefined;
  getActivity: (threadId: string) => ThreadActivity | undefined;
  hasDraft: (threadId: string) => boolean;
  isUnread: (threadId: string) => boolean;
  onSetUnread: (threadId: string, unread: boolean) => void;
  onSetPinned: (threadId: string, pinned: boolean) => void;
  messages: Message[];
  onOpenResult: (threadId: string, messageId: string) => void;
}

export function ThreadList({
  threads,
  selectedThreadId,
  onSelectThread,
  onNewThread,
  onDeleteThread,
  onOpenSettings,
  getDecisionCount,
  getTicketCount,
  isEmpty,
  getLastMessageAt,
  getActivity,
  hasDraft,
  isUnread,
  onSetUnread,
  onSetPinned,
  messages,
  onOpenResult,
}: ThreadListProps) {
  const [menu, setMenu] = useState<{ threadId: string; at: MenuPosition } | null>(null);
  const [width, setWidth] = useState(loadChatsListWidth);
  const listRef = useRef<HTMLDivElement>(null);
  const openMenu = (threadId: string, e: MouseEvent) => setMenu({ threadId, at: menuPosition(e, 2) });
  const closeMenu = useCallback(() => setMenu(null), []);

  // The timer only forces a re-render; reading the clock per render keeps labels exact when data changes.
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), TIME_REFRESH_MS);
    return () => clearInterval(timer);
  }, []);
  const now = Date.now();

  const ordered = orderThreads(threads, getDecisionCount, getLastMessageAt);
  const needsAttention = (id: string) => getDecisionCount(id) > 0;
  const { pinned, rest } = splitPinned(ordered);
  const threadsWithDecisions = rest.filter((t) => needsAttention(t.id));
  const threadsWithoutDecisions = rest.filter((t) => !needsAttention(t.id));
  const menuThread = menu ? threads.find((t) => t.id === menu.threadId) : undefined;
  const menuLabels = menuThread ? threadMenuLabels(isUnread(menuThread.id), !!menuThread.pinned) : null;

  const renderItem = (thread: Thread) => (
    <ThreadItem
      key={thread.id}
      thread={thread}
      isSelected={thread.id === selectedThreadId}
      onSelect={onSelectThread}
      onDelete={isEmpty(thread.id) ? onDeleteThread : undefined}
      decisionCount={getDecisionCount(thread.id)}
      ticketCount={getTicketCount(thread.id)}
      lastMessageAt={getLastMessageAt(thread.id)}
      activity={getActivity(thread.id)}
      draft={hasDraft(thread.id)}
      unread={isUnread(thread.id)}
      onContextMenu={openMenu}
      now={now}
    />
  );

  return (
    <>
    <div className="thread-list" ref={listRef} style={{ width }}>
      <div className="thread-list-header">
        <h2>Conversations</h2>
        <div className="thread-list-header-right">
          <AppearanceButton />
          {onOpenSettings && (
            <button className="settings-btn" onClick={onOpenSettings} title="Settings" aria-label="Settings">
              ⚙
            </button>
          )}
        </div>
      </div>
      <ThreadSearch threads={threads} messages={messages} onOpenResult={onOpenResult}>
        <button className="new-thread-btn" title="New discussion (⌘T) · Paste link into new thread (⌘⇧V)" onClick={() => onNewThread()}>
          + New discussion
        </button>
        <div className="thread-items">
          {pinned.length > 0 && (
            <div className="thread-group">
              <div className="thread-group-title">Pinned</div>
              {pinned.map(renderItem)}
            </div>
          )}
          {threadsWithDecisions.length > 0 && (
            <div className="thread-group">
              <div className="thread-group-title">Needs attention</div>
              {threadsWithDecisions.map(renderItem)}
            </div>
          )}
          {threadsWithoutDecisions.length > 0 && (threadsWithDecisions.length > 0 || pinned.length > 0) && (
            <div className="thread-group">
              <div className="thread-group-title">Other threads</div>
              {threadsWithoutDecisions.map(renderItem)}
            </div>
          )}
          {threadsWithDecisions.length === 0 && pinned.length === 0 && threadsWithoutDecisions.map(renderItem)}
        </div>
      </ThreadSearch>
      {menu && menuLabels && menuThread && (
        <ContextMenu
          at={menu.at}
          onClose={closeMenu}
          items={[
            {
              label: menuLabels[0],
              onSelect: () => onSetUnread(menu.threadId, !isUnread(menu.threadId)),
            },
            {
              label: menuLabels[1],
              onSelect: () => onSetPinned(menu.threadId, !menuThread.pinned),
            },
          ]}
        />
      )}
    </div>
    <div
      className="todos-divider"
      role="separator"
      aria-orientation="vertical"
      title="Drag to resize; double-click to reset"
      onPointerDown={(e) => {
        const left = listRef.current!.getBoundingClientRect().left;
        dragResize(e, width, (x) => clampChatsListWidth(x - left), setWidth, saveChatsListWidth);
      }}
      onDoubleClick={() => {
        setWidth(CHATS_LIST.initial);
        saveChatsListWidth(CHATS_LIST.initial);
      }}
    />
    </>
  );
}

interface ThreadItemProps {
  thread: Thread;
  isSelected: boolean;
  onSelect: (id: string) => void;
  onDelete?: (id: string) => void;
  decisionCount: number;
  ticketCount: number;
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
  ticketCount,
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
        {unread && decisionCount === 0 && <span className="thread-item-unread-dot" title="Unread reply" aria-label="Unread reply" />}
        <div className="thread-item-title">{thread.title}</div>
        {draft && <span className="thread-item-draft">Draft</span>}
        {activity && (
          <span
            className="thread-item-activity"
            data-activity={activity}
            title={ACTIVITY_ICONS[activity].label}
            aria-label={ACTIVITY_ICONS[activity].label}
          >
            <svg width="14.4" height="14.4" viewBox="0 0 12 12" aria-hidden="true">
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
        {decisionCount > 0 && (
          <div className="thread-item-badge" title="Needs your input">
            {decisionCount}
          </div>
        )}
        <TicketCountBadge count={ticketCount} />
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
