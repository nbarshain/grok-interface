import { useEffect, useState } from 'react';
import { groupTodos, PRIORITIES, priorityForKey, staleCount, type Todo } from '../data/todos';
import type { TodoActions } from '../useTodos';
import { TodoSection } from './todos/TodoSection';

const focusRow = (id: string) => requestAnimationFrame(() => document.querySelector<HTMLElement>(`.todos-view .todo-row[data-todo-id="${CSS.escape(id)}"]`)?.focus());

interface TodosViewProps {
  todos: Todo[];
  actions: TodoActions;
  /** A row to select and scroll to; seq changes on every request. */
  reveal: { id: string; seq: number } | null;
  onOpenChat: (todo: Todo) => void;
}

export function TodosView({ todos, actions, reveal, onOpenChat }: TodosViewProps) {
  const [text, setText] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [doneOpen, setDoneOpen] = useState(false);
  const groups = groupTodos(todos);
  const stale = staleCount(todos, new Date());

  useEffect(() => {
    if (!reveal) return;
    setSelectedId(reveal.id);
    requestAnimationFrame(() => document.querySelector(`.todos-view .todo-row[data-todo-id="${CSS.escape(reveal.id)}"]`)?.scrollIntoView({ block: 'center' }));
    focusRow(reveal.id);
  }, [reveal]);
  const visible = [...PRIORITIES.flatMap((p) => groups[p]), ...(doneOpen ? groups.done : [])];

  const onKeyDown = (e: React.KeyboardEvent) => {
    const target = e.target as HTMLElement;
    if (e.metaKey || e.ctrlKey || e.altKey || target.matches('input:not([type=checkbox]), textarea, select')) return;
    const index = visible.findIndex((t) => t.id === selectedId);
    const selected = visible[index];
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const next = visible[Math.max(0, Math.min(visible.length - 1, index + (e.key === 'ArrowDown' ? 1 : -1)))];
      if (!next) return;
      e.preventDefault();
      setSelectedId(next.id);
      focusRow(next.id);
      return;
    }
    if (!selected) return;
    const priority = priorityForKey(e.key);
    if (priority && !selected.done_at) {
      e.preventDefault();
      actions.setPriority(selected.id, priority);
      focusRow(selected.id);
    } else if (e.key === 'Enter' && target.classList.contains('todo-row')) {
      e.preventDefault();
      setExpandedId((id) => (id === selected.id ? null : selected.id));
    } else if (e.key === 'Escape' && expandedId) {
      setExpandedId(null);
      focusRow(expandedId);
    }
  };

  const sectionProps = {
    actions,
    onOpenChat,
    selectedId,
    expandedId,
    onSelect: setSelectedId,
    onToggleExpand: (id: string) => {
      setSelectedId(id);
      setExpandedId((current) => (current === id ? null : id));
    },
  };

  return (
    <div className="todos-view" onKeyDown={onKeyDown}>
      <input
        className="todo-quick-add"
        value={text}
        placeholder="Add a to-do… (Enter; !u urgent, !m medium, !l later)"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
          if (actions.add(text)) setText('');
        }}
      />
      {stale > 0 && (
        <div className="todo-stale-count">
          {stale} {stale === 1 ? 'to-do' : 'to-dos'} untouched for 3+ days: still doing {stale === 1 ? 'it' : 'them'}?
        </div>
      )}
      <div className="todo-sections">
        {PRIORITIES.map((p) => (
          <TodoSection key={p} kind={p} items={groups[p]} {...sectionProps} />
        ))}
        <TodoSection kind="done" items={groups.done} {...sectionProps} open={doneOpen} onToggleOpen={() => setDoneOpen((o) => !o)} />
      </div>
    </div>
  );
}
