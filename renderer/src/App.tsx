import { useState, useEffect, useMemo, useRef, useCallback, lazy, Suspense } from 'react';
import { ThreadList } from './components/ThreadList';
import { orderThreads } from './data/orderThreads';
import { ThreadView } from './components/ThreadView';
import { SettingsPanel } from './components/SettingsPanel';
import type { MarkdownFile } from './components/MarkdownDrawer';
import { OPEN_RESULT, type OpenDiffResult } from './data/diffFiles';
import { attentionCounts, createInitialState, getThreadMessages } from './data/store';
import type { AppState, Message, ReplyRef, Thread, ThreadActivity } from './data/types';
import { formatMultiAnswer } from './data/decisions';
import { loadDrafts, saveDrafts, withDraft, type Drafts } from './data/drafts';
import { isThreadUnread, keepLocalUnread, setThreadUnread } from './data/unread';
import { outboundMessage } from './data/reply';
import { useStableCallback } from './useStableCallback';
import './App.css';

const RECENT_CONTEXT = 10;

const MarkdownDrawer = lazy(() => import('./components/MarkdownDrawer').then((m) => ({ default: m.MarkdownDrawer })));

function appendNew<T extends { id: string }>(existing: T[], incoming: T[]): T[] {
  const ids = new Set(existing.map((x) => x.id));
  return [...existing, ...incoming.filter((x) => !ids.has(x.id))];
}

// A manual rename may not have reached the main process yet, so named threads keep the local copy.
function upsertThreads(existing: Thread[], incoming: Thread[]): Thread[] {
  const byId = new Map(incoming.map((t) => [t.id, t]));
  return appendNew(
    existing.map((t) => {
      const next = byId.get(t.id);
      return t.named || !next ? t : keepLocalUnread(t, next);
    }),
    incoming
  );
}

export function App() {
  const [state, setState] = useState<AppState>(() => createInitialState());
  const saveTimeoutRef = useRef<number | null>(null);
  const [loaded, setLoaded] = useState(() => !window.grok?.loadState);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [markdownFile, setMarkdownFile] = useState<MarkdownFile | null>(null);
  // Remounts the drawer on every open, since MDXEditor only reads its markdown on mount.
  const [markdownOpenCount, setMarkdownOpenCount] = useState(0);
  const markdownDirtyRef = useRef(false);
  const handleMarkdownDirty = useCallback((dirty: boolean) => {
    markdownDirtyRef.current = dirty;
  }, []);
  // The composer owns its text; App keeps drafts in a ref and only re-renders when a thread gains or loses one.
  const draftsRef = useRef<Drafts>(loadDrafts());
  const [draftThreads, setDraftThreads] = useState(() => new Set(Object.keys(draftsRef.current).filter((id) => draftsRef.current[id].trim())));

  const setDraft = useStableCallback((threadId: string, text: string) => {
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

  const counts = useMemo(() => attentionCounts(state.messages), [state.messages]);
  const totalDecisions = counts.total;

  useEffect(() => {
    if (!window.grok?.loadState) return;
    window.grok
      .loadState()
      .then((saved) => {
        if (saved) {
          // A send interrupted by quitting never finished, so offer a retry.
          const messages = saved.messages.map((m) =>
            m.delivery === 'sending' ? { ...m, delivery: 'failed' as const } : m
          );
          setState((prev) => ({ ...prev, threads: saved.threads, messages }));
        }
      })
      .catch((err) => console.error('[Renderer] Failed to load state:', err))
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    return window.grok?.onInboxUpdate((update) => {
      setState((prev) => ({
        ...prev,
        threads: upsertThreads(prev.threads, update.threads),
        messages: appendNew(prev.messages, update.messages),
      }));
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

  const setDelivery = (messageId: string, delivery: Message['delivery']) => {
    setState((prev) => ({
      ...prev,
      messages: prev.messages.map((m) => (m.id === messageId ? { ...m, delivery } : m)),
    }));
  };

  const deliver = async (message: Message) => {
    if (!window.grok?.sendToBot) return;
    setDelivery(message.id, 'sending');
    const thread = state.threads.find((t) => t.id === message.threadId);
    const recent = getThreadMessages(state, message.threadId)
      .filter((m) => m.id !== message.id && m.createdAt <= message.createdAt)
      .slice(-RECENT_CONTEXT)
      .map((m) => ({ role: m.author === 'me' ? ('user' as const) : ('assistant' as const), text: m.text }));
    const result = await window.grok
      .sendToBot({
        thread_id: message.threadId,
        message: outboundMessage(message.text, message.replyTo),
        context: { thread_title: thread?.title ?? '', recent },
        ...(message.replyTo ? { reply_to: message.replyTo } : {}),
      })
      .catch(() => ({ ok: false }));
    setDelivery(message.id, result.ok ? 'sent' : 'failed');
  };

  const handleSelectThread = (threadId: string) => {
    setState((prev) => ({ ...setThreadUnread(prev, threadId, false), selectedThreadId: threadId }));
  };

  const handleSetUnread = (threadId: string, unread: boolean) => {
    setState((prev) => setThreadUnread(prev, threadId, unread));
  };

  // Marking the open thread unread sticks until Noah clicks into it or reselects it.
  const handleActivate = useStableCallback(() => {
    const threadId = state.selectedThreadId;
    if (threadId && isThreadUnread(state, threadId)) handleSetUnread(threadId, false);
  });

  const handleNewThread = () => {
    const newThread = {
      id: `t${Date.now()}`,
      title: 'New discussion',
      createdAt: Date.now(),
    };
    setState((prev) => ({
      ...prev,
      threads: [...prev.threads, newThread],
      selectedThreadId: newThread.id,
    }));
  };

  const postMessage = (threadId: string, text: string, answersDecisions: boolean, replyTo?: ReplyRef) => {
    const newMessage: Message = {
      id: `m${Date.now()}`,
      threadId,
      author: 'me',
      kind: 'chat',
      text,
      createdAt: Date.now(),
      status: { type: 'chat' },
      ...(replyTo ? { replyTo } : {}),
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
    void deliver(newMessage);
  };

  const handleSendMessage = useStableCallback((text: string, replyTo?: ReplyRef) => {
    if (!state.selectedThreadId || !text.trim()) return;
    setDraft(state.selectedThreadId, '');
    postMessage(state.selectedThreadId, text.trim(), true, replyTo);
  });

  // An automatic diff request isn't an answer, so open decisions and the composer draft stay as they are.
  const handleDiffFallback = useStableCallback((threadId: string, text: string) => postMessage(threadId, text, false));

  const handleOpenMarkdown = useStableCallback(async (fileName: string): Promise<OpenDiffResult> => {
    if (!window.grok?.readMarkdown) return { code: OPEN_RESULT.INVALID };
    if (markdownFile && markdownDirtyRef.current) {
      if (markdownFile.fileName === fileName) return { code: OPEN_RESULT.OK };
      if (!window.confirm(`Discard unsaved changes to ${markdownFile.fileName}?`)) return { code: OPEN_RESULT.OK };
    }
    const result = await window.grok.readMarkdown(fileName);
    if (result.code === OPEN_RESULT.OK && result.path !== undefined && result.content !== undefined) {
      markdownDirtyRef.current = false;
      setMarkdownFile({ fileName, path: result.path, content: result.content });
      setMarkdownOpenCount((n) => n + 1);
    }
    return result;
  });

  const handleAnswerDecision = useStableCallback((messageId: string, picks: string[], other?: string) => {
    const decision = state.messages.find((m) => m.id === messageId);
    if (!decision || (!picks.length && !other)) return;
    const answer = other ?? (decision.multi ? formatMultiAnswer(decision.options ?? [], picks) : picks[0]);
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

    if (state.selectedThreadId) {
      const responseMessage: Message = {
        id: `m${Date.now()}`,
        threadId: state.selectedThreadId,
        author: 'me',
        kind: 'chat',
        text: answer,
        createdAt: Date.now(),
        status: { type: 'chat' },
      };

      setState((prev) => ({
        ...prev,
        messages: [...prev.messages, responseMessage],
      }));
      void deliver(responseMessage);
    }
  });

  const handleRetry = useStableCallback((messageId: string) => {
    const message = state.messages.find((m) => m.id === messageId);
    if (message) void deliver(message);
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

  const handleRenameThread = useStableCallback((threadId: string, title: string) => {
    setState((prev) => ({
      ...prev,
      threads: prev.threads.map((t) => (t.id === threadId ? { ...t, title, named: true } : t)),
    }));
  });

  const isThreadEmpty = (threadId: string) => !state.messages.some((m) => m.threadId === threadId);
  const decisionCount = (threadId: string) => counts.byThread.get(threadId) ?? 0;
  const threadActivity = (threadId: string): ThreadActivity | undefined => {
    const last = getThreadMessages(state, threadId).reduce<Message | undefined>(
      (latest, m) => (latest === undefined || m.createdAt >= latest.createdAt ? m : latest),
      undefined,
    );
    if (last?.author === 'me') return last.delivery === 'sending' || last.delivery === 'sent' ? 'waiting' : undefined;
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

  if (!loaded) return <div className="app" />;

  return (
    <div className="app">
      <ThreadList
        threads={state.threads}
        selectedThreadId={state.selectedThreadId}
        onSelectThread={handleSelectThread}
        onNewThread={handleNewThread}
        onDeleteThread={handleDeleteThread}
        onOpenSettings={window.grok ? () => setSettingsOpen(true) : undefined}
        getDecisionCount={decisionCount}
        isEmpty={isThreadEmpty}
        getLastMessageAt={lastMessageAt}
        getActivity={threadActivity}
        hasDraft={(threadId) => draftThreads.has(threadId)}
        isUnread={(threadId) => isThreadUnread(state, threadId)}
        onSetUnread={handleSetUnread}
        totalDecisions={totalDecisions}
      />
      <ThreadView
        thread={selectedThread}
        messages={selectedMessages}
        onRenameThread={handleRenameThread}
        onDeleteThread={handleDeleteThread}
        onSendMessage={handleSendMessage}
        draft={state.selectedThreadId ? draftsRef.current[state.selectedThreadId] ?? '' : ''}
        onDraftChange={setDraft}
        onAnswerDecision={handleAnswerDecision}
        onRetry={handleRetry}
        onSetNotAddressed={handleSetNotAddressed}
        onDiffFallback={handleDiffFallback}
        onOpenMarkdown={handleOpenMarkdown}
        onActivate={handleActivate}
      />
      {markdownFile && (
        <Suspense fallback={null}>
          <MarkdownDrawer
            key={markdownOpenCount}
            file={markdownFile}
            onClose={() => {
              markdownDirtyRef.current = false;
              setMarkdownFile(null);
            }}
            onDirtyChange={handleMarkdownDirty}
          />
        </Suspense>
      )}
      {settingsOpen && <SettingsPanel onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
