import { useState } from 'react';
import { isOverLimit, PRIORITY_LABEL, URGENT_LIMIT, type Priority, type Todo } from '../../data/todos';
import type { TodoActions } from '../../useTodos';
import { TODO_DRAG_TYPE, TodoRow } from './TodoRow';

interface TodoSectionProps {
  /** A priority section, or 'done' (collapsible, not a drop target). */
  kind: Priority | 'done';
  items: Todo[];
  actions: TodoActions;
  selectedId: string | null;
  expandedId: string | null;
  onSelect: (id: string) => void;
  onToggleExpand: (id: string) => void;
  open?: boolean;
  onToggleOpen?: () => void;
  /** False when the host shows its own header (e.g. a column). */
  header?: boolean;
  onOpenChat?: (todo: Todo) => void;
}

/** One section of the list; self-contained so a view can show any section alone (e.g. Urgent as a column). */
export function TodoSection({ kind, items, actions, selectedId, expandedId, onSelect, onToggleExpand, open = true, onToggleOpen, header = true, onOpenChat }: TodoSectionProps) {
  const [dropping, setDropping] = useState(false);
  const isDone = kind === 'done';
  const accepts = (e: React.DragEvent) => !isDone && e.dataTransfer.types.includes(TODO_DRAG_TYPE);
  return (
    <section
      className={`todo-section section-${kind}${dropping ? ' dropping' : ''}`}
      aria-label={isDone ? 'Done' : PRIORITY_LABEL[kind]}
      onDragOver={(e) => {
        if (!accepts(e)) return;
        e.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDropping(false)}
      onDrop={(e) => {
        setDropping(false);
        const id = e.dataTransfer.getData(TODO_DRAG_TYPE);
        if (!isDone && id) actions.setPriority(id, kind);
      }}
    >
      {!header ? null : isDone ? (
        <button className="todo-section-header todo-done-toggle" aria-expanded={open} onClick={onToggleOpen}>
          {open ? '▾' : '▸'} Done ({items.length})
        </button>
      ) : (
        <h3 className="todo-section-header">
          {PRIORITY_LABEL[kind]}
          <span className={`todo-section-count${kind === 'urgent' && items.length > URGENT_LIMIT ? ' over' : ''}`}>
            {kind === 'urgent' ? `${items.length}/${URGENT_LIMIT}` : items.length}
          </span>
        </h3>
      )}
      {open && (
        <div className="todo-section-items">
          {items.map((t, i) => (
            <TodoRow
              key={t.id}
              todo={t}
              actions={actions}
              selected={t.id === selectedId}
              expanded={t.id === expandedId}
              overLimit={!isDone && isOverLimit(kind, i)}
              onSelect={() => onSelect(t.id)}
              onToggleExpand={() => onToggleExpand(t.id)}
              onOpenChat={onOpenChat && (() => onOpenChat(t))}
            />
          ))}
          {items.length === 0 && !isDone && <div className="todo-section-empty">Nothing here</div>}
        </div>
      )}
    </section>
  );
}
