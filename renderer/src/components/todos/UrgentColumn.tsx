import { groupTodos, URGENT_LIMIT, type Todo } from '../../data/todos';
import type { TodoActions } from '../../useTodos';
import { TodoSection } from './TodoSection';
import { useSideColumn } from '../../useSideColumn';

const COLLAPSED_KEY = 'grok-urgent-collapsed';

/** The Urgent section as a collapsible column, styled like the Not addressed column. */
const loadCollapsed = () => localStorage.getItem(COLLAPSED_KEY) === '1';
const saveCollapsed = (collapsed: boolean) => (collapsed ? localStorage.setItem(COLLAPSED_KEY, '1') : localStorage.removeItem(COLLAPSED_KEY));

/** `squeezed`: collapsed while the file panel is open, see useSideColumn. */
export function UrgentColumn({ todos, actions, onOpenTodo, squeezed }: { todos: Todo[]; actions: TodoActions; onOpenTodo: (id: string) => void; squeezed: boolean }) {
  const [collapsed, toggle] = useSideColumn(loadCollapsed, saveCollapsed, squeezed);
  const urgent = groupTodos(todos).urgent;
  const label = collapsed ? 'Show urgent to-dos' : 'Hide urgent to-dos';
  return (
    <aside className={`na-panel urgent-panel${collapsed ? ' collapsed' : ''}`} aria-label="Urgent to-dos">
      <div className="na-panel-header">
        <button type="button" className="na-toggle" onClick={toggle} aria-expanded={!collapsed} title={label} aria-label={label}>
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path d="M2.5 4.5h8M2.5 9h8M2.5 13.5h8M15.5 6l-3 3 3 3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <span className="na-panel-label">
          <span className="na-panel-title">Urgent</span>
          <span className={`urgent-count${urgent.length > URGENT_LIMIT ? ' over' : ''}`}>
            {urgent.length}/{URGENT_LIMIT}
          </span>
        </span>
      </div>
      {!collapsed && (
        <div className="na-list">
          <TodoSection
            kind="urgent"
            items={urgent}
            actions={actions}
            selectedId={null}
            expandedId={null}
            onSelect={() => {}}
            onToggleExpand={onOpenTodo}
            header={false}
          />
        </div>
      )}
    </aside>
  );
}
