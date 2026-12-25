import { useEffect, useMemo, useRef, useState } from 'react';
import { dropTodo, newTodo, parseQuickAdd, parseTodos, restoreTodo, updateTodo, type Priority, type Todo } from './data/todos';

export interface TodoActions {
  /** Quick-add text, with optional !u / !m / !l tokens; returns false when there's nothing to add. */
  add: (text: string) => boolean;
  /** Adds a ready-made to-do (e.g. from a chat message). */
  insert: (todo: Todo) => void;
  setPriority: (id: string, priority: Priority) => void;
  setDone: (id: string, done: boolean) => void;
  edit: (id: string, change: Partial<Pick<Todo, 'title' | 'description' | 'due' | 'quick' | 'took_over_10' | 'comments' | 'needs_attention'>> & { person?: string | null }) => void;
  /** "Still doing this?" → Keep: bumps updated_at only. */
  keep: (id: string) => void;
  /** Moves it to Dropped (dropped_at); App wraps this to offer Undo. */
  drop: (id: string) => void;
  /** Undo or Restore: back where it was, dropped_at cleared. */
  restore: (id: string) => void;
  /** "Took more than 10 min?" on a checked-off quick win; null skips. App wraps this to tell Chief of Staff. */
  answerQuick: (id: string, tookOver10: boolean | null) => void;
  /** Dragged within a section (data/todos.ts reorder); doesn't count as touching them. */
  setOrder: (changes: { id: string; order: number }[]) => void;
}

const api = (list: 'todos' | 'followups') =>
  list === 'todos'
    ? { load: window.grok?.loadTodos, save: window.grok?.saveTodos, onUpdate: window.grok?.onTodosUpdate }
    : { load: window.grok?.loadFollowups, save: window.grok?.saveFollowups, onUpdate: window.grok?.onFollowupsUpdate };

/**
 * The to-do list, kept in todos.json by main, or the follow-ups (to-dos with a person) in followups.json. App owns
 * one of each, so every view of a list shares the same state.
 */
export function useTodos(list: 'todos' | 'followups' = 'todos'): [Todo[], TodoActions] {
  const [todos, setTodos] = useState<Todo[]>([]);
  const loadedRef = useRef(false);
  const { load, save, onUpdate } = api(list);

  useEffect(() => {
    const done = (items: Todo[]) => {
      loadedRef.current = true;
      setTodos((prev) => [...items, ...prev.filter((t) => !items.some((i) => i.id === t.id))]);
    };
    if (!load) return done([]);
    load().then((data) => done(parseTodos(data)), () => done([]));
  }, []);

  useEffect(
    () =>
      onUpdate?.((data, removed = []) => {
        const items = parseTodos(data);
        // New bot items, or ones a bot changed; `removed`: dropped long enough ago that main purged them.
        setTodos((prev) => [...prev.filter((p) => !removed.includes(p.id)).map((p) => items.find((t) => t.id === p.id) ?? p), ...items.filter((t) => !prev.some((p) => p.id === t.id))]);
      }),
    [],
  );

  // Saved on every change, so nothing is lost if the app quits right after an edit; the file is small.
  useEffect(() => {
    if (loadedRef.current) save?.(todos).catch((err) => console.error(`[Renderer] Failed to save ${list}:`, err));
  }, [todos]);

  const actions = useMemo<TodoActions>(() => {
    const change = (id: string, c: Partial<Todo>) => setTodos((prev) => updateTodo(prev, id, c, new Date()));
    return {
      add: (text) => {
        const parsed = parseQuickAdd(text);
        if (!parsed) return false;
        setTodos((prev) => [...prev, newTodo(parsed.title, parsed.priority, new Date())]);
        return true;
      },
      insert: (todo) => setTodos((prev) => [...prev, todo]),
      setPriority: (id, priority) => change(id, { priority }),
      setDone: (id, done) => change(id, { done_at: done ? new Date().toISOString() : null, ...(done ? { needs_attention: false } : {}) }),
      edit: (id, c) => setTodos((prev) => updateTodo(prev, id, c, new Date())),
      keep: (id) => change(id, {}),
      drop: (id) => setTodos((prev) => dropTodo(prev, id, new Date())),
      restore: (id) => setTodos((prev) => restoreTodo(prev, id)),
      answerQuick: (id, tookOver10) => change(id, { took_over_10: tookOver10 }),
      setOrder: (changes) => setTodos((prev) => prev.map((t) => ({ ...t, ...changes.find((c) => c.id === t.id) }))),
    };
  }, []);

  return [todos, actions];
}
