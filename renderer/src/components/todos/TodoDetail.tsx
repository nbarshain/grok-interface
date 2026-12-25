import { useRef, useState } from 'react';
import { formatDateTime, formatMessageTime } from '../../data/formatThreadTime';
import { boldLabelLines } from '../../data/todoPane';
import { addComment, deleteComment, editComment, extraLinks, threadLink, type Todo, type TodoComment, type TodoLink } from '../../data/todos';
import type { TodoActions } from '../../useTodos';
import { MessageText } from '../MessageText';
import { PriorityChip, TodoCheck, TodoNudge, TodoSource } from './TodoRow';

type ThreadTarget = { threadId: string; messageId?: string };

interface TodoDetailProps {
  todo: Todo | null;
  actions: TodoActions;
  onOpenThread: (link: ThreadTarget) => void;
  /** Starts a new chat thread about this item. */
  onNewChat: (todo: Todo) => void;
  /** Asks Chief of Staff in the To-do chat whether this open item is done. */
  onCheckProgress?: (todo: Todo) => void;
  noun?: string;
  /** Follow-ups: asks Chief of Staff for times to meet about this one. */
  onSchedule?: (todo: Todo) => void;
  /** True on the Follow-ups tab. A to-do with a person is still a to-do on the To-dos tab. */
  followups?: boolean;
}

export function TodoDetail({ todo, noun = 'to-do', ...props }: TodoDetailProps) {
  if (!todo) return <div className="todo-pane-empty">Select a {noun} to see its details.</div>;
  return <DetailBody key={todo.id} todo={todo} {...props} />;
}

function DetailBody({ todo, actions, onOpenThread, onNewChat, onCheckProgress, onSchedule, followups = false }: Omit<TodoDetailProps, 'todo' | 'noun'> & { todo: Todo }) {
  const [editing, setEditing] = useState(false);
  const editRef = useRef<HTMLButtonElement>(null);
  const done = !!todo.done_at;
  const followup = followups;
  const links = extraLinks(todo);
  const stopEditing = () => {
    setEditing(false);
    requestAnimationFrame(() => editRef.current?.focus());
  };
  return (
    <div className={`todo-detail${done ? ' done' : ''}`}>
      <div className="todo-detail-meta">
        <TodoCheck todo={todo} actions={actions} />
        {followup && (
          <label className="todo-detail-due">
            With
            <TextField key={todo.person} className="todo-detail-person" label="Person" value={todo.person ?? ''} onCommit={(person) => actions.edit(todo.id, { person })} />
          </label>
        )}
        {!done && <PriorityChip todo={todo} actions={actions} />}
        <label className="todo-detail-due">
          Due
          <input type="date" value={todo.due ?? ''} onChange={(e) => actions.edit(todo.id, { due: e.target.value || undefined })} />
        </label>
        <TodoSource todo={todo} />
        {!followup && todo.person && <span className="todo-origin">{todo.person}</span>}
        {!Number.isNaN(Date.parse(todo.created_at)) && (
          <span className="todo-detail-due" title={todo.created_at}>
            Added {formatMessageTime(Date.parse(todo.created_at))}
          </span>
        )}
        {!followup && (
          <button type="button" className={`todo-quick-toggle${todo.quick ? ' on' : ''}`} aria-pressed={!!todo.quick} onClick={() => actions.edit(todo.id, { quick: !todo.quick })}>
            ⚡ Quick win
          </button>
        )}
        {followup && !done && onSchedule && (
          <button type="button" className="todo-quick-toggle" title={`Ask Chief of Staff for times to meet ${todo.person}`} onClick={() => onSchedule(todo)}>
            Schedule call
          </button>
        )}
        <span className="todo-detail-actions">
          <button type="button" className="todo-quick-toggle" title="Start a new chat about this in Chats" onClick={() => onNewChat(todo)}>
            New chat
          </button>
          {followup && todo.needs_attention && !done && (
            <button type="button" className="todo-quick-toggle" title="Clear needs attention" onClick={() => actions.edit(todo.id, { needs_attention: false })}>
              Mark addressed
            </button>
          )}
          {!followup && !done && onCheckProgress && (
            <button type="button" className="todo-quick-toggle" title="Ask Chief of Staff in the To-do chat whether this is done" onClick={() => onCheckProgress(todo)}>
              Check Progress
            </button>
          )}
          <button type="button" className="todo-detail-drop" onClick={() => actions.drop(todo.id)}>
            Drop
          </button>
        </span>
      </div>
      <TextField key={todo.title} className="todo-detail-title" label="Title" value={todo.title} onCommit={(title) => actions.edit(todo.id, { title })} />
      {todo.why && <p className="todo-detail-why">{todo.why}</p>}
      {!followup && <TodoNudge todo={todo} actions={actions} />}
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
      {links.length > 0 && (
        <section className="todo-detail-section">
          <h4>Links</h4>
          <ul className="todo-detail-links">
            {links.map((l, i) => (
              <li key={i}>
                <LinkItem link={l} onOpenThread={onOpenThread} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <Comments todo={todo} actions={actions} />
    </div>
  );
}

function Comments({ todo, actions }: { todo: Todo; actions: TodoActions }) {
  const [draft, setDraft] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const comments = [...(todo.comments ?? [])].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  const save = (next: TodoComment[] | null) => next && actions.edit(todo.id, { comments: next });
  const add = () => {
    const next = addComment(todo.comments, draft, new Date());
    if (!next) return;
    save(next);
    setDraft('');
  };
  return (
    <section className="todo-detail-section">
      <h4>Comments</h4>
      {comments.length > 0 && (
        <ul className="todo-comments">
          {comments.map((c) => (
            <li key={c.id} className="todo-comment">
              <div className="todo-comment-meta">
                <span title={c.created_at}>{formatDateTime(Date.parse(c.created_at))}</span>
                {c.edited_at && <span title={`Edited ${formatDateTime(Date.parse(c.edited_at))}`}>· edited</span>}
                {editingId !== c.id && (
                  <span className="todo-comment-actions">
                    <button type="button" onClick={() => setEditingId(c.id)}>
                      Edit
                    </button>
                    <button type="button" onClick={() => save(deleteComment(todo.comments, c.id))}>
                      Delete
                    </button>
                  </span>
                )}
              </div>
              {editingId === c.id ? (
                <DescriptionEditor
                  className="todo-detail-editor todo-comment-editor"
                  initial={c.text}
                  onSave={(text) => save(editComment(todo.comments, c.id, text, new Date()))}
                  onDone={() => setEditingId(null)}
                />
              ) : (
                <p className="todo-comment-text">{c.text}</p>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="todo-comment-add">
        <textarea
          className="todo-comment-input"
          value={draft}
          rows={2}
          placeholder="Add a comment… (Cmd+Enter)"
          aria-label="New comment"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              add();
            }
          }}
        />
        <button type="button" disabled={!draft.trim()} onClick={add}>
          Add
        </button>
      </div>
    </section>
  );
}

/** Commits a non-empty change on blur or Enter; Esc puts it back. */
function TextField({ value, label, className, onCommit }: { value: string; label: string; className: string; onCommit: (next: string) => void }) {
  const [text, setText] = useState(value);
  const commit = () => {
    const next = text.trim();
    if (next && next !== value) onCommit(next);
    else setText(value);
  };
  return (
    <input
      className={className}
      value={text}
      aria-label={label}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          setText(value);
          requestAnimationFrame(() => (e.target as HTMLInputElement).blur());
        }
      }}
    />
  );
}

const DESCRIPTION_PLACEHOLDER = 'Ask: …\n\nContext:\n- …\n\nNext step: …\n\nLinks:\n- [Label](https://…)';

/** Saves on blur or Cmd+Enter; Esc cancels. */
function DescriptionEditor({
  initial,
  onSave,
  onDone,
  className = 'todo-detail-editor',
  placeholder = DESCRIPTION_PLACEHOLDER,
}: {
  initial: string;
  onSave: (text: string) => void;
  onDone: () => void;
  className?: string;
  placeholder?: string;
}) {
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
      className={className}
      value={text}
      autoFocus
      placeholder={placeholder}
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
