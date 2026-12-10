import { useState } from 'react';
import { DUE_LABEL, dueFlag, isStale, PRIORITIES, PRIORITY_LABEL, threadLink, type Todo } from '../../data/todos';
import type { TodoActions } from '../../useTodos';

export const TODO_DRAG_TYPE = 'application/x-grok-todo';

interface TodoRowProps {
  todo: Todo;
  actions: TodoActions;
  selected: boolean;
  expanded: boolean;
  overLimit: boolean;
  onSelect: () => void;
  onToggleExpand: () => void;
  /** Shown as "Open chat" on to-dos that link to a chat message. */
  onOpenChat?: () => void;
}

export function TodoRow({ todo, actions, selected, expanded, overLimit, onSelect, onToggleExpand, onOpenChat }: TodoRowProps) {
  const done = !!todo.done_at;
  const flag = dueFlag(todo, new Date());
  const urlLinks = (todo.links ?? []).filter((l): l is { label: string; url: string } => 'url' in l && typeof l.url === 'string');
  const className = ['todo-row', selected && 'selected', expanded && 'expanded', overLimit && 'over-limit', done && 'done'].filter(Boolean).join(' ');
  return (
    <div
      className={className}
      data-todo-id={todo.id}
      tabIndex={0}
      draggable={!done && !expanded}
      onFocus={(e) => e.target === e.currentTarget && onSelect()}
      onDragStart={(e) => {
        e.dataTransfer.setData(TODO_DRAG_TYPE, todo.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
    >
      <div className="todo-row-main" onClick={onToggleExpand}>
        <input
          type="checkbox"
          className="todo-check"
          checked={done}
          title={done ? 'Reopen' : 'Mark done'}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => actions.setDone(todo.id, e.target.checked)}
        />
        <span className="todo-text">
          <span className="todo-title">{todo.title}</span>
          {todo.why && <span className="todo-why">{todo.why}</span>}
          {urlLinks.length > 0 && (
            <span className="todo-links">
              {urlLinks.map((l) => (
                <a key={l.url} href={l.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                  {l.label}
                </a>
              ))}
            </span>
          )}
        </span>
        {todo.source && todo.source !== 'noah' && <span className="todo-source">{todo.source}</span>}
        {onOpenChat && threadLink(todo) && (
          <button
            type="button"
            className="todo-open-chat"
            onClick={(e) => {
              e.stopPropagation();
              onOpenChat();
            }}
          >
            Open chat
          </button>
        )}
        {flag && <span className={`todo-due-flag ${flag}`}>⚑ {DUE_LABEL[flag]}</span>}
        {overLimit && <span className="todo-over-note">over limit</span>}
        {!done && (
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
        )}
      </div>
      {isStale(todo, new Date()) && (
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
      )}
      {expanded && <TodoEditor todo={todo} actions={actions} />}
    </div>
  );
}

function TodoEditor({ todo, actions }: { todo: Todo; actions: TodoActions }) {
  const [title, setTitle] = useState(todo.title);
  const [description, setDescription] = useState(todo.description ?? '');
  const commitTitle = () => {
    const next = title.trim();
    if (next && next !== todo.title) actions.edit(todo.id, { title: next });
    else setTitle(todo.title);
  };
  const commitDescription = () => {
    const next = description.trim() || undefined;
    if (next !== todo.description) actions.edit(todo.id, { description: next });
  };
  return (
    <div className="todo-editor">
      <label>
        Title
        <input
          className="todo-editor-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
      </label>
      <label>
        Description
        <textarea value={description} rows={3} placeholder="Notes" onChange={(e) => setDescription(e.target.value)} onBlur={commitDescription} />
      </label>
      <div className="todo-editor-footer">
        <label className="todo-editor-due">
          Due
          <input type="date" value={todo.due ?? ''} onChange={(e) => actions.edit(todo.id, { due: e.target.value || undefined })} />
        </label>
        <button className="todo-delete" onClick={() => actions.remove(todo.id)}>
          Delete
        </button>
      </div>
    </div>
  );
}
