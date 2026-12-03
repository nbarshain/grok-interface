import { useMemo, useRef, useState } from 'react';
import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Link, Nodes, PhrasingContent, Root } from 'mdast';
import type { Element, Root as HastRoot } from 'hast';
import { createClickGate, fallbackMessage, OPEN_RESULT, splitDiffFiles, type OpenDiffResult } from '../data/diffFiles';
import { isMarkdownFile } from '../data/markdownDrawer';

const ALLOWED_PROTOCOLS = ['http:', 'https:', 'mailto:'];

/** Keeps only absolute http, https and mailto URLs; anything else becomes an empty href. */
export function safeUrl(url: string): string {
  try {
    return ALLOWED_PROTOCOLS.includes(new URL(url).protocol) ? url : '';
  } catch {
    return '';
  }
}

const diffLink = (fileName: string, child: PhrasingContent): Link => ({
  type: 'link',
  url: '',
  children: [child],
  data: { hProperties: { dataDiffFile: fileName } },
});

/** Turns ticket/PR file names in text and inline code into local diff links. */
function remarkDiffFiles() {
  const visit = (node: Nodes) => {
    if (!('children' in node) || node.type === 'link' || node.type === 'linkReference') return;
    const children: Nodes[] = [];
    for (const child of node.children as Nodes[]) {
      if (child.type === 'text' || child.type === 'inlineCode') {
        for (const part of splitDiffFiles(child.value)) {
          const leaf = { type: child.type, value: typeof part === 'string' ? part : part.fileName };
          children.push(typeof part === 'string' ? leaf : diffLink(part.fileName, leaf));
        }
      } else {
        visit(child);
        children.push(child);
      }
    }
    (node as { children: Nodes[] }).children = children;
  };
  return (tree: Root) => visit(tree);
}

const LIST_TAGS = ['ul', 'ol', 'li'];

/** Drops whitespace-only text directly inside lists and items; li's pre-wrap would render it as blank lines. */
function rehypeTrimListItems() {
  const visit = (node: HastRoot | Element) => {
    if (node.type === 'element' && LIST_TAGS.includes(node.tagName)) {
      node.children = node.children.filter((child) => child.type !== 'text' || child.value.trim() !== '');
    }
    for (const child of node.children) if (child.type === 'element') visit(child);
  };
  return (tree: HastRoot) => visit(tree);
}

function DiffIcon() {
  return (
    <svg className="diff-link-icon" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
      <path
        d="M4 1.5h5.5L13 5v9.5H4z M9.5 1.5V5H13 M6.5 8h4 M8.5 6v4 M6.5 12h4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const CLICK_DEBOUNCE_MS = 5000;
const clickGate = createClickGate(CLICK_DEBOUNCE_MS);

interface MessageTextProps {
  text: string;
  threadId: string;
  /** Sends a message as Noah in the given thread; used when Cursor can't open the file locally. */
  onDiffFallback?: (threadId: string, text: string) => void;
  /** Opens a .md file in the drawer instead of Cursor. */
  onOpenMarkdown?: (fileName: string) => Promise<OpenDiffResult>;
}

export function MessageText({ text, threadId, onDiffFallback, onOpenMarkdown }: MessageTextProps) {
  const [notice, setNotice] = useState<string | null>(null);
  const fallbackRef = useRef(onDiffFallback);
  fallbackRef.current = onDiffFallback;
  const openMarkdownRef = useRef(onOpenMarkdown);
  openMarkdownRef.current = onOpenMarkdown;

  const components = useMemo<Components>(() => {
    const open = async (fileName: string) => {
      const gateOpen = () => clickGate(`${threadId}\n${fileName}`, Date.now());
      const openMarkdown = isMarkdownFile(fileName) ? openMarkdownRef.current : undefined;
      // Reopening the drawer is harmless, so there the gate only guards the fallback message.
      if (!openMarkdown && !gateOpen()) return;
      if (!window.grok?.openDiff) return setNotice('Opening files needs the desktop app.');
      const result = openMarkdown ? await openMarkdown(fileName) : await window.grok.openDiff(fileName);
      if (result.code === OPEN_RESULT.OK) return setNotice(null);
      const message = fallbackMessage(fileName, result);
      if (!message || !fallbackRef.current) return setNotice('Not a ticket or PR file name.');
      if (openMarkdown && !gateOpen()) return;
      setNotice(openMarkdown ? "Couldn't open the file here, so the bot was asked for it." : "Couldn't open it in Cursor here, so the bot was asked for the diff.");
      fallbackRef.current(threadId, message);
    };
    return {
      a: ({ href, children, node }) => {
        const fileName = node?.properties?.dataDiffFile;
        if (typeof fileName === 'string') {
          const where = isMarkdownFile(fileName) && openMarkdownRef.current ? '' : ' in Cursor';
          return (
            <button type="button" className="diff-link" title={`Open ${fileName}${where}`} onClick={() => open(fileName)}>
              <DiffIcon />
              {children}
            </button>
          );
        }
        return href ? (
          <a href={href} target="_blank" rel="noreferrer" title={href}>
            {children}
          </a>
        ) : (
          <span>{children}</span>
        );
      },
      img: ({ alt }) => <span>{alt}</span>,
    };
  }, [threadId]);

  return (
    <>
      <div className="message-text">
        <Markdown remarkPlugins={[remarkGfm, remarkDiffFiles]} rehypePlugins={[rehypeTrimListItems]} skipHtml urlTransform={safeUrl} components={components}>
          {text}
        </Markdown>
      </div>
      {notice && (
        <div className="inline-notice" role="status">
          <span>{notice}</span>
          <button type="button" className="inline-notice-close" aria-label="Dismiss" onClick={() => setNotice(null)}>
            ×
          </button>
        </div>
      )}
    </>
  );
}
