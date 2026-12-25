import { useState } from 'react';
import { formatMessageTime } from '../../data/formatThreadTime';
import { isOverLimit, PRIORITY_LABEL, reorder, URGENT_LIMIT, type Priority, type Todo } from '../../data/todos';
import type { TodoActions } from '../../useTodos';
import { dragging, TODO_DRAG_TYPE, TodoRow } from './TodoRow';

interface TodoSectionProps {
  /** A priority section, Quick Wins, 'done' or 'dropped' (collapsible, not drop targets), or one person's follow-ups. */
  kind: Priority | 'quick' | 'done' | 'dropped' | 'person';
  /** The person, for kind 'person'; dropping a follow-up here moves it to them. */
  person?: string;
  items: Todo[];
  actions: TodoActions;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onOpen: (id: string) => void;
  open?: boolean;
  onToggleOpen?: () => void;
  /** False when the host shows its own header (e.g. a column). */
  header?: boolean;
  /** A person's section: asks Chief of Staff for times to meet about all of these. */
  onSchedule?: () => void;
  /** To-do ids, so a shared to-do on Follow-ups can show a To-do tag. */
  todoIds?: ReadonlySet<string>;
  people?: string[];
}

/** One section of the list; self-contained so a view can show any section alone (e.g. Urgent as a column). */
export function TodoSection({ kind, person, items, actions, selectedId, onSelect, onOpen, open = true, onToggleOpen, header = true, onSchedule, todoIds, people }: TodoSectionProps) {
  const [dropping, setDropping] = useState(false);
  // A row of this section dragged within it: the drop line sits before the row at this index (items.length: after the last).
  const [dropAt, setDropAt] = useState<number | null>(null);
  const isDone = kind === 'done' || kind === 'dropped';
  const label = kind === 'person' ? person ?? '' : kind === 'quick' ? 'Quick Wins' : kind === 'done' ? 'Done' : kind === 'dropped' ? 'Dropped' : PRIORITY_LABEL[kind];
  const accepts = (e: React.DragEvent) => !isDone && e.dataTransfer.types.includes(TODO_DRAG_TYPE);
  return (
    <section
      className={`todo-section section-${kind}${dropping ? ' dropping' : ''}`}
      aria-label={label}
      onDragOver={(e) => {
        if (!accepts(e)) return;
        e.preventDefault();
        if (items.some((t) => t.id === dragging.id)) {
          const rows = [...e.currentTarget.querySelectorAll<HTMLElement>('.todo-row')];
          const at = rows.findIndex((r) => e.clientY < r.getBoundingClientRect().top + r.offsetHeight / 2);
          setDropAt(at === -1 ? rows.length : at);
        } else setDropping(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setDropping(false);
        setDropAt(null);
      }}
      onDragEnd={() => setDropAt(null)}
      onDrop={(e) => {
        setDropping(false);
        setDropAt(null);
        const id = e.dataTransfer.getData(TODO_DRAG_TYPE);
        if (isDone || !id) return;
        if (items.some((t) => t.id === id)) return dropAt !== null && actions.setOrder(reorder(items, id, dropAt, kind === 'person'));
        if (kind === 'person') return person && actions.edit(id, { person });
        // Dropped on Quick Wins it becomes one; dropped on a priority it leaves Quick Wins for that section.
        if (kind === 'quick') return actions.edit(id, { quick: true });
        actions.setPriority(id, kind);
        actions.edit(id, { quick: false });
      }}
    >
      {!header ? null : isDone ? (
        <button className="todo-done-toggle" aria-expanded={open} onClick={onToggleOpen}>
          {open ? '▾' : '▸'} {label} ({items.length})
        </button>
      ) : (
        <h2 className="todo-group-header">
          {label}
          <span className={`todo-section-count${kind === 'urgent' && items.length > URGENT_LIMIT ? ' over' : ''}`}>
            {kind === 'urgent' ? `${items.length}/${URGENT_LIMIT}` : items.length} open
          </span>
          {onSchedule && (
            <button type="button" className="todo-quick-toggle followup-schedule" title={`Ask Chief of Staff for times to meet ${label} about all of these`} onClick={onSchedule}>
              Schedule meeting
            </button>
          )}
        </h2>
      )}
      {open && (
        <div className="todo-section-items">
          {items.map((t, i) =>
            kind === 'dropped' ? (
              <div key={t.id} className="todo-row dropped" data-todo-id={t.id}>
                <span className="todo-title">{t.title}</span>
                <span className="todo-dropped-at" title={t.dropped_at ?? ''}>
                  Dropped {formatMessageTime(Date.parse(t.dropped_at ?? ''))}
                </span>
                <button type="button" className="todo-quick-toggle" onClick={() => actions.restore(t.id)}>
                  Restore
                </button>
              </div>
            ) : (
              <TodoRow
                key={t.id}
                todo={t}
                actions={actions}
                selected={t.id === selectedId}
                dropLine={dropAt === i ? 'before' : dropAt === items.length && i === items.length - 1 ? 'after' : undefined}
                overLimit={kind !== 'quick' && kind !== 'person' && !isDone && isOverLimit(kind, i)}
                inQuickWins={kind === 'quick'}
                followup={kind === 'person'}
                sharedTodo={kind === 'person' && !!todoIds?.has(t.id)}
                people={people}
                onSelect={() => onSelect(t.id)}
                onOpen={() => onOpen(t.id)}
              />
            ),
          )}
          {items.length === 0 && !isDone && <div className="todo-section-empty">Nothing here</div>}
        </div>
      )}
    </section>
  );
}
