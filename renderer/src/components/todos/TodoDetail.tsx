import { useRef, useState } from 'react';
import { boldLabelLines } from '../../data/todoPane';
import { threadLink, type Todo, type TodoLink } from '../../data/todos';
import type { TodoActions } from '../../useTodos';
import { MessageText } from '../MessageText';
import { PriorityChip, TodoCheck, TodoNudge, TodoSource } from './TodoRow';

type ThreadTarget = { threadId: string; messageId?: string };

interface TodoDetailProps {
  todo: Todo | null;
  actions: TodoActions;
  onOpenThread: (link: ThreadTarget) => void;
}

export function TodoDetail({ todo, actions, onOpenThread }: TodoDetailProps) {
  if (!todo) return <div className="todo-pane-empty">Select a to-do to see its details.</div>;
  return <DetailBody key={todo.id} todo={todo} actions={actions} onOpenThread={onOpenThread} />;
}

function DetailBody({ todo, actions, onOpenThread }: { todo: Todo; actions: TodoActions; onOpenThread: (link: ThreadTarget) => void }) {
  const [editing, setEditing] = useState(false);
  const editRef = useRef<HTMLButtonElement>(null);
  const done = !!todo.done_at;
  const stopEditing = () => {
    setEditing(false);
    requestAnimationFrame(() => editRef.current?.focus());
  };
  return (
    <div className={`todo-detail${done ? ' done' : ''}`}>
      <div className="todo-detail-meta">
        <TodoCheck todo={todo} actions={actions} />
        {!done && <PriorityChip todo={todo} actions={actions} />}
        <label className="todo-detail-due">
          Due
          <input type="date" value={todo.due ?? ''} onChange={(e) => actions.edit(todo.id, { due: e.target.value || undefined })} />
        </label>
        <TodoSource todo={todo} />
        <button type="button" className={`todo-quick-toggle${todo.quick ? ' on' : ''}`} aria-pressed={!!todo.quick} onClick={() => actions.edit(todo.id, { quick: !todo.quick })}>
          ⚡ Quick win
        </button>
        <button type="button" className="todo-detail-drop" onClick={() => actions.drop(todo.id)}>
          Drop
        </button>
      </div>
      <TitleInput key={todo.title} todo={todo} actions={actions} />
      {todo.why && <p className="todo-detail-why">{todo.why}</p>}
      <TodoNudge todo={todo} actions={actions} />
      <section className="todo-detail-section">
        <div className="todo-detail-heading">
          <h4>Description</h4>
          {!editing && (
            <button type="button" ref={editRef} onClick={() => setEditing(true)}>
              Edit
            </button>
          )}
        </div>
        {editing ? (
          <DescriptionEditor
            initial={todo.description ?? ''}
            onSave={(text) => {
              const next = text.trim() || undefined;
              if (next !== todo.description) actions.edit(todo.id, { description: next });
            }}
            onDone={stopEditing}
          />
        ) : todo.description ? (
          <MessageText text={boldLabelLines(todo.description)} threadId={threadLink(todo)?.threadId ?? ''} onThreadLink={onOpenThread} />
        ) : (
          <p className="todo-detail-placeholder">No description.</p>
        )}
      </section>
      {todo.links && todo.links.length > 0 && (
        <section className="todo-detail-section">
          <h4>Links</h4>
          <ul className="todo-detail-links">
            {todo.links.map((l, i) => (
              <li key={i}>
                <LinkItem link={l} onOpenThread={onOpenThread} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function TitleInput({ todo, actions }: { todo: Todo; actions: TodoActions }) {
  const [title, setTitle] = useState(todo.title);
  const commit = () => {
    const next = title.trim();
    if (next && next !== todo.title) actions.edit(todo.id, { title: next });
    else setTitle(todo.title);
  };
  return (
    <input
      className="todo-detail-title"
      value={title}
      aria-label="Title"
      onChange={(e) => setTitle(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          setTitle(todo.title);
          requestAnimationFrame(() => (e.target as HTMLInputElement).blur());
        }
      }}
    />
  );
}

/** Saves on blur or Cmd+Enter; Esc cancels. */
function DescriptionEditor({ initial, onSave, onDone }: { initial: string; onSave: (text: string) => void; onDone: () => void }) {
  const [text, setText] = useState(initial);
  const finished = useRef(false);
  const finish = (save: boolean) => {
    if (finished.current) return;
    finished.current = true;
    if (save) onSave(text);
    onDone();
  };
  return (
    <textarea
      className="todo-detail-editor"
      value={text}
      autoFocus
      placeholder={'Ask: …\n\nContext:\n- …\n\nNext step: …\n\nLinks:\n- [Label](https://…)'}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          finish(false);
        } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          finish(true);
        }
      }}
    />
  );
}

function LinkItem({ link, onOpenThread }: { link: TodoLink; onOpenThread: (link: ThreadTarget) => void }) {
  if ('url' in link) {
    return (
      <a href={link.url} target="_blank" rel="noreferrer" title={link.url}>
        {link.label}
      </a>
    );
  }
  return (
    <button type="button" className="thread-link" onClick={() => onOpenThread({ threadId: link.threadId, messageId: link.messageId })}>
      {link.label || 'Open chat message'}
    </button>
  );
}
