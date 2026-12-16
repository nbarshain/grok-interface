import { useEffect, useRef, useState } from 'react';
import { matchCountLabel, pieceMatches, stepMatch, type FindOptions, type PieceRange } from '../data/findText';
import { FIND_SHOW, FIND_START, FIND_STOP, PIECES_MESSAGE } from '../data/htmlPlan';

const DEBOUNCE_MS = 100;
/** Editor UI inside the content (code block language picker, line numbers), not document text. */
const NOT_TEXT = 'button, select, [role="combobox"], .cm-gutters, [aria-hidden="true"]';
const BLOCK = 'p, li, h1, h2, h3, h4, h5, h6, td, th, blockquote, pre, .cm-line';

/** The document's visible text nodes, in order; with `scope`, only those inside elements matching it. */
function textNodes(root: HTMLElement, scope?: string): Text[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => {
      const el = n.parentElement;
      return !el || el.closest(NOT_TEXT) || (scope && !el.closest(scope)) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
    },
  });
  const nodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text);
  return nodes;
}

function searchRanges(root: HTMLElement, query: string, opts: FindOptions, scope?: string): Range[] {
  const nodes = query ? textNodes(root, scope) : [];
  let lastBlock: Element | null | undefined;
  const pieces = nodes.map((n) => {
    const block = n.parentElement?.closest(BLOCK) ?? null;
    const newBlock = block !== lastBlock;
    lastBlock = block;
    return { text: n.data, newBlock };
  });
  return pieceMatches(pieces, query, opts).map(([a, ao, b, bo]) => {
    const range = document.createRange();
    range.setStart(nodes[a], ao);
    range.setEnd(nodes[b], bo);
    return range;
  });
}

const scrollParent = (el: Element | null): Element | null => {
  for (let e = el; e; e = e.parentElement) {
    if (e.scrollHeight > e.clientHeight && /auto|scroll/.test(getComputedStyle(e).overflowY)) return e;
  }
  return null;
};

/** Like Monaco: a match already in view stays put, one outside it is brought to the middle. */
function reveal(range: Range, coveredTop: number) {
  const box = scrollParent(range.startContainer.parentElement);
  if (!box) return;
  const r = range.getBoundingClientRect();
  const view = box.getBoundingClientRect();
  if (r.top >= view.top + coveredTop && r.bottom <= view.bottom) return;
  box.scrollTop += r.top - (view.top + view.height / 2);
}

const ICON = { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, 'aria-hidden': true } as const;

interface FindBarProps {
  /** The rendered document to search: the editor's content element, or the thread's message list. */
  getRoot: () => HTMLElement | null;
  /** Searches this HTML plan's sandboxed frame instead, through its find script (see htmlPlan.ts). */
  getFrame?: () => HTMLIFrameElement | null;
  /** Searches only text inside elements matching this, so labels and buttons around it don't match. */
  scope?: string;
  /** ::highlight() names for all matches and the current one, distinct per bar so two open bars don't clash. */
  highlights: { match: string; current: string };
  /** Selected text when Cmd+F was pressed, else the last search, like Monaco. */
  prefill: string;
  /** The last search's options; they outlive the bar like Monaco's. */
  initialOptions: FindOptions;
  onSearchChange: (query: string, opts: FindOptions) => void;
  /** Bumped on every Cmd+F, so a second press takes the new selection and refocuses the input. */
  openCount: number;
  /** Space above the bar that hides the document (the editor toolbar), so a match there counts as out of view. */
  top: number;
  /** Popups that take Escape before the find bar does. */
  otherPopups: string;
  onClose: () => void;
}

export function FindBar({ getRoot, getFrame, scope, highlights, prefill, initialOptions, onSearchChange, openCount, top, otherPopups, onClose }: FindBarProps) {
  const [query, setQuery] = useState(prefill);
  const [search, setSearch] = useState(prefill);
  const [opts, setOpts] = useState(initialOptions);
  const [ranges, setRanges] = useState<(Range | PieceRange)[]>([]);
  const [pieces, setPieces] = useState<{ text: string; newBlock: boolean }[]>([]);
  const [index, setIndex] = useState(0);
  const [version, setVersion] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const revealNext = useRef(true);

  useEffect(() => {
    if (prefill) setQuery(prefill);
    revealNext.current = true;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [openCount]);

  // The editor rewrites its DOM as Noah types; search again so the ranges point at live text.
  useEffect(() => {
    const root = getRoot();
    if (!root) return;
    const observer = new MutationObserver(() => setVersion((v) => v + 1));
    observer.observe(root, { subtree: true, childList: true, characterData: true });
    return () => observer.disconnect();
  }, [getRoot]);

  // The frame sends its text on start, again when its page changes it, and after a reload (the file changed on disk).
  useEffect(() => {
    const frame = getFrame?.();
    if (!frame) return;
    const start = () => frame.contentWindow?.postMessage({ type: FIND_START }, '*');
    const onMessage = (e: MessageEvent) => {
      if (e.source === frame.contentWindow && e.data?.type === PIECES_MESSAGE && Array.isArray(e.data.pieces)) setPieces(e.data.pieces);
    };
    window.addEventListener('message', onMessage);
    frame.addEventListener('load', start);
    start();
    return () => {
      window.removeEventListener('message', onMessage);
      frame.removeEventListener('load', start);
      frame.contentWindow?.postMessage({ type: FIND_STOP }, '*');
    };
  }, [getFrame]);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    revealNext.current = true;
    setIndex(0);
    onSearchChange(search, opts);
  }, [search, opts, onSearchChange]);

  useEffect(() => {
    const root = getRoot();
    const next = getFrame ? pieceMatches(pieces, search, opts) : root ? searchRanges(root, search, opts, scope) : [];
    setRanges(next);
    setIndex((i) => Math.min(i, Math.max(next.length - 1, 0)));
  }, [search, opts, version, getRoot, getFrame, pieces, scope]);

  useEffect(() => {
    if (getFrame) {
      getFrame()?.contentWindow?.postMessage({ type: FIND_SHOW, ranges, index, reveal: revealNext.current }, '*');
      if (ranges[index]) revealNext.current = false;
      return;
    }
    const doc = ranges as Range[];
    CSS.highlights.set(highlights.match, new Highlight(...doc));
    const current = new Highlight(...(doc[index] ? [doc[index]] : []));
    current.priority = 1;
    CSS.highlights.set(highlights.current, current);
    if (revealNext.current && doc[index]) {
      revealNext.current = false;
      reveal(doc[index], top);
    }
  }, [ranges, index, top, highlights, getFrame]);

  useEffect(
    () => () => {
      CSS.highlights.delete(highlights.match);
      CSS.highlights.delete(highlights.current);
    },
    [highlights],
  );

  // Bubble phase: the drawer's capture-phase Escape sees this bar open (OPEN_POPUP) and leaves the drawer open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector(otherPopups)) return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [otherPopups, onClose]);

  const step = (dir: 1 | -1) => {
    if (!ranges.length) return;
    revealNext.current = true;
    setIndex((i) => stepMatch(i, ranges.length, dir));
  };
  const toggle = (key: keyof FindOptions) => setOpts((o) => ({ ...o, [key]: !o[key] }));
  const label = matchCountLabel(index, ranges.length, search);

  const onInputKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      step(e.shiftKey ? -1 : 1);
    }
  };
  // Anywhere in the bar, so the shortcuts still work after clicking one of its buttons.
  const onBarKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.altKey && !e.metaKey && !e.ctrlKey) {
      const key = ({ KeyC: 'matchCase', KeyW: 'wholeWord', KeyR: 'regex' } as const)[e.code as 'KeyC' | 'KeyW' | 'KeyR'];
      if (key) {
        e.preventDefault();
        toggle(key);
      }
    }
  };

  const optionButton = (key: keyof FindOptions, title: string, content: React.ReactNode) => (
    <button type="button" className="markdown-find-toggle" title={title} aria-label={title} aria-pressed={opts[key]} onClick={() => toggle(key)}>
      {content}
    </button>
  );

  return (
    <div className={`markdown-find${search && !ranges.length ? ' no-results' : ''}`} role="dialog" aria-label="Find" style={{ top }} onKeyDown={onBarKey}>
      <div className="markdown-find-input">
        <input
          ref={inputRef}
          type="text"
          aria-label="Find"
          placeholder="Find"
          spellCheck={false}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onInputKey}
        />
        {optionButton('matchCase', 'Match Case (Alt+C)', 'Aa')}
        {optionButton('wholeWord', 'Match Whole Word (Alt+W)', <span className="markdown-find-word">ab</span>)}
        {optionButton('regex', 'Use Regular Expression (Alt+R)', '.*')}
      </div>
      <div className="markdown-find-count" role="status">
        {label}
      </div>
      <button type="button" className="markdown-find-btn" title="Previous Match (Shift+Enter)" aria-label="Previous Match" disabled={!ranges.length} onClick={() => step(-1)}>
        <svg {...ICON}>
          <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" />
        </svg>
      </button>
      <button type="button" className="markdown-find-btn" title="Next Match (Enter)" aria-label="Next Match" disabled={!ranges.length} onClick={() => step(1)}>
        <svg {...ICON}>
          <path d="M8 3v10M3.5 8.5 8 13l4.5-4.5" />
        </svg>
      </button>
      <button type="button" className="markdown-find-btn" title="Close (Escape)" aria-label="Close" onClick={onClose}>
        <svg {...ICON}>
          <path d="m4 4 8 8M12 4l-8 8" />
        </svg>
      </button>
    </div>
  );
}
