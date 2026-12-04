import { useEffect, useRef, useState } from 'react';
import { findMatches, joinPieces, locate, matchCountLabel, stepMatch, type FindOptions } from '../data/findText';

/** Highlight names; App.css and the drawer theme color them with ::highlight(). */
const MATCH = 'drawer-find-match';
const CURRENT = 'drawer-find-current';
/** Editor UI inside the content (code block language picker, line numbers), not document text. */
const NOT_TEXT = 'button, select, [role="combobox"], .cm-gutters, [aria-hidden="true"]';
const BLOCK = 'p, li, h1, h2, h3, h4, h5, h6, td, th, blockquote, pre, .cm-line';

/** The document's visible text nodes, in order. */
function textNodes(root: HTMLElement): Text[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest(NOT_TEXT) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const nodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text);
  return nodes;
}

function searchRanges(root: HTMLElement, query: string, opts: FindOptions): Range[] {
  const nodes = textNodes(root);
  let lastBlock: Element | null | undefined;
  const { text, starts } = joinPieces(
    nodes.map((n) => {
      const block = n.parentElement?.closest(BLOCK) ?? null;
      const newBlock = block !== lastBlock;
      lastBlock = block;
      return { text: n.data, newBlock };
    }),
  );
  const lengths = nodes.map((n) => n.data.length);
  return findMatches(text, query, opts).map((m) => {
    const a = locate(starts, lengths, m.start);
    const b = locate(starts, lengths, m.end);
    const range = document.createRange();
    range.setStart(nodes[a.piece], a.offset);
    range.setEnd(nodes[b.piece], b.offset);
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

interface MarkdownFindProps {
  /** The rendered document to search (the editor's content element). */
  getRoot: () => HTMLElement | null;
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

export function MarkdownFind({ getRoot, prefill, initialOptions, onSearchChange, openCount, top, otherPopups, onClose }: MarkdownFindProps) {
  const [query, setQuery] = useState(prefill);
  const [opts, setOpts] = useState(initialOptions);
  const [ranges, setRanges] = useState<Range[]>([]);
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

  useEffect(() => {
    revealNext.current = true;
    setIndex(0);
    onSearchChange(query, opts);
  }, [query, opts, onSearchChange]);

  useEffect(() => {
    const root = getRoot();
    const next = root ? searchRanges(root, query, opts) : [];
    setRanges(next);
    setIndex((i) => Math.min(i, Math.max(next.length - 1, 0)));
  }, [query, opts, version, getRoot]);

  useEffect(() => {
    CSS.highlights.set(MATCH, new Highlight(...ranges));
    const current = new Highlight(...(ranges[index] ? [ranges[index]] : []));
    current.priority = 1;
    CSS.highlights.set(CURRENT, current);
    if (revealNext.current && ranges[index]) {
      revealNext.current = false;
      reveal(ranges[index], top);
    }
  }, [ranges, index, top]);

  useEffect(
    () => () => {
      CSS.highlights.delete(MATCH);
      CSS.highlights.delete(CURRENT);
    },
    [],
  );

  // Bubble phase: the drawer's capture-phase Escape sees this bar open (OPEN_POPUP) and leaves the drawer open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector(otherPopups)) return;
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
  const label = matchCountLabel(index, ranges.length, query);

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
    <div className={`markdown-find${query && !ranges.length ? ' no-results' : ''}`} role="dialog" aria-label="Find" style={{ top }} onKeyDown={onBarKey}>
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
