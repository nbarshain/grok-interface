import { useEffect, useRef, useState, type ReactNode } from 'react';
import { groupTodos, PRIORITIES, priorityForKey, staleCount, type Todo } from '../data/todos';
import { clampListWidth, LIST_DEFAULT_WIDTH, loadListWidth, loadTodoPane, saveListWidth, saveTodoPane, type TodoPane } from '../data/todoPane';
import { dragResize } from '../dragResize';
import type { TodoActions } from '../useTodos';
import { TodoDetail } from './todos/TodoDetail';
import { TodoSection } from './todos/TodoSection';

const focusRow = (id: string) => requestAnimationFrame(() => document.querySelector<HTMLElement>(`.todos-list .todo-row[data-todo-id="${CSS.escape(id)}"]`)?.focus());
const focusChat = () => requestAnimationFrame(() => document.querySelector<HTMLElement>('.todo-pane-chat .composer textarea')?.focus());

interface TodosViewProps {
  todos: Todo[];
  actions: TodoActions;
  /** A row to select and scroll to; seq changes on every request. */
  reveal: { id: string; seq: number } | null;
  /** The to-do chat's thread view; stays mounted while Detail shows. */
  chat: ReactNode;
  /** Switches to the chat and focuses its composer each time it changes (0: never asked). */
  chatRequest: number;
  onOpenThread: (link: { threadId: string; messageId?: string }) => void;
}

export function TodosView({ todos, actions, reveal, chat, chatRequest, onOpenThread }: TodosViewProps) {
  const [text, setText] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [doneOpen, setDoneOpen] = useState(false);
  const [pane, setPane] = useState<TodoPane>(loadTodoPane);
  const [listWidth, setListWidth] = useState(loadListWidth);
  const viewRef = useRef<HTMLDivElement>(null);
  const groups = groupTodos(todos);
  const stale = staleCount(todos, new Date());
  const selected = todos.find((t) => t.id === selectedId) ?? null;

  const choosePane = (next: TodoPane) => {
    setPane(next);
    saveTodoPane(next);
    if (next === 'chat') focusChat();
  };
  const select = (id: string) => {
    setSelectedId(id);
    if (pane !== 'detail') choosePane('detail');
  };

  useEffect(() => {
    if (!reveal) return;
    setSelectedId(reveal.id);
    requestAnimationFrame(() => document.querySelector(`.todos-list .todo-row[data-todo-id="${CSS.escape(reveal.id)}"]`)?.scrollIntoView({ block: 'center' }));
    focusRow(reveal.id);
  }, [reveal]);

  useEffect(() => {
    if (chatRequest) choosePane('chat');
  }, [chatRequest]);

  const visible = [...groups.quick, ...PRIORITIES.flatMap((p) => groups[p]), ...(doneOpen ? groups.done : [])];

  const onKeyDown = (e: React.KeyboardEvent) => {
    const target = e.target as HTMLElement;
    if (e.metaKey || e.ctrlKey || e.altKey || target.matches('input:not([type=checkbox]), textarea, select')) return;
    const index = visible.findIndex((t) => t.id === selectedId);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const next = visible[Math.max(0, Math.min(visible.length - 1, index + (e.key === 'ArrowDown' ? 1 : -1)))];
      if (!next) return;
      e.preventDefault();
      select(next.id);
      focusRow(next.id);
      return;
    }
    const current = visible[index];
    const priority = priorityForKey(e.key);
    if (current && priority && !current.done_at) {
      e.preventDefault();
      actions.setPriority(current.id, priority);
      focusRow(current.id);
    }
  };

  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = viewRef.current!.getBoundingClientRect();
    dragResize(e, listWidth, (x) => clampListWidth(x - box.left, box.width), setListWidth, saveListWidth);
  };

  const sectionProps = { actions, selectedId, onSelect: select, onOpen: select };

  return (
    <div className="todos-view" ref={viewRef}>
      <div className="todos-list" style={{ width: listWidth }} onKeyDown={onKeyDown}>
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
          <TodoSection kind="quick" items={groups.quick} {...sectionProps} />
          {PRIORITIES.map((p) => (
            <TodoSection key={p} kind={p} items={groups[p]} {...sectionProps} />
          ))}
          <TodoSection kind="done" items={groups.done} {...sectionProps} open={doneOpen} onToggleOpen={() => setDoneOpen((o) => !o)} />
        </div>
      </div>
      <div
        className="todos-divider"
        role="separator"
        aria-orientation="vertical"
        title="Drag to resize; double-click to reset"
        onPointerDown={startResize}
        onDoubleClick={() => {
          setListWidth(LIST_DEFAULT_WIDTH);
          saveListWidth(LIST_DEFAULT_WIDTH);
        }}
      />
      <div className="todo-pane">
        <div className="todo-pane-toggle" role="tablist" aria-label="To-do pane">
          {(['detail', 'chat'] as const).map((p) => (
            <button key={p} type="button" role="tab" aria-selected={pane === p} className={pane === p ? 'active' : ''} title={p === 'chat' ? 'To-do chat (⌘⇧C)' : undefined} onClick={() => choosePane(p)}>
              {p === 'detail' ? 'Detail' : 'Chat'}
            </button>
          ))}
        </div>
        {pane === 'detail' && <TodoDetail todo={selected} actions={actions} onOpenThread={onOpenThread} />}
        <div className="todo-pane-chat" hidden={pane !== 'chat'}>
          {chat}
        </div>
      </div>
    </div>
  );
}
