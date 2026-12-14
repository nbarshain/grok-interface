import { useEffect, useRef, useState, type ReactNode } from 'react';
import { groupFollowups, newFollowup, personName } from '../data/followups';
import { groupTodos, PRIORITIES, priorityForKey, staleCount, type Todo } from '../data/todos';
import { clampListWidth, LIST_DEFAULT_WIDTH, loadListWidth, loadTodoPane, saveListWidth, saveTodoPane, type TodoPane } from '../data/todoPane';
import { dragResize } from '../dragResize';
import type { TodoActions } from '../useTodos';
import { TodoDetail } from './todos/TodoDetail';
import { TodoSection } from './todos/TodoSection';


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
  /** The Follow-ups tab: the same list grouped by person, without Quick Wins or stale nudges. */
  followups?: boolean;
  /** Follow-ups: asks Chief of Staff for meeting times about these (one, or all of a person's open ones). */
  onSchedule?: (scope: 'item' | 'person', person: string, items: Todo[]) => void;
  /** Follow-ups: opens Google Calendar next to the chat. */
  onOpenCalendar?: () => void;
}

export function TodosView({ todos, actions, reveal, chat, chatRequest, onOpenThread, followups = false, onSchedule, onOpenCalendar }: TodosViewProps) {
  const [text, setText] = useState('');
  const [person, setPerson] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [doneOpen, setDoneOpen] = useState(false);
  const [pane, setPane] = useState<TodoPane>(loadTodoPane);
  const [listWidth, setListWidth] = useState(loadListWidth);
  const viewRef = useRef<HTMLDivElement>(null);
  const groups = groupTodos(followups ? [] : todos);
  const people = groupFollowups(followups ? todos : []);
  const stale = followups ? 0 : staleCount(todos, new Date());
  const selected = todos.find((t) => t.id === selectedId) ?? null;
  // Both tabs stay mounted, so look only inside this one.
  const find = <T extends Element>(selector: string) => viewRef.current?.querySelector<T>(selector) ?? null;
  const rowSelector = (id: string) => `.todos-list .todo-row[data-todo-id="${CSS.escape(id)}"]`;
  const focusRow = (id: string) => requestAnimationFrame(() => find<HTMLElement>(rowSelector(id))?.focus());
  // Counts requests to focus the chat composer; the effect runs once the pane showing it has rendered.
  const [chatFocus, setChatFocus] = useState(0);
  useEffect(() => {
    if (chatFocus) find<HTMLElement>('.todo-pane-chat .composer textarea')?.focus();
  }, [chatFocus]);

  const choosePane = (next: TodoPane) => {
    setPane(next);
    saveTodoPane(next);
    if (next === 'chat') setChatFocus((n) => n + 1);
  };
  const select = (id: string) => {
    setSelectedId(id);
    if (pane !== 'detail') choosePane('detail');
  };

  useEffect(() => {
    if (!reveal) return;
    setSelectedId(reveal.id);
    requestAnimationFrame(() => find(rowSelector(reveal.id))?.scrollIntoView({ block: 'center' }));
    focusRow(reveal.id);
  }, [reveal]);

  useEffect(() => {
    if (chatRequest) choosePane('chat');
  }, [chatRequest]);

  const done = followups ? people.done : groups.done;
  const visible = [...groups.quick, ...PRIORITIES.flatMap((p) => groups[p]), ...people.people.flatMap((p) => p.items), ...(doneOpen ? done : [])];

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
        {followups ? (
          <div className="followup-add">
            <input className="todo-quick-add followup-add-person" value={person} placeholder="Person" list="followup-people" aria-label="Person" onChange={(e) => setPerson(e.target.value)} />
            <datalist id="followup-people">
              {people.people.map((p) => (
                <option key={p.person} value={p.person} />
              ))}
            </datalist>
            <input
              className="todo-quick-add"
              value={text}
              placeholder="Add a follow-up… (Enter)"
              aria-label="Follow-up"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                const item = newFollowup(person, text, new Date());
                if (!item) return;
                actions.insert(item);
                setText('');
              }}
            />
          </div>
        ) : (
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
        )}
        {stale > 0 && (
          <div className="todo-stale-count">
            {stale} {stale === 1 ? 'to-do' : 'to-dos'} untouched for 3+ days: still doing {stale === 1 ? 'it' : 'them'}?
          </div>
        )}
        <div className={`todo-sections${followups ? ' followup-people' : ''}`}>
          {followups ? (
            <>
              {people.people.map((p) => (
                <TodoSection key={p.person} kind="person" person={p.person} items={p.items} {...sectionProps} onSchedule={onSchedule && (() => onSchedule('person', p.person, p.items))} />
              ))}
              {people.people.length === 0 && <div className="todo-section-empty">No open follow-ups</div>}
            </>
          ) : (
            <>
              <TodoSection kind="quick" items={groups.quick} {...sectionProps} />
              {PRIORITIES.map((p) => (
                <TodoSection key={p} kind={p} items={groups[p]} {...sectionProps} />
              ))}
            </>
          )}
          <TodoSection kind="done" items={done} {...sectionProps} open={doneOpen} onToggleOpen={() => setDoneOpen((o) => !o)} />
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
        <div className="todo-pane-head">
          <div className="todo-pane-toggle" role="tablist" aria-label={followups ? 'Follow-up pane' : 'To-do pane'}>
            {(['detail', 'chat'] as const).map((p) => (
              <button key={p} type="button" role="tab" aria-selected={pane === p} className={pane === p ? 'active' : ''} title={p === 'chat' ? (followups ? 'Follow-up chat (⌘⇧C)' : 'To-do chat (⌘⇧C)') : undefined} onClick={() => choosePane(p)}>
                {p === 'detail' ? 'Detail' : 'Chat'}
              </button>
            ))}
          </div>
          {onOpenCalendar && (
            <button type="button" className="todo-quick-toggle todo-pane-calendar" title="Open Google Calendar (the week Chief of Staff last proposed, if any)" onClick={onOpenCalendar}>
              Calendar
            </button>
          )}
        </div>
        {pane === 'detail' && (
          <TodoDetail
            todo={selected}
            actions={actions}
            onOpenThread={onOpenThread}
            noun={followups ? 'follow-up' : 'to-do'}
            onSchedule={onSchedule && ((t) => onSchedule('item', personName(t), [t]))}
          />
        )}
        <div className="todo-pane-chat" hidden={pane !== 'chat'}>
          {chat}
        </div>
      </div>
    </div>
  );
}
