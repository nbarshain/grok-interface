import { useEffect, useRef, useState, type ReactNode } from 'react';
import { groupFollowups, newFollowup, personName } from '../data/followups';
import { groupTodos, PRIORITIES, priorityForKey, staleCount, type Todo } from '../data/todos';
import { clampColumnWidth, COLUMNS, loadColumnWidth, loadDetailCollapsed, saveColumnWidth, saveDetailCollapsed, type Column } from '../data/todoPane';
import { dragResize } from '../dragResize';
import type { TodoActions } from '../useTodos';
import { TodoDetail } from './todos/TodoDetail';
import { TodoSection } from './todos/TodoSection';


interface TodosViewProps {
  todos: Todo[];
  actions: TodoActions;
  /** A row to select and scroll to; seq changes on every request. */
  reveal: { id: string; seq: number } | null;
  /** The to-do chat's thread view, in the Chat column. */
  chat: ReactNode;
  /** Focuses the chat composer each time it changes (0: never asked). */
  chatRequest: number;
  /** Collapses or expands Detail each time it changes (0: never asked). */
  detailToggleRequest: number;
  onOpenThread: (link: { threadId: string; messageId?: string }) => void;
  onNewChat: (todo: Todo) => void;
  onCheckProgress?: (todo: Todo) => void;
  /** The Follow-ups tab: the same list grouped by person, without Quick Wins or stale nudges. */
  followups?: boolean;
  /** Follow-ups: asks Chief of Staff for meeting times about these (one, or all of a person's open ones). */
  onSchedule?: (scope: 'item' | 'person', person: string, items: Todo[]) => void;
  /** Follow-ups: opens Google Calendar next to the chat. */
  onOpenCalendar?: () => void;
  /** To-do ids currently shown on Follow-ups, for the To-do tag. */
  todoIds?: ReadonlySet<string>;
  /** People already on the Follow-ups board. */
  people?: string[];
}

export function TodosView({ todos, actions, reveal, chat, chatRequest, detailToggleRequest, onOpenThread, onNewChat, onCheckProgress, followups = false, onSchedule, onOpenCalendar, todoIds, people: peopleNames = [] }: TodosViewProps) {
  const [text, setText] = useState('');
  const [person, setPerson] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [doneOpen, setDoneOpen] = useState(false);
  const [droppedOpen, setDroppedOpen] = useState(false);
  const [widths, setWidths] = useState(() => ({ list: loadColumnWidth('list'), detail: loadColumnWidth('detail') }));
  const [collapsed, setCollapsed] = useState(() => loadDetailCollapsed(followups));
  const viewRef = useRef<HTMLDivElement>(null);
  const groups = groupTodos(followups ? [] : todos);
  const people = groupFollowups(followups ? todos : []);
  const stale = followups ? 0 : staleCount(todos, new Date());
  const selected = todos.find((t) => t.id === selectedId && !t.dropped_at) ?? null;
  // Both tabs stay mounted, so look only inside this one.
  const find = <T extends Element>(selector: string) => viewRef.current?.querySelector<T>(selector) ?? null;
  const rowSelector = (id: string) => `.todos-list .todo-row[data-todo-id="${CSS.escape(id)}"]`;
  const focusRow = (id: string) => requestAnimationFrame(() => find<HTMLElement>(rowSelector(id))?.focus());
  // Waits a frame so a tab switch has shown this view; scrolls the chat into view when the tab scrolls sideways.
  useEffect(() => {
    if (!chatRequest) return;
    requestAnimationFrame(() => {
      find('.todo-pane-chat')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      find<HTMLElement>('.todo-pane-chat .composer textarea')?.focus({ preventScroll: true });
    });
  }, [chatRequest]);

  const toggleDetail = () =>
    setCollapsed((c) => {
      saveDetailCollapsed(followups, !c);
      return !c;
    });
  useEffect(() => {
    if (detailToggleRequest) toggleDetail();
  }, [detailToggleRequest]);

  const select = (id: string) => setSelectedId(id);
  // Clicking an item (or opening one from elsewhere) brings a collapsed Detail back to show it; arrow keys don't.
  const open = (id: string) => {
    setSelectedId(id);
    if (collapsed) toggleDetail();
  };

  useEffect(() => {
    if (!reveal) return;
    open(reveal.id);
    requestAnimationFrame(() => find(rowSelector(reveal.id))?.scrollIntoView({ block: 'center' }));
    focusRow(reveal.id);
  }, [reveal]);

  const done = followups ? people.done : groups.done;
  const dropped = followups ? people.dropped : groups.dropped;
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

  const setWidth = (column: Column, width: number) => setWidths((w) => ({ ...w, [column]: width }));
  // Drags the divider on the column's right edge; the column's own left edge moves with the sideways scroll.
  const divider = (column: Column, selector: string) => (
    <div
      className="todos-divider"
      role="separator"
      aria-orientation="vertical"
      title="Drag to resize; double-click to reset"
      onPointerDown={(e) => {
        const left = find(selector)!.getBoundingClientRect().left;
        dragResize(e, widths[column], (x) => clampColumnWidth(column, x - left), (w) => setWidth(column, w), (w) => saveColumnWidth(column, w));
      }}
      onDoubleClick={() => {
        setWidth(column, COLUMNS[column].initial);
        saveColumnWidth(column, COLUMNS[column].initial);
      }}
    />
  );
  const chevron = (d: string) => (
    <svg width="12" height="12" viewBox="0 0 10 10" aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
  const noun = followups ? 'follow-up' : 'to-do';

  const sectionProps = { actions, selectedId, onSelect: select, onOpen: open, todoIds, people: peopleNames };

  return (
    <div className="todos-view" ref={viewRef}>
      <div className="todos-list" style={{ width: widths.list }} onKeyDown={onKeyDown}>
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
            {stale} {stale === 1 ? 'to-do' : 'to-dos'} untouched long enough: still doing {stale === 1 ? 'it' : 'them'}?
          </div>
        )}
        <div className="todo-sections">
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
          {dropped.length > 0 && (
            <TodoSection kind="dropped" items={dropped} {...sectionProps} open={droppedOpen} onToggleOpen={() => setDroppedOpen((o) => !o)} />
          )}
        </div>
      </div>
      {divider('list', '.todos-list')}
      {collapsed ? (
        <button type="button" className="todo-detail-strip" title={`Show Detail (⌘⇧D)${selected ? `: ${selected.title}` : ''}`} aria-label="Show Detail" onClick={toggleDetail}>
          {chevron('M3.5 1.5 7 5l-3.5 3.5')}
          <span className="todo-detail-strip-label">Details</span>
        </button>
      ) : (
        <>
          <div className="todo-detail-column" style={{ width: widths.detail }}>
            <div className="todo-column-head">
              <span>Detail</span>
              <button type="button" className="todo-column-collapse" title="Collapse Detail (⌘⇧D)" aria-label="Collapse Detail" onClick={toggleDetail}>
                {chevron('M6.5 1.5 3 5l3.5 3.5')}
              </button>
            </div>
            <TodoDetail todo={selected} actions={actions} onOpenThread={onOpenThread} onNewChat={onNewChat} onCheckProgress={onCheckProgress} noun={noun} followups={followups} onSchedule={onSchedule && ((t) => onSchedule('item', personName(t), [t]))} />
          </div>
          {divider('detail', '.todo-detail-column')}
        </>
      )}
      <div className="todo-pane-chat">
        <div className="todo-column-head">
          <span title="Focus the composer: ⌘⇧C">{followups ? 'Follow-up chat' : 'To-do chat'}</span>
          {onOpenCalendar && (
            <button type="button" className="todo-quick-toggle" title="Open Google Calendar (the week Chief of Staff last proposed, if any)" onClick={onOpenCalendar}>
              Calendar
            </button>
          )}
        </div>
        {chat}
      </div>
    </div>
  );
}
