import { formatMentionTime, mentionTime } from '../../data/formatThreadTime';
import { DUE_LABEL, dueFlag, isStale, needsQuickAnswer, PRIORITIES, PRIORITY_LABEL, sourceBadge, type Todo } from '../../data/todos';
import { useState } from 'react';
import type { TodoActions } from '../../useTodos';
import { ContextMenu, menuPosition, type MenuPosition } from '../ContextMenu';

export const TODO_DRAG_TYPE = 'application/x-grok-todo';
/** The row being dragged: drag-over can't read the drag data, and a section needs to know if it's one of its own. */
export const dragging: { id: string | null } = { id: null };

interface TodoRowProps {
  todo: Todo;
  actions: TodoActions;
  selected: boolean;
  overLimit: boolean;
  /** Shows the priority as a small badge (none for Unsorted) and asks "Took more than 10 min?" once checked off. */
  inQuickWins?: boolean;
  /** A follow-up: no "Still doing this?" (it waits for the next meeting). */
  followup?: boolean;
  /** A to-do shown on the Follow-ups board. */
  sharedTodo?: boolean;
  /** People already on the Follow-ups board, for "Also show in Follow-ups". */
  people?: string[];
  onSelect: () => void;
  /** A click on the row (the To-dos tab shows it in the detail pane). */
  onOpen: () => void;
  /** Where a row dragged within the section would land. */
  dropLine?: 'before' | 'after';
}

/** One scannable line: title, source badge, due flag and priority chip. The rest is in the detail pane. */
export function TodoRow({ todo, actions, selected, overLimit, inQuickWins = false, followup = false, sharedTodo = false, people = [], onSelect, onOpen, dropLine }: TodoRowProps) {
  const done = !!todo.done_at;
  const flag = dueFlag(todo, new Date());
  const [menu, setMenu] = useState<MenuPosition | null>(null);
  const [pickPerson, setPickPerson] = useState(false);
  const menuItems = followup
    ? 1
    : 2;
  const className = ['todo-row', selected && 'selected', overLimit && 'over-limit', done && 'done', dropLine && `drop-${dropLine}`].filter(Boolean).join(' ');
  return (
    <div
      className={className}
      data-todo-id={todo.id}
      tabIndex={0}
      draggable={!done}
      onFocus={(e) => e.target === e.currentTarget && onSelect()}
      onContextMenu={(e) => setMenu(menuPosition(e, menuItems))}
      onDragStart={(e) => {
        e.dataTransfer.setData(TODO_DRAG_TYPE, todo.id);
        e.dataTransfer.effectAllowed = 'move';
        dragging.id = todo.id;
      }}
      onDragEnd={() => (dragging.id = null)}
    >
      <div className="todo-row-main" onClick={onOpen}>
        <TodoCheck todo={todo} actions={actions} />
        <span className="todo-title">{todo.title}</span>
        <TodoSource todo={todo} />
        {sharedTodo && <span className="todo-origin">To-do</span>}
        {followup && todo.origin && <span className="todo-origin">{todo.origin}</span>}
        {followup && todo.needs_attention && !done && !todo.dropped_at && (
          <span className="todo-mention-time" title="Needs attention">{formatMentionTime(mentionTime(todo))}</span>
        )}
        {flag && <span className={`todo-due-flag ${flag}`}>⚑ {DUE_LABEL[flag]}</span>}
        {overLimit && <span className="todo-over-note">over limit</span>}
        {inQuickWins ? (
          todo.priority !== 'unsorted' && <span className={`todo-chip priority-${todo.priority} todo-badge`}>{PRIORITY_LABEL[todo.priority]}</span>
        ) : (
          !done && <PriorityChip todo={todo} actions={actions} />
        )}
      </div>
      {!followup && <TodoNudge todo={todo} actions={actions} />}
      {inQuickWins && needsQuickAnswer(todo) && <QuickAnswer todo={todo} actions={actions} />}
      {menu && (
        <ContextMenu
          at={menu}
          onClose={() => setMenu(null)}
          items={[
            ...(!followup
              ? [
                  todo.person
                    ? { label: 'Remove from Follow-ups', onSelect: () => actions.edit(todo.id, { person: null }) }
                    : { label: 'Also show in Follow-ups...', onSelect: () => setPickPerson(true) },
                ]
              : []),
            { label: 'Drop', onSelect: () => actions.drop(todo.id) },
          ]}
        />
      )}
      {pickPerson && <PersonPick people={people} onClose={() => setPickPerson(false)} onPick={(person) => actions.edit(todo.id, { person })} />}
    </div>
  );
}

function PersonPick({ people, onClose, onPick }: { people: string[]; onClose: () => void; onPick: (person: string) => void }) {
  const [name, setName] = useState('');
  const save = () => {
    const person = name.trim().replace(/\s+/g, ' ');
    if (!person) return;
    onPick(person);
    onClose();
  };
  return (
    <div className="todo-person-pick" role="dialog" aria-label="Also show in Follow-ups">
      <input
        className="todo-quick-add"
        value={name}
        list="todo-followup-people"
        placeholder="Person"
        aria-label="Person"
        autoFocus
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save();
          if (e.key === 'Escape') onClose();
        }}
      />
      <datalist id="todo-followup-people">
        {people.map((person) => (
          <option key={person} value={person} />
        ))}
      </datalist>
      <button type="button" className="todo-quick-toggle" onClick={save} disabled={!name.trim()}>
        Show
      </button>
      <button type="button" className="todo-quick-toggle" onClick={onClose}>
        Cancel
      </button>
    </div>
  );
}

export function TodoCheck({ todo, actions }: { todo: Todo; actions: TodoActions }) {
  const done = !!todo.done_at;
  return (
    <input
      type="checkbox"
      className="todo-check"
      checked={done}
      title={done ? 'Reopen' : 'Mark done'}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => actions.setDone(todo.id, e.target.checked)}
    />
  );
}

export function TodoSource({ todo }: { todo: Todo }) {
  const source = sourceBadge(todo);
  return source ? <span className="todo-source">{source}</span> : null;
}

export function PriorityChip({ todo, actions }: { todo: Todo; actions: TodoActions }) {
  return (
    <select
      className={`todo-chip priority-${todo.priority}`}
      value={todo.priority}
      title="Priority (keys 1, 2, 3, 0)"
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => actions.setPriority(todo.id, e.target.value as Todo['priority'])}
    >
      {PRIORITIES.map((p) => (
        <option key={p} value={p}>
          {PRIORITY_LABEL[p]}
        </option>
      ))}
    </select>
  );
}

function QuickAnswer({ todo, actions }: { todo: Todo; actions: TodoActions }) {
  return (
    <div className="todo-nudge todo-quick-answer">
      <span>Took more than 10 min?</span>
      <button type="button" onClick={() => actions.answerQuick(todo.id, true)}>
        Yes
      </button>
      <button type="button" onClick={() => actions.answerQuick(todo.id, false)}>
        No
      </button>
      <button type="button" className="todo-quick-skip" title="Skip" aria-label="Skip" onClick={() => actions.answerQuick(todo.id, null)}>
        ×
      </button>
    </div>
  );
}

/** "Still doing this?" on an open to-do untouched past its stale window. */
export function TodoNudge({ todo, actions }: { todo: Todo; actions: TodoActions }) {
  if (!isStale(todo, new Date())) return null;
  return (
    <div className="todo-nudge">
      <span>Still doing this?</span>
      <button type="button" onClick={() => actions.keep(todo.id)}>
        Keep
      </button>
      {todo.priority !== 'later' && (
        <button type="button" onClick={() => actions.setPriority(todo.id, 'later')}>
          Move to Later
        </button>
      )}
      <button type="button" onClick={() => actions.drop(todo.id)}>
        Drop
      </button>
    </div>
  );
}
