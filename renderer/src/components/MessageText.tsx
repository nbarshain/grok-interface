import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Link, Nodes, PhrasingContent, Root } from 'mdast';
import type { Element, Root as HastRoot } from 'hast';
import { createClickGate, fallbackMessage, OPEN_RESULT, panelFetchMessage, splitDiffFiles } from '../data/diffFiles';
import { fileWaits } from '../data/fileWaits';
import { isDrawerFile, type MarkdownDoc } from '../data/markdownDrawer';
import { fileExistence, useFileState } from '../useFileExists';
import { ContextMenu, copyItems, menuPosition, type MenuItem, type MenuPosition } from './ContextMenu';
import { parseThreadHref } from '../data/todoPane';
import { splitSlackMentions } from '../data/slackMentions';
import { CodeBlock } from './CodeBlock';
import { SlackMention } from './SlackMention';

const ALLOWED_PROTOCOLS = ['http:', 'https:', 'mailto:'];

/** Keeps only absolute http, https and mailto URLs; anything else becomes an empty href. */
export function safeUrl(url: string): string {
  try {
    return ALLOWED_PROTOCOLS.includes(new URL(url).protocol) ? url : '';
  } catch {
    return '';
  }
}

const diffLink = (fileName: string, ifExists: boolean, child: PhrasingContent): Link => ({
  type: 'link',
  url: '',
  children: [child],
  data: { hProperties: { dataDiffFile: fileName, ...(ifExists && { dataIfExists: true }) } },
});

/** Turns `<@U…>` tags in message text into mention nodes. Code stays raw. */
function remarkSlackMentions() {
  const visit = (node: Nodes) => {
    if (!('children' in node) || node.type === 'link' || node.type === 'linkReference') return;
    const children: Nodes[] = [];
    for (const child of node.children as Nodes[]) {
      if (child.type === 'text') {
        for (const part of splitSlackMentions(child.value)) {
          if (typeof part === 'string') children.push({ type: 'text', value: part });
          else {
            children.push({
              type: 'slackMention',
              data: { hName: 'span', hProperties: { dataSlackUser: part.id, ...(part.label ? { dataSlackLabel: part.label } : {}) } },
              children: [{ type: 'text', value: part.raw }],
            } as unknown as Nodes);
          }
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

/** Turns ticket/PR and feature-plan file names in text and inline code into local file links. */
function remarkDiffFiles() {
  const visit = (node: Nodes) => {
    if (!('children' in node) || node.type === 'link' || node.type === 'linkReference') return;
    const children: Nodes[] = [];
    for (const child of node.children as Nodes[]) {
      if (child.type === 'text' || child.type === 'inlineCode') {
        for (const part of splitDiffFiles(child.value)) {
          const leaf = { type: child.type, value: typeof part === 'string' ? part : part.text };
          children.push(typeof part === 'string' ? leaf : diffLink(part.fileName, !!part.ifExists, leaf));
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

interface FileLinkProps {
  fileName: string;
  /** A bare feature-plan name: plain text until the file is known to exist. */
  ifExists: boolean;
  onOpen: (fileName: string, startInDiff?: boolean) => void;
  onMenu?: (fileName: string, e: React.MouseEvent) => void;
  children: React.ReactNode;
}

export function FileLink({ fileName, ifExists, onOpen, onMenu, children }: FileLinkProps) {
  const state = useFileState(fileName);
  const missing = state === 'missing';
  if (ifExists && (state === undefined || missing)) return <>{children}</>;
  return (
    <>
      <button
        type="button"
        className={`diff-link${missing ? ' missing' : ''}`}
        title={missing ? 'File not found on disk' : `Open ${fileName}`}
        onClick={() => {
          void fileExistence.recheck(fileName);
          onOpen(fileName);
        }}
        // Stops the message's own Reply menu from opening too.
        onContextMenu={
          onMenu &&
          ((e) => {
            e.stopPropagation();
            onMenu(fileName, e);
          })
        }
      >
        <DiffIcon />
        {children}
      </button>
      {state === 'diff' && (
        <button
          type="button"
          className="diff-chip"
          title="See the diff"
          onClick={() => {
            void fileExistence.recheck(fileName);
            onOpen(fileName, true);
          }}
        >
          diff
        </button>
      )}
    </>
  );
}

const CLICK_DEBOUNCE_MS = 5000;
const clickGate = createClickGate(CLICK_DEBOUNCE_MS);

export type DiffFallback = (threadId: string, text: string) => void;

/** Opens the file in Cursor; when that fails, asks the bot for the diff through onFallback. */
export async function openInCursor(
  fileName: string,
  threadId: string,
  onFallback: DiffFallback | undefined,
  setNotice: (notice: string | null) => void,
) {
  if (!clickGate(`${threadId}\n${fileName}`, Date.now())) return;
  if (!window.grok?.openDiff) return setNotice('Opening files needs the desktop app.');
  const result = await window.grok.openDiff(fileName);
  if (result.code === OPEN_RESULT.OK) return setNotice(null);
  const message = fallbackMessage(fileName, result);
  if (!message || !onFallback) return setNotice('Not a ticket or PR file name.');
  setNotice("Couldn't open it in Cursor here, so the bot was asked for the diff.");
  onFallback(threadId, message);
}

interface OpenFileHandlers {
  onOpenMarkdown?: (doc: MarkdownDoc) => void;
  onDiffFallback?: DiffFallback;
  setNotice: (notice: string | null) => void;
}

/** Opens a file link in the drawer, or in Cursor when it isn't a drawer file or there's no drawer. */
export async function openFileLink(fileName: string, threadId: string, startIn: 'diff' | 'approval-diff' | null, { onOpenMarkdown, onDiffFallback, setNotice }: OpenFileHandlers) {
  // A missing file is requested from the bot and opens here when its reply lands; other failures go through Cursor.
  if (isDrawerFile(fileName) && onOpenMarkdown && window.grok?.readMarkdown) {
    const result = await window.grok.readMarkdown(fileName).catch(() => null);
    if (result?.code === OPEN_RESULT.OK && typeof result.text === 'string') {
      setNotice(null);
      return onOpenMarkdown({
        fileName,
        threadId,
        text: result.text,
        current: result.current,
        backupPath: result.backupPath,
        ...(startIn === 'diff' && { startInDiff: true }),
        ...(startIn === 'approval-diff' && { startInApprovalDiff: true }),
      });
    }
    const request = result?.code === OPEN_RESULT.MISSING ? panelFetchMessage(fileName) : null;
    if (request && onDiffFallback) {
      if (!clickGate(`${threadId}\n${fileName}`, Date.now())) return;
      fileWaits.add(fileName, threadId);
      setNotice("It isn't on disk, so the bot was asked for it. It opens here once the bot saves it.");
      return onDiffFallback(threadId, request);
    }
  }
  await openInCursor(fileName, threadId, onDiffFallback, setNotice);
}

interface MessageTextProps {
  text: string;
  threadId: string;
  /** Sends a message as Noah in the given thread; used when Cursor can't open the file locally. */
  onDiffFallback?: DiffFallback;
  /** Shows a Markdown file in the drawer; without it, .md files open in Cursor. */
  onOpenMarkdown?: (doc: MarkdownDoc) => void;
  /** Makes grok://thread/<threadId>[/<messageId>] links work (to-do descriptions); they're dropped otherwise. */
  onThreadLink?: (link: { threadId: string; messageId?: string }) => void;
  /** Shown in the bubble under the text (a message's images). */
  children?: ReactNode;
}

export function MessageText({ text, threadId, onDiffFallback, onOpenMarkdown, onThreadLink, children }: MessageTextProps) {
  const [notice, setNotice] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ fileName: string; at: MenuPosition; copy: MenuItem[] } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const fallbackRef = useRef(onDiffFallback);
  fallbackRef.current = onDiffFallback;
  const openMarkdownRef = useRef(onOpenMarkdown);
  openMarkdownRef.current = onOpenMarkdown;
  const threadLinkRef = useRef(onThreadLink);
  threadLinkRef.current = onThreadLink;

  const components = useMemo<Components>(() => {
    const open = (fileName: string, startInDiff = false) =>
      openFileLink(fileName, threadId, startInDiff ? 'diff' : null, { onOpenMarkdown: openMarkdownRef.current, onDiffFallback: fallbackRef.current, setNotice });
    const showMenu = (fileName: string, e: React.MouseEvent) => {
      const copy = copyItems(e);
      setMenu({ fileName, at: menuPosition(e, copy.length + 2), copy });
    };
    return {
      span: ({ node, children }) => {
        const id = node?.properties?.dataSlackUser;
        if (typeof id !== 'string') return <span>{children}</span>;
        const label = node?.properties?.dataSlackLabel;
        return <SlackMention id={id} label={typeof label === 'string' ? label : undefined} />;
      },
      a: ({ href, children, node }) => {
        const fileName = node?.properties?.dataDiffFile;
        if (typeof fileName === 'string') {
          return (
            <FileLink fileName={fileName} ifExists={!!node?.properties?.dataIfExists} onOpen={(name, startInDiff) => void open(name, startInDiff)} onMenu={showMenu}>
              {children}
            </FileLink>
          );
        }
        const link = href ? parseThreadHref(href) : null;
        if (link) {
          return (
            <button type="button" className="thread-link" onClick={() => threadLinkRef.current?.(link)}>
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
      pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
    };
  }, [threadId]);

  return (
    <>
      <div className="message-text">
        <Markdown
          remarkPlugins={[remarkGfm, remarkSlackMentions, remarkDiffFiles]}
          rehypePlugins={[rehypeTrimListItems]}
          skipHtml
          urlTransform={(url) => (onThreadLink && parseThreadHref(url) ? url : safeUrl(url))}
          components={components}
        >
          {text}
        </Markdown>
        {children}
      </div>
      {menu && (
        <ContextMenu
          at={menu.at}
          onClose={closeMenu}
          items={[
            ...menu.copy,
            { label: 'Copy link', onSelect: () => void window.grok?.copyFilePath(menu.fileName) },
            { label: 'Open diff in Cursor', onSelect: () => void openInCursor(menu.fileName, threadId, fallbackRef.current, setNotice) },
          ]}
        />
      )}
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
