import { useEffect, type MouseEvent } from 'react';

const MENU_WIDTH = 220;
const ITEM_HEIGHT = 32;

export interface MenuPosition {
  x: number;
  y: number;
}

/** Prevents the default menu and returns where ours should open, kept inside the window. */
export function menuPosition(e: MouseEvent, items: number): MenuPosition {
  e.preventDefault();
  return {
    x: Math.min(e.clientX, window.innerWidth - MENU_WIDTH - 4),
    y: Math.min(e.clientY, window.innerHeight - items * ITEM_HEIGHT - 12),
  };
}

export interface MenuItem {
  label: string;
  onSelect: () => void;
}

/**
 * Our menus replace the native one (which has these), so they add Copy for a selection and Copy link on a link.
 * Read at the right-click, before the menu takes focus.
 */
export function copyItems(e: MouseEvent): MenuItem[] {
  const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]') : null;
  const selected = window.getSelection()?.toString() ?? '';
  return [
    ...(selected.trim() ? [{ label: 'Copy', onSelect: () => void window.grok?.copyText(selected) }] : []),
    ...(link ? [{ label: 'Copy link', onSelect: () => void window.grok?.copyText(link.href) }] : []),
  ];
}

interface ContextMenuProps {
  at: MenuPosition;
  items: MenuItem[];
  onClose: () => void;
}

export function ContextMenu({ at, items, onClose }: ContextMenuProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    window.addEventListener('blur', onClose);
    window.addEventListener('resize', onClose);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', onClose);
      window.removeEventListener('resize', onClose);
    };
  }, [onClose]);

  return (
    <div
      className="context-menu-backdrop"
      onMouseDown={onClose}
      onContextMenu={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div
        className="context-menu"
        role="menu"
        style={{ left: at.x, top: at.y, minWidth: MENU_WIDTH }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {items.map((item, i) => (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            className="context-menu-item"
            autoFocus={i === 0}
            onClick={() => {
              item.onSelect();
              onClose();
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
}
