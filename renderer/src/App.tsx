import { useState, useEffect } from 'react';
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
    };
  }
}

export function App() {
  const [state, setState] = useState<AppState>(() => createInitialState());

  const totalDecisions = getTotalOpenDecisions(state);

  // Update badge whenever decision count changes
  useEffect(() => {
    console.log(`[Renderer] Badge update triggered, count: ${totalDecisions}`);
    if (window.grok?.setBadge) {
      window.grok.setBadge(totalDecisions);
    } else {
      console.log('[Renderer] window.grok.setBadge not available (browser mode)');
    }
  }, [totalDecisions]);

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
