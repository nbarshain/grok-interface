import { useEffect, useMemo, useRef, useState } from 'react';
import type { Message, Thread } from '../data/types';
import { SEARCH_LIMIT, searchMessages } from '../data/search';

const DEBOUNCE_MS = 100;

interface ThreadSearchProps {
  threads: Thread[];
  messages: Message[];
  onOpenResult: (threadId: string, messageId: string) => void;
  /** While there's a query, the results replace the thread list. */
  children: React.ReactNode;
}

const isSearchShortcut = (e: KeyboardEvent) =>
  (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && (e.key.toLowerCase() === 'f' || e.key.toLowerCase() === 'k');

export function ThreadSearch({ threads, messages, onOpenResult, children }: ThreadSearchProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setQuery(text), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  // Bubble phase, so the drawer's find bar and Monaco keep Cmd+F while they handle it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !isSearchShortcut(e)) return;
      e.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const result = useMemo(() => searchMessages(query, messages, threads), [query, messages, threads]);
  const searching = query.trim() !== '' && text.trim() !== '';

  return (
    <>
      <div className="thread-search">
        <input
          ref={inputRef}
          className="thread-search-input"
          type="search"
          placeholder="Search messages (⌘F)"
          aria-label="Search messages"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return;
            if (text) {
              setText('');
              setQuery('');
            } else e.currentTarget.blur();
          }}
        />
      </div>
      {searching ? (
        <div className="thread-items search-results" role="list" aria-label="Search results">
          {result.groups.length === 0 && <div className="search-empty">No messages match</div>}
          {result.groups.map((group) => (
            <div key={group.threadId} className="thread-group">
              <div className="thread-group-title search-thread-title">{group.title}</div>
              {group.hits.map((hit) => (
                <button key={hit.messageId} type="button" role="listitem" className="search-hit" onClick={() => onOpenResult(group.threadId, hit.messageId)}>
                  {hit.snippet.before}
                  <mark>{hit.snippet.match}</mark>
                  {hit.snippet.after}
                </button>
              ))}
            </div>
          ))}
          {result.truncated && <div className="search-empty">Showing the newest {SEARCH_LIMIT} matches</div>}
        </div>
      ) : (
        children
      )}
    </>
  );
}
