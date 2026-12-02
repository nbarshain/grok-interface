import { useState, useEffect, useRef } from 'react';
import { ThreadList } from './components/ThreadList';
import { ThreadView } from './components/ThreadView';
import { createInitialState, getThreadMessages, getOpenDecisionCount, getTotalOpenDecisions } from './data/store';
import type { AppState, Message } from './data/types';
import './App.css';

// Type for the Electron API exposed via preload
declare global {
  interface Window {
    grok?: {
      setBadge: (count: number) => void;
      loadState: () => Promise<{ threads: AppState['threads']; messages: AppState['messages'] } | null>;
      saveState: (data: { threads: AppState['threads']; messages: AppState['messages'] }) => Promise<void>;
    };
  }
}

export function App() {
  const [state, setState] = useState<AppState>(() => createInitialState());
  const saveTimeoutRef = useRef<number | null>(null);
  const [loaded, setLoaded] = useState(() => !window.grok?.loadState);

  const totalDecisions = getTotalOpenDecisions(state);

  useEffect(() => {
    if (!window.grok?.loadState) return;
    window.grok
      .loadState()
      .then((saved) => {
        if (saved) {
          setState((prev) => ({ ...prev, threads: saved.threads, messages: saved.messages }));
        }
      })
      .catch((err) => console.error('[Renderer] Failed to load state:', err))
      .finally(() => setLoaded(true));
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

  const handleSelectThread = (threadId: string) => {
    setState((prev) => {
      const updatedMessages = prev.messages.map((m) => {
        if (m.threadId === threadId && m.kind === 'fyi' && m.status.type === 'fyi' && !m.status.read) {
          return { ...m, status: { type: 'fyi' as const, read: true } };
        }
        return m;
      });

      return {
        ...prev,
        messages: updatedMessages,
        selectedThreadId: threadId,
      };
    });
  };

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

  const handleSendMessage = (text: string) => {
    if (!state.selectedThreadId || !text.trim()) return;

    const newMessage: Message = {
      id: `m${Date.now()}`,
      threadId: state.selectedThreadId,
      author: 'me',
      kind: 'chat',
      text: text.trim(),
      createdAt: Date.now(),
      status: { type: 'chat' },
    };

    setState((prev) => ({
      ...prev,
      messages: [
        ...prev.messages.map((m) => {
          // Mark all open decisions in this thread as answered (no specific choice)
          if (
            m.threadId === state.selectedThreadId &&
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
  };

  const handleAnswerDecision = (messageId: string, answer: string) => {
    setState((prev) => ({
      ...prev,
      messages: prev.messages.map((m) => {
        if (m.id === messageId && m.kind === 'decision' && m.status.type === 'decision') {
          return {
            ...m,
            status: { type: 'decision' as const, answered: true, choice: answer },
          };
        }
        return m;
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
    }
  };

  const selectedMessages = state.selectedThreadId
    ? getThreadMessages(state, state.selectedThreadId)
    : [];

  if (!loaded) return <div className="app" />;

  return (
    <div className="app">
      <ThreadList
        threads={state.threads}
        selectedThreadId={state.selectedThreadId}
        onSelectThread={handleSelectThread}
        onNewThread={handleNewThread}
        getDecisionCount={(threadId) => getOpenDecisionCount(state, threadId)}
        totalDecisions={totalDecisions}
      />
      <ThreadView
        messages={selectedMessages}
        onSendMessage={handleSendMessage}
        onAnswerDecision={handleAnswerDecision}
      />
    </div>
  );
}
