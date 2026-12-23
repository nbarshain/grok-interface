import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Message } from '../data/types';
import { previewLines } from '../data/reply';
import { formatMessageTime } from '../data/formatThreadTime';
import {
  ADDRESSED_LINGER_MS,
  FADE_MS,
  flaggedIds,
  loadPanelCollapsed,
  newlyAddressed,
  panelItems,
  savePanelCollapsed,
} from '../data/notAddressedPanel';
import { ContextMenu, copyItems, menuPosition, type MenuItem, type MenuPosition } from './ContextMenu';

interface NotAddressedPanelProps {
  threadId: string;
  messages: Message[];
  onJump: (messageId: string) => void;
  onReply: (message: Message) => void;
  onBro: (message: Message) => void;
  onSetNotAddressed: (messageId: string, flagged: boolean) => void;
}

type Linger = 'addressed' | 'fading';

export function NotAddressedPanel({ threadId, messages, onJump, onReply, onBro, onSetNotAddressed }: NotAddressedPanelProps) {
  const [collapsed, setCollapsed] = useState(loadPanelCollapsed);
  const [lingering, setLingering] = useState<Map<string, Linger>>(() => new Map());
  const [menu, setMenu] = useState<{ at: MenuPosition; message: Message; addressed: boolean; copy: MenuItem[] } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const timers = useRef(new Map<string, number[]>());
  const flagged = useMemo(() => flaggedIds(messages, threadId), [messages, threadId]);
  const flaggedKey = [...flagged].sort().join('\n');
  const prev = useRef({ threadId, ids: flagged });

  const cancel = (id: string) => {
    timers.current.get(id)?.forEach((t) => window.clearTimeout(t));
    timers.current.delete(id);
  };
  const cancelAll = () => [...timers.current.keys()].forEach(cancel);

  useEffect(() => {
    if (prev.current.threadId !== threadId) {
      cancelAll();
      setLingering(new Map());
      setMenu(null);
      prev.current = { threadId, ids: flagged };
      return;
    }
    const addressed = newlyAddressed(prev.current.ids, flagged).filter((id) => messages.some((m) => m.id === id));
    const reflagged = [...timers.current.keys()].filter((id) => flagged.has(id));
    prev.current = { threadId, ids: flagged };
    if (!addressed.length && !reflagged.length) return;
    reflagged.forEach(cancel);
    for (const id of addressed) {
      cancel(id);
      timers.current.set(id, [
        window.setTimeout(() => setLingering((m) => new Map(m).set(id, 'fading')), ADDRESSED_LINGER_MS),
        window.setTimeout(() => {
          timers.current.delete(id);
          setLingering((m) => {
            const next = new Map(m);
            next.delete(id);
            return next;
          });
        }, ADDRESSED_LINGER_MS + FADE_MS),
      ]);
    }
    setLingering((m) => {
      const next = new Map(m);
      reflagged.forEach((id) => next.delete(id));
      addressed.forEach((id) => next.set(id, 'addressed'));
      return next;
    });
  }, [threadId, flaggedKey]);

  useEffect(() => cancelAll, []);

  const toggle = () => {
    savePanelCollapsed(!collapsed);
    setCollapsed(!collapsed);
  };

  const items = panelItems(messages, threadId, flagged, new Set(lingering.keys()));

  return (
    <aside className={`na-panel${collapsed ? ' collapsed' : ''}`} aria-label="Not addressed messages">
      <div className="na-panel-header">
        <button
          type="button"
          className="na-toggle"
          onClick={toggle}
          aria-expanded={!collapsed}
          title={collapsed ? 'Show not addressed messages' : 'Hide not addressed messages'}
          aria-label={collapsed ? 'Show not addressed messages' : 'Hide not addressed messages'}
        >
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path
              d="M2.5 4.5h8M2.5 9h8M2.5 13.5h8M15.5 6l-3 3 3 3"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        <span className="na-panel-label">
          <span className="na-panel-title">Not addressed</span>
          {flagged.size > 0 && <span className="na-count">{flagged.size}</span>}
        </span>
      </div>
      {!collapsed && (
        <div className="na-list">
          {items.length === 0 && <p className="na-empty">Nothing not addressed</p>}
          {items.map(({ message, addressed }) => (
            <button
              type="button"
              key={message.id}
              data-card-id={message.id}
              className={`na-card${addressed ? ' addressed' : ''}${lingering.get(message.id) === 'fading' ? ' fading' : ''}`}
              onClick={() => onJump(message.id)}
              onContextMenu={(e) => {
                const copy = copyItems(e);
                setMenu({ at: menuPosition(e, copy.length + 2), message, addressed, copy });
              }}
            >
              <span className="na-card-meta">
                {addressed && (
                  <span className="na-check" aria-label="Addressed">
                    ✓
                  </span>
                )}
                <span className="na-card-from">{message.from || 'Bot'}</span>
                <span className="na-card-time">{formatMessageTime(message.createdAt)}</span>
              </span>
              <span className="na-card-text">
                <span className="na-card-clamp">{previewLines(message.text, 3).join('\n')}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      {menu && (
        <ContextMenu
          at={menu.at}
          onClose={closeMenu}
          items={[
            ...menu.copy,
            { label: 'Reply', onSelect: () => onReply(menu.message) },
            { label: '/bro', onSelect: () => onBro(menu.message) },
            menu.addressed
              ? { label: 'Mark not addressed', onSelect: () => onSetNotAddressed(menu.message.id, true) }
              : { label: 'Mark addressed', onSelect: () => onSetNotAddressed(menu.message.id, false) },
          ]}
        />
      )}
    </aside>
  );
}
