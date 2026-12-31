import { Fragment, useState, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { ThreadList } from './components/ThreadList';
import { keepLocalPin, orderThreads } from './data/orderThreads';
import { ThreadView } from './components/ThreadView';
import { SettingsPanel } from './components/SettingsPanel';
import { MarkdownDrawer } from './components/MarkdownDrawer';
import { loadLastFile, saveLastFile, type MarkdownDoc } from './data/markdownDrawer';
import { appShortcut, digitShortcut, pastedDraft } from './data/shortcuts';
import { CHATS_PANELS, loadTab, saveTab, TABS, tabForKey, type ChatsPanelId, type TabId } from './data/tabs';
import { todoFromMessage, type Todo } from './data/todos';
import { followupAttentionCount, followupBoard, followupPeople, proposedDate, scheduleMessage } from './data/followups';
import { chatItems, checkProgressText, newChatDraft, FOLLOWUP_CHAT_ID, FOLLOWUP_CHAT_TOPIC, quickFeedbackPayload, TODO_CHAT_ID, TODO_CHAT_TOPIC } from './data/todoPane';
import type { Attachment } from './data/attachments';
import { batchPayload, retryDelayMs, SEND_HOLD_MS, sendTarget } from './data/sendHold';
import { forkFileNote } from './data/fork';
import { payloadReplyTo, replyFileNote } from './data/reply';
import { UrgentColumn } from './components/todos/UrgentColumn';
import { TabRail } from './components/TabRail';
import { TodosView } from './components/TodosView';
import { useTodos } from './useTodos';
import { attentionCounts, createInitialState, getThreadMessages, paneTabCount, ticketCounts } from './data/store';
import type { AppState, BotPayload, Message, ReplyRef, Thread, ThreadActivity, TicketFileStatus } from './data/types';
import { decisionAnswerText } from './data/decisions';
import { loadDrafts, saveDrafts, withDraft, type Drafts } from './data/drafts';
import { pruneStoredQuestionDrafts } from './data/questionDrafts';
import { isThreadUnread, keepLocalUnread, readReplies, setThreadUnread } from './data/unread';
import { replyRef } from './data/reply';
import { forkThread, startThreadFromMessage } from './data/fork';
import { formatAnswers, withAnswers, type KeyedAnswer } from './data/questionItems';
import { draftDiscardText, draftEditBlock, draftSendText, parseDrafts, unsharedDraftEdits, withDraftAction, withDraftEdit, type DraftAction } from './data/messageDrafts';
import { OPEN_RESULT } from './data/diffFiles';
import { fileWaits } from './data/fileWaits';
import { fileExistence } from './useFileExists';
import { fileApprovals } from './useFileApprovals';
import { startSlackUsers } from './useSlackUsers';
import { useStableCallback } from './useStableCallback';
import { ticketStatus, withFileStatus, withInboxFileStatuses } from './data/threadFiles';
import './App.css';

const noop = () => {};
/** Lands in dev.log as `[Renderer] error in <where>: ...`. */
function logError(where: string, err: unknown) {
  console.error(`[Renderer] ${where} failed:`, err);
  window.grok?.logError?.(where, err instanceof Error ? (err.stack ?? err.message) : String(err));
}
/** Never in state.threads, so they never show in Chats; each sends its own topic. */
const TODO_CHAT_THREAD: Thread = { id: TODO_CHAT_ID, title: 'To-do chat', createdAt: 0, named: true };
const FOLLOWUP_CHAT_THREAD: Thread = { id: FOLLOWUP_CHAT_ID, title: 'Follow-up chat', createdAt: 0, named: true };
const PANE_CHATS: Record<string, { thread: Thread; topic: BotPayload['topic'] }> = {
  [TODO_CHAT_ID]: { thread: TODO_CHAT_THREAD, topic: TODO_CHAT_TOPIC },
  [FOLLOWUP_CHAT_ID]: { thread: FOLLOWUP_CHAT_THREAD, topic: FOLLOWUP_CHAT_TOPIC },
};

function appendNew<T extends { id: string }>(existing: T[], incoming: T[]): T[] {
  const ids = new Set(existing.map((x) => x.id));
  return [...existing, ...incoming.filter((x) => !ids.has(x.id))];
}

// A manual rename may not have reached the main process yet, so named threads keep the local copy,
// unless CoS renamed them because Noah asked.
function upsertThreads(existing: Thread[], incoming: Thread[], renamed: string[] = []): Thread[] {
  const byId = new Map(incoming.map((t) => [t.id, t]));
  return appendNew(
    existing.map((t) => {
      const next = byId.get(t.id);
      if (!next || (t.named && !renamed.includes(t.id))) return t;
      const merged = keepLocalPin(t, keepLocalUnread(t, next));
      return t.forkedFrom ? { ...merged, forkedFrom: t.forkedFrom } : merged;
    }),
    incoming
  );
}

export function App() {
  const [state, setState] = useState<AppState>(() => createInitialState());
  const saveTimeoutRef = useRef<number | null>(null);
  const [loaded, setLoaded] = useState(() => !window.grok?.loadState);
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** diffRequest counts diff-chip clicks for the file already open, which switch it to the diff in place. */
  const [drawer, setDrawer] = useState<{ doc: MarkdownDoc; id: number; diffRequest?: number; approvalDiffRequest?: number } | null>(null);
  const drawerIdRef = useRef(0);
  // The composer owns its text; App keeps drafts in a ref and only re-renders when a thread gains or loses one.
  const draftsRef = useRef<Drafts>(loadDrafts());
  const [draftThreads, setDraftThreads] = useState(() => new Set(Object.keys(draftsRef.current).filter((id) => draftsRef.current[id].trim())));

  const setDraft = useStableCallback((threadId: string, text: string) => {
    // Typing in a thread with a held send restarts its hold.
    if (holdTimers.current.has(threadId)) hold(threadId);
    draftsRef.current = withDraft(draftsRef.current, threadId, text);
    saveDrafts(draftsRef.current);
    const has = !!text.trim();
    setDraftThreads((prev) => {
      if (prev.has(threadId) === has) return prev;
      const next = new Set(prev);
      if (has) next.add(threadId);
      else next.delete(threadId);
      return next;
    });
  });

  useEffect(() => {
    const onFocus = () =>
      setState((prev) => {
        let next = prev.selectedThreadId ? readReplies(prev, prev.selectedThreadId) : prev;
        if (tabRef.current === 'todos') next = setThreadUnread(next, TODO_CHAT_ID, false);
        if (tabRef.current === 'followups') next = setThreadUnread(next, FOLLOWUP_CHAT_ID, false);
        return next;
      });
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  // The to-do and follow-up chats live in their tabs, so Chats' list, search and badge leave them out.
  const chatMessages = useMemo(() => state.messages.filter((m) => !PANE_CHATS[m.threadId]), [state.messages]);
  const counts = useMemo(() => attentionCounts(chatMessages), [chatMessages]);
  const tickets = useMemo(() => ticketCounts(chatMessages, state.threads), [chatMessages, state.threads]);
  const totalDecisions = counts.total;
  const todoTabCount = useMemo(() => paneTabCount(state.messages.filter((m) => m.threadId === TODO_CHAT_ID)), [state.messages]);

  useEffect(() => startSlackUsers(), []);

  useEffect(() => {
    if (!window.grok?.loadState) return;
    // StrictMode loads twice; the second load must not replace messages sent since the first.
    let cancelled = false;
    window.grok
      .loadState()
      .then((saved) => {
        if (saved && !cancelled) {
          // A send interrupted by quitting never finished, so offer a retry.
          const messages = saved.messages.map((m) =>
            m.delivery === 'sending' ? { ...m, delivery: 'failed' as const } : m
          );
          setState((prev) => ({ ...prev, threads: saved.threads, messages }));
          pruneStoredQuestionDrafts(new Set(messages.map((m) => m.id)));
        }
      })
      .catch((err) => console.error('[Renderer] Failed to load state:', err))
      .finally(() => !cancelled && setLoaded(true));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return window.grok?.onInboxUpdate((update) => {
      setState((prev) => {
        const threads = withInboxFileStatuses(upsertThreads(prev.threads, update.threads, update.renamed), update.fileStatuses);
        const next = { ...prev, threads, messages: appendNew(prev.messages, update.messages) };
        if (!document.hasFocus()) return next;
        let seen = prev.selectedThreadId ? readReplies(next, prev.selectedThreadId) : next;
        if (tabRef.current === 'todos') seen = setThreadUnread(seen, TODO_CHAT_ID, false);
        if (tabRef.current === 'followups') seen = setThreadUnread(seen, FOLLOWUP_CHAT_ID, false);
        return seen;
      });
      void openFetchedFiles(update.messages);
      // A reply may come with Chief of Staff's edits to an approved file.
      void fileApprovals.refresh();
    });
  }, []);

  // Skip saves until the initial load settles, so sample data can't overwrite store.json.
  useEffect(() => {
    if (!loaded || !window.grok?.saveState) return;
    if (saveTimeoutRef.current !== null) {
      clearTimeout(saveTimeoutRef.current);
    }
    saveTimeoutRef.current = window.setTimeout(() => {
      window.grok?.saveState({ threads: state.threads, messages: state.messages }).catch((err) => {
        console.error('[Renderer] Failed to save state:', err);
      });
    }, 300);
  }, [state.threads, state.messages]);

  useEffect(() => {
    if (loaded && window.grok?.setBadge) {
      window.grok.setBadge(totalDecisions);
    }
  }, [loaded, totalDecisions]);

  const setDelivery = (ids: Set<string>, delivery: Message['delivery']) => {
    setState((prev) => ({
      ...prev,
      messages: prev.messages.map((m) => (ids.has(m.id) ? { ...m, delivery } : m)),
    }));
  };

  // A send goes to disk at once (main merges by id), not after the 300 ms save, so a reload or quit right after
  // Enter (Vite reloading, pkill on restart) can't lose it.
  const persistNow = (messages: Message[], threads: Thread[] = []) => {
    window.grok?.saveState({ threads, messages }).catch((err) => logError('save', err));
  };

  // Timers read the latest state, not the render they were set in.
  const stateRef = useRef(state);
  stateRef.current = state;
  const holdTimers = useRef(new Map<string, number>());
  const holdEnds = useRef(new Map<string, number>());
  const getHoldEnd = useStableCallback((threadId: string) => holdEnds.current.get(threadId));
  /** (Re)starts the thread's send hold; when it runs out, its held messages go as one POST. */
  const hold = (threadId: string, ms = SEND_HOLD_MS, retry?: (m: Message) => boolean) => {
    window.clearTimeout(holdTimers.current.get(threadId));
    holdTimers.current.set(threadId, window.setTimeout(() => void flush(threadId, retry), ms));
    holdEnds.current.set(threadId, Date.now() + ms);
  };
  /** Cancels the thread's held send: the messages leave the thread and store.json, and their texts are returned. */
  const handleUnsend = useStableCallback((messageId: string): Message[] => {
    const threadId = stateRef.current.messages.find((m) => m.id === messageId)?.threadId;
    if (!threadId) return [];
    const held = getThreadMessages(stateRef.current, threadId).filter((m) => m.author === 'me' && m.delivery === 'held');
    window.clearTimeout(holdTimers.current.get(threadId));
    holdTimers.current.delete(threadId);
    holdEnds.current.delete(threadId);
    const ids = new Set(held.map((m) => m.id));
    setState((prev) => ({ ...prev, messages: prev.messages.filter((m) => !ids.has(m.id)) }));
    window.grok?.unsendMessages([...ids]).catch((err) => logError('unsend', err));
    return held;
  });
  /** Any failure, thrown or not, leaves the batch marked failed (red, with Retry), never stuck or gone. */
  /** `retry` picks the failed messages that go along with the held ones. */
  const flush = async (threadId: string, retry?: (m: Message) => boolean) => {
    holdTimers.current.delete(threadId);
    holdEnds.current.delete(threadId);
    const current = stateRef.current;
    const threadMessages = getThreadMessages(current, threadId);
    const batch = threadMessages.filter((m) => m.author === 'me' && (m.delivery === 'held' || (m.delivery === 'failed' && !!retry?.(m))));
    if (!batch.length || !window.grok?.sendToBot) return;
    const ids = new Set(batch.map((m) => m.id));
    setDelivery(ids, 'sending');
    let ok: boolean | null = null;
    try {
      const paneChat = PANE_CHATS[threadId];
      const base = batchPayload(paneChat?.thread ?? current.threads.find((t) => t.id === threadId), threadMessages, batch);
      const items = threadId === TODO_CHAT_ID ? chatItems(listsRef.current.todos, false) : threadId === FOLLOWUP_CHAT_ID ? chatItems(listsRef.current.followupItems, true) : null;
      let payload: BotPayload = paneChat ? { ...base, context: { ...base.context, ...(items ? { items } : {}) }, topic: paneChat.topic } : base;
      if (base.replyMarkdown && payload.reply_to) {
        const saved = await window.grok.saveReplyContext?.(payload.reply_to.id, base.replyMarkdown);
        if (!saved || 'error' in saved) throw new Error(saved && 'error' in saved ? saved.error : 'reply context not saved');
        const { replyMarkdown: _reply, ...rest } = payload as BotPayload & { replyMarkdown?: string };
        payload = {
          ...rest,
          message: `${payload.message}\n\n${replyFileNote(payload.reply_to.from)}`,
          reply_context_file: saved.path,
          reply_to: payloadReplyTo({ ...payload.reply_to, text: base.replyMarkdown.trimEnd() }, saved.path),
        };
      }
      if (base.forkMarkdown) {
        const saved = await window.grok.saveForkContext?.(threadId, base.forkMarkdown);
        if (!saved || 'error' in saved) throw new Error(saved && 'error' in saved ? saved.error : 'fork context not saved');
        const { forkMarkdown: _markdown, ...rest } = payload as BotPayload & { forkMarkdown?: string };
        payload = {
          ...rest,
          message: `${payload.message}\n\n${forkFileNote(base.forked_from?.title ?? '', saved.path)}`,
          fork_context_file: saved.path,
        };
      }
      ok = (await window.grok.sendToBot(payload)).ok;
    } catch (err) {
      logError('send', err);
    }
    setDelivery(ids, ok ? 'sent' : 'failed');
    // A throw isn't the connection: no banner, and no auto-retry to throw again (Retry still works).
    if (ok === null) return;
    ids.forEach((id) => (ok ? failedNow.current.delete(id) : failedNow.current.add(id)));
    setOffline(!ok);
  };
  /** Failed since launch; only these retry on their own, so an old failed message never goes out unasked. */
  const failedNow = useRef(new Set<string>());
  /** One thread: everything unsent there goes out now. All threads: only what's held or failed since launch. */
  const retryUnsent = (threadId?: string) => {
    const retry = (m: Message) => (threadId ? m.threadId === threadId : failedNow.current.has(m.id));
    const unsent = stateRef.current.messages.filter((m) => m.delivery === 'held' || (m.delivery === 'failed' && retry(m)));
    new Set(unsent.map((m) => m.threadId)).forEach((id) => (!threadId || id === threadId) && hold(id, 0, retry));
  };

  // Held when the app quit or reloaded: send now.
  useEffect(() => {
    if (!loaded) return;
    new Set(state.messages.filter((m) => m.delivery === 'held').map((m) => m.threadId)).forEach((threadId) => hold(threadId, 0));
  }, [loaded]);

  const [offline, setOffline] = useState(false);
  const offlineRef = useRef(offline);
  offlineRef.current = offline;
  const retryAttempt = useRef(0);
  const retryNow = useStableCallback(() => retryUnsent());
  // A sync getting through again sends what failed while Chief of Staff was unreachable.
  useEffect(
    () =>
      window.grok?.onConnection?.((ok) => {
        if (ok && offlineRef.current) retryNow();
        setOffline(!ok);
      }),
    [retryNow],
  );
  useEffect(() => {
    if (!offline) retryAttempt.current = 0;
  }, [offline]);
  const hasFailed = state.messages.some((m) => m.delivery === 'failed' && failedNow.current.has(m.id));
  useEffect(() => {
    if (!offline || !hasFailed) return;
    const timer = window.setTimeout(() => {
      retryAttempt.current += 1;
      retryNow();
    }, retryDelayMs(retryAttempt.current));
    return () => window.clearTimeout(timer);
  }, [offline, hasFailed, retryNow]);

  const handleSelectThread = (threadId: string) => {
    setState((prev) => ({ ...setThreadUnread(prev, threadId, false), selectedThreadId: threadId }));
  };

  const [jump, setJump] = useState<{ messageId: string; seq: number } | null>(null);
  const handleOpenResult = (threadId: string, messageId: string) => {
    handleSelectThread(threadId);
    setJump((prev) => ({ messageId, seq: (prev?.seq ?? 0) + 1 }));
  };

  const handleAddTodo = useStableCallback((message: Message) => {
    todoActions.insert(todoFromMessage(message, new Date()));
    showToast('Added to Unsorted');
  });

  // Cmd+Shift+T: the message holding focus, else the one under the mouse (hidden tabs have neither).
  const addTodoFromActiveMessage = useStableCallback(() => {
    const el = document.activeElement?.closest('.message[data-message-id]') ?? document.querySelector('.message[data-message-id]:hover');
    const message = el && state.messages.find((m) => m.id === el.getAttribute('data-message-id'));
    if (message) handleAddTodo(message);
  });

  const openTodo = (id: string) => {
    selectTab('todos');
    setRevealTodo((prev) => ({ id, seq: (prev?.seq ?? 0) + 1 }));
  };

  const [todoChat, setTodoChat] = useState<{ seq: number; messageId?: string }>({ seq: 0 });
  const openTodoChat = (messageId?: string) => {
    selectTab('todos');
    setTodoChat((prev) => ({ seq: prev.seq + 1, messageId }));
  };

  const [detailToggle, setDetailToggle] = useState({ todos: 0, followups: 0 });
  const [followupChat, setFollowupChat] = useState<{ seq: number; messageId?: string }>({ seq: 0 });
  const openFollowupChat = (messageId?: string) => {
    selectTab('followups');
    setFollowupChat((prev) => ({ seq: prev.seq + 1, messageId }));
  };

  const openThreadLink = useStableCallback((link: { threadId: string; messageId?: string }) => {
    if (link.threadId === TODO_CHAT_ID) return openTodoChat(link.messageId);
    if (link.threadId === FOLLOWUP_CHAT_ID) return openFollowupChat(link.messageId);
    if (!state.threads.some((t) => t.id === link.threadId)) return showToast('That chat no longer exists');
    selectTab('chats');
    if (link.messageId) handleOpenResult(link.threadId, link.messageId);
    else handleSelectThread(link.threadId);
  });

  const handleSetUnread = (threadId: string, unread: boolean) => {
    setState((prev) => setThreadUnread(prev, threadId, unread));
  };

  // Marking the open thread unread sticks until Noah clicks into it or reselects it.
  const handleActivate = useStableCallback(() => {
    const threadId = state.selectedThreadId;
    if (threadId && isThreadUnread(state, threadId)) handleSetUnread(threadId, false);
  });

  const openNewThread = (thread: Thread) => {
    setState((prev) => ({ ...prev, threads: [...prev.threads, thread], selectedThreadId: thread.id }));
  };

  const [tab, setTab] = useState<TabId>(loadTab);
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const [todos, baseTodoActions] = useTodos();
  const [followups, baseFollowupActions] = useTodos('followups');
  const followupTabCount = useMemo(
    () => paneTabCount(state.messages.filter((m) => m.threadId === FOLLOWUP_CHAT_ID)) + followupAttentionCount(followups, todos),
    [state.messages, followups, todos],
  );
  const followupItems = useMemo(() => followupBoard(followups, todos), [followups, todos]);
  const todoIds = useMemo(() => new Set(todos.map((t) => t.id)), [todos]);
  const people = useMemo(() => followupPeople(followups, todos), [followups, todos]);
  // A held send goes out from a timer; it reads the lists as they are then.
  const listsRef = useRef({ todos, followups, followupItems });
  listsRef.current = { todos, followups, followupItems };
  const [toast, setToast] = useState<{ text: string; seq: number; undo?: () => void } | null>(null);
  const showToast = (text: string, undo?: () => void) => setToast((prev) => ({ text, undo, seq: (prev?.seq ?? 0) + 1 }));
  const todoActions = useMemo(
    () => ({
      ...baseTodoActions,
      drop: (id: string) => {
        baseTodoActions.drop(id);
        showToast('To-do dropped', () => baseTodoActions.restore(id));
      },
      answerQuick: (id: string, tookOver10: boolean | null) => {
        const todo = todos.find((t) => t.id === id);
        if (!todo) return;
        baseTodoActions.answerQuick(id, tookOver10);
        if (tookOver10 !== null) void window.grok?.sendToBot(quickFeedbackPayload(todo, tookOver10)).catch(() => {});
      },
    }),
    [baseTodoActions, todos],
  );
  const followupActions = useMemo(() => {
    const onTodo = (id: string) => listsRef.current.todos.some((t) => t.id === id);
    const pick = (id: string) => (onTodo(id) ? todoActions : baseFollowupActions);
    return {
      ...baseFollowupActions,
      setPriority: (id: string, priority: Parameters<typeof baseFollowupActions.setPriority>[1]) => pick(id).setPriority(id, priority),
      setDone: (id: string, done: boolean) => pick(id).setDone(id, done),
      edit: (id: string, change: Parameters<typeof baseFollowupActions.edit>[1]) => pick(id).edit(id, change),
      keep: (id: string) => pick(id).keep(id),
      restore: (id: string) => pick(id).restore(id),
      answerQuick: (id: string, tookOver10: boolean | null) => pick(id).answerQuick(id, tookOver10),
      setOrder: (changes: { id: string; order: number }[]) => {
        const todoChanges = changes.filter((c) => onTodo(c.id));
        const followupChanges = changes.filter((c) => !onTodo(c.id));
        if (todoChanges.length) todoActions.setOrder(todoChanges);
        if (followupChanges.length) baseFollowupActions.setOrder(followupChanges);
      },
      drop: (id: string) => {
        if (onTodo(id)) return todoActions.drop(id);
        baseFollowupActions.drop(id);
        showToast('Follow-up dropped', () => baseFollowupActions.restore(id));
      },
    };
  }, [baseFollowupActions, todoActions]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), toast.undo ? 5000 : 2000);
    return () => window.clearTimeout(timer);
  }, [toast]);
  const [revealTodo, setRevealTodo] = useState<{ id: string; seq: number } | null>(null);
  const selectTab = (id: TabId) => {
    setTab(id);
    saveTab(id);
    if (id === 'todos') setState((prev) => setThreadUnread(prev, TODO_CHAT_ID, false));
    if (id === 'followups') setState((prev) => setThreadUnread(prev, FOLLOWUP_CHAT_ID, false));
  };
  useEffect(() => {
    if (!loaded) return;
    if (tab === 'todos') setState((prev) => setThreadUnread(prev, TODO_CHAT_ID, false));
    if (tab === 'followups') setState((prev) => setThreadUnread(prev, FOLLOWUP_CHAT_ID, false));
  }, [loaded, tab]);

  const handleNewThread = useStableCallback((draft: string = '', title: string = 'New discussion') => {
    selectTab('chats');
    const id = `t${Date.now()}`;
    if (draft) setDraft(id, draft);
    openNewThread({ id, title, createdAt: Date.now() });
  });
  const handleTodoChat = useStableCallback((todo: Todo) => handleNewThread(newChatDraft(todo), todo.title));
  const handleCheckProgress = useStableCallback((todo: Todo) => {
    handleSendTodoChat(checkProgressText(todo));
    openTodoChat();
  });

  const handlePasteNewThread = useStableCallback(async () => {
    const clipboard = (await window.grok?.readClipboardText().catch(() => '')) ?? '';
    handleNewThread(pastedDraft(clipboard));
  });
  // Slack's "Send to Grok Interface" shortcut: same as Cmd+Shift+V with the message link. Registered only once the
  // saved threads are in, so loading them can't drop the new discussion.
  useEffect(() => {
    if (!loaded) return;
    return window.grok?.onSlackShortcut((link) => handleNewThread(pastedDraft(link)));
  }, [loaded, handleNewThread]);

  // Reopens the last file opened in the drawer (kept across restarts); does nothing if it's open or gone.
  const openLastFile = useStableCallback(async () => {
    const last = loadLastFile();
    if (drawer || !last || !window.grok?.readMarkdown) return;
    const result = await window.grok.readMarkdown(last.fileName).catch(() => null);
    if (result?.code !== OPEN_RESULT.OK || typeof result.text !== 'string') return;
    selectTab('chats');
    handleOpenMarkdown({ ...last, text: result.text, current: result.current, backupPath: result.backupPath });
  });

  const handleForkThread = useStableCallback((messageId: string) => {
    const fork = forkThread(state, messageId, Date.now());
    if (fork) openNewThread(fork);
  });
  const handleStartNewThread = useStableCallback((messageId: string) => {
    const origin = PANE_CHATS[state.messages.find((m) => m.id === messageId)?.threadId ?? ''];
    if (!origin) return;
    const thread = startThreadFromMessage(state, messageId, Date.now(), { threadId: origin.thread.id, title: origin.thread.title });
    if (!thread) return;
    selectTab('chats');
    openNewThread(thread);
  });
  const openForkOrigin = (threadId: string) => {
    if (threadId === TODO_CHAT_ID) return openTodoChat();
    if (threadId === FOLLOWUP_CHAT_ID) return openFollowupChat();
    handleSelectThread(threadId);
  };

  const postMessage = (threadId: string, text: string, answersDecisions: boolean, replyTo?: ReplyRef, answersFor?: string, schedule?: Message['schedule'], attachments: Attachment[] = []) => {
    const newMessage: Message = {
      id: `m${Date.now()}`,
      threadId,
      author: 'me',
      kind: 'chat',
      text,
      createdAt: Date.now(),
      status: { type: 'chat' },
      delivery: 'held',
      ...(replyTo ? { replyTo } : {}),
      ...(answersFor ? { answersFor } : {}),
      ...(schedule ? { schedule } : {}),
      ...(attachments.length ? { attachments } : {}),
    };

    setState((prev) => ({
      ...prev,
      messages: [
        ...prev.messages.map((m) => {
          // Mark all open decisions in this thread as answered (no specific choice)
          if (
            answersDecisions &&
            m.threadId === threadId &&
            m.kind === 'decision' &&
            m.status.type === 'decision' &&
            !m.status.answered
          ) {
            return { ...m, status: { type: 'decision' as const, answered: true, choice: undefined } };
          }
          return m;
        }),
        newMessage,
      ],
    }));
    persistNow([newMessage]);
    hold(threadId);
  };

  /** True once the message is in state (held); the composer clears only then, so a failure keeps the text. */
  const sendIn = (threadId: string, text: string, replyTo?: ReplyRef, attachments: Attachment[] = [], keepDraft?: boolean): boolean => {
    if (!text.trim() && !attachments.length) return false;
    try {
      const edits = keepDraft ? [] : unsharedDraftEdits(state.messages, threadId);
      if (edits.length) {
        setState((prev) => ({
          ...prev,
          messages: prev.messages.map((m) => edits.reduce((msg, e) => (e.messageId === msg.id ? withDraftEdit(msg, e.key, e.text, true) : msg), m)),
        }));
      }
      const blocks = edits.map((e) => `${draftEditBlock(e.text)}\n\n`).join('');
      postMessage(threadId, blocks + text.trim(), true, replyTo, undefined, undefined, attachments);
      if (!keepDraft) setDraft(threadId, '');
      return true;
    } catch (err) {
      logError('send', err);
      return false;
    }
  };
  const handleSendMessage = useStableCallback((text: string, replyTo?: ReplyRef, attachments?: Attachment[], keepDraft?: boolean) => {
    const target = sendTarget(state.threads, state.selectedThreadId, Date.now());
    if (target.newThread) {
      openNewThread(target.newThread);
      persistNow([], [target.newThread]);
    }
    return sendIn(target.threadId, text, replyTo, attachments, keepDraft);
  });
  const handleSendTodoChat = useStableCallback((text: string, replyTo?: ReplyRef, attachments?: Attachment[], keepDraft?: boolean) => sendIn(TODO_CHAT_ID, text, replyTo, attachments, keepDraft));
  const handleSendFollowupChat = useStableCallback((text: string, replyTo?: ReplyRef, attachments?: Attachment[], keepDraft?: boolean) => sendIn(FOLLOWUP_CHAT_ID, text, replyTo, attachments, keepDraft));
  const sendBro = useStableCallback(() => {
    const tab = tabRef.current;
    if (tab === 'todos') return handleSendTodoChat('/bro', undefined, undefined, true);
    if (tab === 'followups') return handleSendFollowupChat('/bro', undefined, undefined, true);
    if (!stateRef.current.selectedThreadId) return false;
    return handleSendMessage('/bro', undefined, undefined, true);
  });
  // Capture phase, so these work from the composer and the drawer's editors too (Cmd+] is the drawer's own).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tabDef = tabForKey(digitShortcut(e));
      if (tabDef) {
        e.preventDefault();
        e.stopPropagation();
        selectTab(tabDef.id);
        return;
      }
      const shortcut = appShortcut(e);
      if (!shortcut || shortcut === 'close-file') return;
      // Drawer editors keep Cmd+B for bold.
      if (shortcut === 'send-bro' && document.activeElement?.closest('.markdown-drawer')) return;
      e.preventDefault();
      e.stopPropagation();
      if (shortcut === 'new-thread') handleNewThread();
      else if (shortcut === 'paste-new-thread') void handlePasteNewThread();
      else if (shortcut === 'message-to-todo') addTodoFromActiveMessage();
      // On the Follow-ups tab it opens that tab's chat instead.
      else if (shortcut === 'todo-chat') (tabRef.current === 'followups' ? openFollowupChat : openTodoChat)();
      else if (shortcut === 'send-bro') sendBro();
      else if (shortcut === 'toggle-detail') {
        const tab = tabRef.current;
        if (tab === 'todos' || tab === 'followups') setDetailToggle((t) => ({ ...t, [tab]: t[tab] + 1 }));
      }
      else void openLastFile();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [handleNewThread, handlePasteNewThread, addTodoFromActiveMessage, openLastFile, sendBro]);
  // "Schedule call" / "Schedule meeting": a normal send in the follow-up chat (hold, retry, Not sent), shown there.
  const handleSchedule = useStableCallback((scope: 'item' | 'person', person: string, items: Todo[]) => {
    if (!items.length) return;
    const { text, schedule } = scheduleMessage(scope, person, items);
    postMessage(FOLLOWUP_CHAT_ID, text, true, undefined, undefined, schedule);
    openFollowupChat();
  });
  const handleOpenCalendar = useStableCallback(() => {
    const reply = [...getThreadMessages(state, FOLLOWUP_CHAT_ID)].reverse().find((m) => m.author === 'bot');
    void window.grok?.openCalendarWeek(reply ? proposedDate(reply.text, new Date()) : null).catch((err) => logError('calendar', err));
  });

  // An automatic diff request isn't an answer, so open decisions and the composer draft stay as they are.
  const handleDiffFallback = useStableCallback((threadId: string, text: string) => postMessage(threadId, text, false));

  // A bot reply in a thread that asked for a missing file is the cue to look for it once. It opens in the drawer only
  // while Noah is still in that thread and no other file is open; otherwise its link just turns back to normal.
  const openFetchedFiles = useStableCallback(async (messages: Message[]) => {
    const replied = messages.filter((m) => m.author !== 'me').map((m) => m.threadId);
    for (const { fileName, threadId } of fileWaits.due(replied)) {
      const result = await window.grok?.readMarkdown(fileName).catch(() => null);
      if (result?.code !== OPEN_RESULT.OK || typeof result.text !== 'string') continue;
      fileWaits.done(fileName);
      void fileExistence.recheck(fileName);
      const busy = drawer && drawer.doc.fileName !== fileName;
      if (state.selectedThreadId === threadId && !busy) handleOpenMarkdown({ fileName, threadId, text: result.text, current: result.current, backupPath: result.backupPath });
    }
  });

  // Clicking the file that's already open keeps its unsaved edits instead of reloading it.
  const handleOpenMarkdown = useStableCallback((doc: MarkdownDoc) => {
    saveLastFile(doc);
    setDrawer((prev) => {
      if (!prev || prev.doc.fileName !== doc.fileName) return { doc, id: ++drawerIdRef.current };
      if (doc.startInApprovalDiff) return { ...prev, approvalDiffRequest: (prev.approvalDiffRequest ?? 0) + 1 };
      return doc.startInDiff ? { ...prev, diffRequest: (prev.diffRequest ?? 0) + 1 } : prev;
    });
  });
  const handleDrawerClose = useStableCallback((id: number) => {
    setDrawer((prev) => (prev?.id === id ? null : prev));
  });

  const handleAnswerDecision = useStableCallback((messageId: string, picks: string[], other?: string) => {
    const decision = state.messages.find((m) => m.id === messageId);
    if (!decision || (!picks.length && !other)) return;
    const answer = decisionAnswerText(decision, picks, other);
    const status = other
      ? { type: 'decision' as const, answered: true, other }
      : decision.multi
        ? { type: 'decision' as const, answered: true, choices: picks }
        : { type: 'decision' as const, answered: true, choice: picks[0] };
    setState((prev) => ({
      ...prev,
      messages: prev.messages.map((m) => {
        if (m.id !== messageId || m.kind !== 'decision' || m.status.type !== 'decision') return m;
        const { notAddressed: _, ...rest } = m;
        return { ...rest, status };
      }),
    }));

    const responseMessage: Message = {
      id: `m${Date.now()}`,
      threadId: decision.threadId,
      author: 'me',
      kind: 'chat',
      text: answer,
      createdAt: Date.now(),
      status: { type: 'chat' },
      replyTo: replyRef(decision),
      delivery: 'held',
    };

    setState((prev) => ({
      ...prev,
      messages: [...prev.messages, responseMessage],
    }));
    persistNow([responseMessage]);
    hold(decision.threadId);
  });

  // "Send now" on a held message, or Retry on a failed one: everything unsent in that thread goes out together, now.
  const handleRetry = useStableCallback((messageId: string) => {
    const message = state.messages.find((m) => m.id === messageId);
    if (message) retryUnsent(message.threadId);
  });

  const handleSetNotAddressed = useStableCallback((messageId: string, flagged: boolean) => {
    setState((prev) => ({
      ...prev,
      messages: prev.messages.map((m) => {
        if (m.id !== messageId) return m;
        const { notAddressed: _, markedAddressed: __, ...rest } = m;
        return flagged ? { ...rest, notAddressed: true } : { ...rest, markedAddressed: true };
      }),
    }));
  });

  // Answering a bot's list questions isn't a reply to its open decisions, so those stay open.
  const handleAnswerQuestions = useStableCallback((messageId: string, answers: KeyedAnswer[]) => {
    const source = state.messages.find((m) => m.id === messageId);
    if (!source || !answers.length) return;
    const recorded = Object.fromEntries(answers.map((a) => [a.key, a.answer]));
    setState((prev) => ({
      ...prev,
      messages: prev.messages.map((m) => (m.id === messageId ? withAnswers(m, recorded) : m)),
    }));
    postMessage(source.threadId, formatAnswers(answers), false, replyRef(source), source.id);
  });

  const handleDraftAction = useStableCallback((messageId: string, key: string, action: DraftAction) => {
    const source = state.messages.find((m) => m.id === messageId);
    if (!source || source.draftActions?.[key]) return;
    const { drafts } = parseDrafts(source.text);
    const draft = drafts.find((d) => d.key === key);
    if (!draft) return;
    setState((prev) => ({
      ...prev,
      messages: prev.messages.map((m) => (m.id === messageId ? withDraftAction(m, key, action) : m)),
    }));
    const text = action.action === 'send' ? draftSendText(draft, action.text) : draftDiscardText(draft, drafts.length);
    postMessage(source.threadId, text, false, replyRef(source));
  });

  const handleDraftEdit = useStableCallback((messageId: string, key: string, text: string) => {
    setState((prev) => ({
      ...prev,
      messages: prev.messages.map((m) => (m.id === messageId ? withDraftEdit(m, key, text) : m)),
    }));
  });

  // Only shows Chief of Staff the edit; never a send.
  const handleShareDraftEdit = useStableCallback((messageId: string, key: string, text: string, comment: string) => {
    const source = state.messages.find((m) => m.id === messageId);
    if (!source || source.draftActions?.[key]?.action === 'send') return;
    setState((prev) => ({
      ...prev,
      messages: prev.messages.map((m) => (m.id === messageId ? withDraftEdit(m, key, text, true) : m)),
    }));
    postMessage(source.threadId, draftEditBlock(text, comment), false);
  });

  const handleRenameThread = useStableCallback((threadId: string, title: string) => {
    setState((prev) => ({
      ...prev,
      threads: prev.threads.map((t) => (t.id === threadId ? { ...t, title, named: true } : t)),
    }));
  });

  const handleSetPinned = useStableCallback((threadId: string, pinned: boolean) => {
    setState((prev) => ({
      ...prev,
      threads: prev.threads.map((t) => {
        if (t.id !== threadId) return t;
        if (pinned) return { ...t, pinned: true };
        const { pinned: _, ...rest } = t;
        return rest;
      }),
    }));
  });

  const handleSetFileStatus = useStableCallback((threadId: string, fileName: string, status: TicketFileStatus) => {
    setState((prev) => ({ ...prev, threads: prev.threads.map((t) => (t.id === threadId ? withFileStatus(t, fileName, status, Date.now()) : t)) }));
  });

  const isThreadEmpty = (threadId: string) => !state.messages.some((m) => m.threadId === threadId);
  const decisionCount = (threadId: string) => counts.byThread.get(threadId) ?? 0;
  const ticketCount = (threadId: string) => tickets.byThread.get(threadId) ?? 0;
  const threadActivity = (threadId: string): ThreadActivity | undefined => {
    const last = getThreadMessages(state, threadId).reduce<Message | undefined>(
      (latest, m) => (latest === undefined || m.createdAt >= latest.createdAt ? m : latest),
      undefined,
    );
    if (last?.author === 'me') return last.delivery === 'held' || last.delivery === 'sending' || last.delivery === 'sent' ? 'waiting' : undefined;
    return last?.botStatus;
  };
  const lastMessageAt = (threadId: string) =>
    state.messages.reduce<number | undefined>(
      (latest, m) => (m.threadId === threadId && (latest === undefined || m.createdAt > latest) ? m.createdAt : latest),
      undefined,
    );

  const handleDeleteThread = useStableCallback((threadId: string) => {
    if (!isThreadEmpty(threadId)) return;
    const ordered = orderThreads(state.threads, decisionCount, lastMessageAt);
    const index = ordered.findIndex((t) => t.id === threadId);
    const neighbour = ordered[index + 1] ?? ordered[index - 1] ?? null;
    setState((prev) => ({
      ...prev,
      threads: prev.threads.filter((t) => t.id !== threadId),
      selectedThreadId:
        prev.selectedThreadId === threadId ? neighbour?.id ?? null : prev.selectedThreadId,
    }));
    setDraft(threadId, '');
    window.grok?.deleteThread(threadId).catch((err) => console.error('[Renderer] Failed to delete thread:', err));
  });

  const selectedThread = state.threads.find((t) => t.id === state.selectedThreadId) ?? null;
  const selectedMessages = useMemo(
    () => (state.selectedThreadId ? getThreadMessages(state, state.selectedThreadId) : []),
    [state.messages, state.selectedThreadId],
  );
  const todoChatMessages = useMemo(() => getThreadMessages(state, TODO_CHAT_ID), [state.messages]);
  const followupChatMessages = useMemo(() => getThreadMessages(state, FOLLOWUP_CHAT_ID), [state.messages]);

  if (!loaded) return <div className="app" />;

  const chatPanels: Record<ChatsPanelId, ReactNode> = {
    threads: (
      <ThreadList
        threads={state.threads}
        selectedThreadId={state.selectedThreadId}
        onSelectThread={handleSelectThread}
        onNewThread={handleNewThread}
        onDeleteThread={handleDeleteThread}
        onOpenSettings={window.grok ? () => setSettingsOpen(true) : undefined}
        getDecisionCount={decisionCount}
        getTicketCount={ticketCount}
        isEmpty={isThreadEmpty}
        getLastMessageAt={lastMessageAt}
        getActivity={threadActivity}
        hasDraft={(threadId) => draftThreads.has(threadId)}
        isUnread={(threadId) => isThreadUnread(state, threadId)}
        onSetUnread={handleSetUnread}
        onSetPinned={handleSetPinned}
        messages={chatMessages}
        onOpenResult={handleOpenResult}
      />
    ),
    thread: (
      <ThreadView
        thread={selectedThread}
        messages={selectedMessages}
        onRenameThread={handleRenameThread}
        onSetFileStatus={handleSetFileStatus}
        onDeleteThread={handleDeleteThread}
        onSendMessage={handleSendMessage}
        draft={state.selectedThreadId ? draftsRef.current[state.selectedThreadId] ?? '' : ''}
        onDraftChange={setDraft}
        onAnswerDecision={handleAnswerDecision}
        onRetry={handleRetry}
        onUnsend={handleUnsend}
        getHoldEnd={getHoldEnd}
        onSetNotAddressed={handleSetNotAddressed}
        onAnswerQuestions={handleAnswerQuestions}
        onDraftAction={handleDraftAction}
        onDraftEdit={handleDraftEdit}
        onShareDraftEdit={handleShareDraftEdit}
        onDiffFallback={handleDiffFallback}
        onOpenMarkdown={handleOpenMarkdown}
        onActivate={handleActivate}
        onForkThread={handleForkThread}
        onOpenThread={openForkOrigin}
        jumpTo={jump}
        onAddTodo={handleAddTodo}
      />
    ),
    file: drawer && (
      <MarkdownDrawer
        key={drawer.id}
        doc={drawer.doc}
        diffRequest={drawer.diffRequest ?? 0}
        approvalDiffRequest={drawer.approvalDiffRequest ?? 0}
        fileStatus={ticketStatus(state.threads.find((t) => t.id === drawer.doc.threadId)?.fileStatuses, drawer.doc.fileName)}
        onSetFileStatus={(status) => handleSetFileStatus(drawer.doc.threadId, drawer.doc.fileName, status)}
        onClose={() => handleDrawerClose(drawer.id)}
        onDiffFallback={handleDiffFallback}
      />
    ),
    // The open file takes the Urgent column's place; Urgent comes back when it closes.
    urgent: !drawer && <UrgentColumn todos={todos} actions={todoActions} onOpenTodo={openTodo} />,
  };
  const chats = (
    <>
      {CHATS_PANELS.map((id) => (
        <Fragment key={id}>{chatPanels[id]}</Fragment>
      ))}
    </>
  );
  // Anything that opens in Chats (a file, a fork, another thread) switches tabs.
  const inChats =
    <A extends unknown[]>(fn: (...args: A) => void) =>
    (...args: A) => {
      selectTab('chats');
      fn(...args);
    };
  const paneChatView = (thread: Thread, messages: Message[], onSend: typeof handleSendTodoChat, open: { seq: number; messageId?: string }, emptyText: string) => (
    <ThreadView
      embedded
      emptyText={emptyText}
      thread={thread}
      messages={messages}
      onRenameThread={noop}
      onDeleteThread={noop}
      onSendMessage={onSend}
      draft={draftsRef.current[thread.id] ?? ''}
      onDraftChange={setDraft}
      onAnswerDecision={handleAnswerDecision}
      onRetry={handleRetry}
      onUnsend={handleUnsend}
      getHoldEnd={getHoldEnd}
      onSetNotAddressed={handleSetNotAddressed}
      onAnswerQuestions={handleAnswerQuestions}
      onDraftAction={handleDraftAction}
      onDraftEdit={handleDraftEdit}
      onShareDraftEdit={handleShareDraftEdit}
      onDiffFallback={handleDiffFallback}
      onOpenMarkdown={inChats(handleOpenMarkdown)}
      onActivate={noop}
      onForkThread={handleStartNewThread}
      forkMenuLabel="Start a new chat"
      onOpenThread={inChats(handleSelectThread)}
      jumpTo={open.messageId ? { messageId: open.messageId, seq: open.seq } : null}
      onAddTodo={handleAddTodo}
    />
  );
  const views: Record<TabId, ReactNode> = {
    todos: (
      <TodosView
        todos={todos}
        actions={todoActions}
        reveal={revealTodo}
        chat={paneChatView(TODO_CHAT_THREAD, todoChatMessages, handleSendTodoChat, todoChat, 'Ask Chief of Staff to add or refine to-dos')}
        chatRequest={todoChat.seq}
        detailToggleRequest={detailToggle.todos}
        onOpenThread={openThreadLink}
        onNewChat={handleTodoChat}
        onCheckProgress={handleCheckProgress}
        people={people}
      />
    ),
    chats,
    followups: (
      <TodosView
        followups
        todos={followupItems}
        actions={followupActions}
        todoIds={todoIds}
        people={people}
        reveal={null}
        chat={paneChatView(FOLLOWUP_CHAT_THREAD, followupChatMessages, handleSendFollowupChat, followupChat, 'Ask Chief of Staff to add, change or explain follow-ups')}
        chatRequest={followupChat.seq}
        detailToggleRequest={detailToggle.followups}
        onOpenThread={openThreadLink}
        onNewChat={handleTodoChat}
        onSchedule={handleSchedule}
        onOpenCalendar={handleOpenCalendar}
      />
    ),
  };

  // Inactive panels stay mounted (hidden), so Chats keeps its scroll, composer and drawer while away.
  return (
    <div className="app">
      {offline && (
        <div className="connection-banner" role="status">
          Can't reach Chief of Staff, messages will retry
          <button type="button" className="connection-retry" onClick={retryNow}>
            Retry now
          </button>
        </div>
      )}
      <TabRail tabs={TABS} active={tab} onSelect={selectTab} badges={{ chats: totalDecisions, todos: todoTabCount, followups: followupTabCount }} />
      {TABS.map((t) => (
        <div key={t.id} className="tab-panel" hidden={t.id !== tab}>
          {views[t.id]}
        </div>
      ))}
      {settingsOpen && <SettingsPanel onClose={() => setSettingsOpen(false)} />}
      {toast && (
        <div key={toast.seq} className={`toast${toast.undo ? ' has-action' : ''}`} role="status">
          {toast.text}
          {toast.undo && (
            <button
              type="button"
              className="toast-action"
              onClick={() => {
                toast.undo?.();
                setToast(null);
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
