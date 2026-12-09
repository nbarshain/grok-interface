import { Component, Suspense, lazy, memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { appShortcut } from '../data/shortcuts';
import {
  BlockTypeSelect,
  BoldItalicUnderlineToggles,
  CodeToggle,
  CreateLink,
  InsertCodeBlock,
  InsertTable,
  ListsToggle,
  MDXEditor,
  NESTED_EDITOR_UPDATED_COMMAND,
  NestedLexicalEditor,
  Separator,
  UndoRedo,
  codeBlockPlugin,
  codeMirrorPlugin,
  headingsPlugin,
  htmlTags,
  jsxPlugin,
  linkDialogPlugin,
  linkPlugin,
  listsPlugin,
  markdownShortcutPlugin,
  quotePlugin,
  realmPlugin,
  syntaxExtensions$,
  tablePlugin,
  thematicBreakPlugin,
  toolbarPlugin,
  type JsxComponentDescriptor,
  type JsxEditorProps,
} from '@mdxeditor/editor';
import * as mdxEditor from '@mdxeditor/editor';
import '@mdxeditor/editor/style.css';
import {
  AUTOSAVE_MS,
  SAVE_STATUS_LABELS,
  clampDrawerWidth,
  createDocSaver,
  isSaveShortcut,
  loadDrawerWidth,
  saveDrawerWidth,
  saveStatus,
  withFinalNewline,
  type MarkdownDoc,
  type DrawerView,
  type SaverState,
} from '../data/markdownDrawer';
import { createCodec } from '../data/issueTags';
import { createRawTagCodec, embedCard } from '../data/rawTags';
import { drawerColorCss, isLightDrawer, loadDrawerTheme, saveDrawerTheme, type DrawerTheme } from '../data/drawerColors';
import { DrawerAppearance } from './DrawerAppearance';
import { FindBar } from './FindBar';
import { isFindShortcut, type FindOptions } from '../data/findText';
import { openInCursor, safeUrl, type DiffFallback } from './MessageText';
import { useStableCallback } from '../useStableCallback';
import { backupFetchMessage, diffRef } from '../data/diffFiles';
import { BACKUP_WAIT_MS, backupWaits } from '../data/fileWaits';

// Monaco is large; load it only when Noah opens a diff.
const DiffView = lazy(() => import('./DiffView'));

const CODE_LANGUAGES = {
  '': 'Plain text',
  txt: 'Plain text',
  md: 'Markdown',
  js: 'JavaScript',
  ts: 'TypeScript',
  tsx: 'TSX',
  json: 'JSON',
  bash: 'Bash',
  sh: 'Shell',
  python: 'Python',
  sql: 'SQL',
  css: 'CSS',
  html: 'HTML',
  yaml: 'YAML',
};

// The bot's files use "-" bullets and "---" rules; keeping them avoids rewriting untouched lines on save.
const TO_MARKDOWN = { bullet: '-', rule: '-' } as const;

const OUTSIDE_CLICK_IGNORED = '.mdxeditor-popup-container, .context-menu-backdrop, .diff-link, .diff-chip';
/** While one of these is open, Escape belongs to it (Radix and ContextMenu close themselves). */
const EDITOR_POPUPS =
  '.mdxeditor-popup-container [data-state="open"], .mdxeditor-popup-container [role="listbox"], .mdxeditor-popup-container [role="dialog"], .mdxeditor-popup-container [role="menu"], .context-menu-backdrop, .drawer-appearance-popover, .markdown-diff .find-widget.visible, .markdown-diff .suggest-widget.visible';
/** The thread's find bar has Escape while it has focus. */
const FIND_POPUPS = `${EDITOR_POPUPS}, .messages-wrap .markdown-find:focus-within`;
/** The find bar closes on Escape too, but only once the popups above have had theirs. */
const OPEN_POPUP = `${FIND_POPUPS}, .markdown-drawer .markdown-find`;
const FIND_HIGHLIGHTS = { match: 'drawer-find-match', current: 'drawer-find-current' };
/** Backstop in case animationend never fires (e.g. the window is hidden); the animation itself is 180ms. */
const EXIT_FALLBACK_MS = 400;

interface MarkdownDrawerProps {
  doc: MarkdownDoc;
  /** Plays the exit animation; set by App after onClosing. */
  closing: boolean;
  /** Bumped by a diff chip clicked while this file is already open. */
  diffRequest: number;
  /** The file is saved (or Noah chose to discard); start the exit animation. */
  onClosing: () => void;
  /** The exit animation finished; unmount. */
  onClosed: () => void;
  onDiffFallback: DiffFallback;
}

export function MarkdownDrawer({ doc, closing, diffRequest, onClosing, onClosed, onDiffFallback }: MarkdownDrawerProps) {
  const { fileName, threadId } = doc;
  const [state, setState] = useState<SaverState>({ dirty: false, saving: false, failed: false });
  const [plain, setPlain] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // A diff chip opens straight into the diff, or into "Fetching current version…" when the backup is missing.
  const [diff, setDiff] = useState<{ original: string; modified: string } | null>(() =>
    doc.startInDiff && doc.current !== undefined ? { original: doc.current, modified: doc.text } : null,
  );
  const [hasBackup, setHasBackup] = useState(doc.current !== undefined);
  const [fetchingBackup, setFetchingBackup] = useState(
    () => backupWaits.has(fileName) || (!!doc.startInDiff && doc.current === undefined && !!doc.backupPath),
  );
  const view: DrawerView = diff ? 'diff' : 'markdown';
  const [widths, setWidths] = useState<Record<DrawerView, number>>(() => ({
    markdown: loadDrawerWidth('markdown', window.innerWidth),
    diff: loadDrawerWidth('diff', window.innerWidth),
  }));
  const [resizing, setResizing] = useState(false);
  const [fileView, setFileView] = useState(0);
  const [theme, setTheme] = useState(loadDrawerTheme);
  const changeTheme = (next: DrawerTheme) => {
    setTheme(next);
    saveDrawerTheme(next);
  };
  const light = isLightDrawer(theme);
  const colorCss = drawerColorCss(theme);
  const drawerRef = useRef<HTMLElement>(null);
  const [find, setFind] = useState<{ prefill: string; count: number; top: number } | null>(null);
  const getFindRoot = useCallback(() => drawerRef.current?.querySelector<HTMLElement>('.markdown-editor-content') ?? null, []);
  const closeFind = useCallback(() => setFind(null), []);
  const lastFind = useRef<{ query: string; opts: FindOptions }>({ query: '', opts: { matchCase: false, wholeWord: false, regex: false } });
  const rememberFind = useCallback((query: string, opts: FindOptions) => {
    lastFind.current = { query, opts };
  }, []);
  /** Cmd+F in the formatted view; false elsewhere, so the diff view's Monaco and the plain textarea keep theirs. */
  const openFind = useStableCallback(() => {
    const root = getFindRoot();
    if (diff || plain || !root) return false;
    const sel = window.getSelection();
    const picked = sel && !sel.isCollapsed && root.contains(sel.anchorNode) ? sel.toString() : '';
    const top = drawerRef.current?.querySelector<HTMLElement>('.markdown-drawer-body .mdxeditor-toolbar')?.offsetHeight ?? 0;
    setFind((f) => ({ prefill: (!picked.includes('\n') && picked) || lastFind.current.query, count: (f?.count ?? 0) + 1, top }));
    return true;
  });
  const saver = useMemo(
    () =>
      createDocSaver(
        doc.text,
        (text) => window.grok?.saveMarkdown(fileName, withFinalNewline(text)).then((r) => r.ok) ?? Promise.resolve(false),
        setState,
      ),
    [],
  );

  const finishClose = useStableCallback(onClosed);

  const close = useStableCallback(async () => {
    if ((await saver.save()) || window.confirm(`Couldn't save ${fileName}. Close and lose the changes?`)) onClosing();
  });

  useEffect(() => {
    if (!closing) return;
    const timer = window.setTimeout(finishClose, EXIT_FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [closing, finishClose]);

  // Capture phase on window: Escape works wherever focus is (still on the clicked link right after opening,
  // in the editor, toolbar or plain textarea) and before the composer's own Escape handling.
  useEffect(() => {
    const timer = window.setInterval(() => saver.isDirty() && void saver.save(), AUTOSAVE_MS);
    const onKey = (e: KeyboardEvent) => {
      if (isSaveShortcut(e)) {
        e.preventDefault();
        void flushNestedEditor().then(() => saver.save());
      } else if (isFindShortcut(e) && openFind()) {
        e.preventDefault();
        e.stopPropagation();
      } else if (appShortcut(e) === 'close-file') {
        e.preventDefault();
        e.stopPropagation();
        void close();
      } else if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector(OPEN_POPUP)) {
        e.preventDefault();
        e.stopPropagation();
        void close();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('keydown', onKey, true);
      // Switching to another file unmounts the drawer without close().
      void saver.save();
    };
  }, [saver, close, openFind]);

  useEffect(() => {
    const onResize = () =>
      setWidths((w) => ({ markdown: clampDrawerWidth(w.markdown, window.innerWidth), diff: clampDrawerWidth(w.diff, window.innerWidth) }));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // A click left of the drawer saves and closes it. Editor popups and context menus live outside the
  // drawer's DOM, and a file link switches files instead.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const drawer = drawerRef.current;
      const target = e.target as Element | null;
      if (e.button !== 0 || !drawer || !target || drawer.contains(target)) return;
      // An open colors popover takes the click to close itself, like Escape.
      if (document.querySelector('.drawer-appearance-popover')) return;
      if (target.closest(OUTSIDE_CLICK_IGNORED)) return;
      if (e.clientX >= drawer.getBoundingClientRect().left) return;
      void close();
    };
    window.addEventListener('mousedown', onDown, true);
    return () => window.removeEventListener('mousedown', onDown, true);
  }, [close]);

  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const resized = view;
    let next = widths[resized];
    setResizing(true);
    const move = (ev: PointerEvent) => {
      next = clampDrawerWidth(window.innerWidth - ev.clientX, window.innerWidth);
      setWidths((w) => ({ ...w, [resized]: next }));
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      setResizing(false);
      saveDrawerWidth(resized, next);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
  };

  // Each switch saves first, so the diff starts from the file exactly as on disk and neither view drops unsaved edits.
  const showDiff = useStableCallback(async () => {
    if (!(await saver.save())) return;
    const result = await window.grok?.readMarkdown(fileName).catch(() => null);
    if (typeof result?.text !== 'string' || typeof result.current !== 'string') {
      setNotice(`Couldn't load the diff for ${fileName}.`);
      return;
    }
    saver.rebase(result.text);
    setFind(null);
    setDiff({ original: result.current, modified: result.text });
  });

  // Registered before the first await, so further clicks (here or in a reopened drawer) send nothing.
  const requestBackup = useStableCallback(() => {
    const grok = window.grok;
    const message = doc.backupPath && backupFetchMessage(fileName, doc.backupPath);
    if (backupWaits.has(fileName)) return;
    if (!message || !grok?.waitForBackup) return setFetchingBackup(false);
    const wait = (async () => {
      if (await grok.waitForBackup(fileName, 0)) return true;
      onDiffFallback(threadId, message);
      return grok.waitForBackup(fileName, BACKUP_WAIT_MS);
    })()
      .catch(() => false)
      .finally(() => backupWaits.delete(fileName));
    backupWaits.set(fileName, wait);
    setNotice(null);
    setFetchingBackup(true);
  });

  const seeDiff = useStableCallback(() => {
    if (diff) return;
    if (hasBackup) void showDiff();
    else if (doc.backupPath) requestBackup();
  });

  useEffect(() => {
    if (doc.startInDiff && doc.current === undefined) requestBackup();
  }, [doc, requestBackup]);

  const firstDiffRequest = useRef(diffRequest);
  useEffect(() => {
    if (diffRequest !== firstDiffRequest.current) seeDiff();
  }, [diffRequest, seeDiff]);

  useEffect(() => {
    const wait = fetchingBackup ? backupWaits.get(fileName) : undefined;
    if (!wait) return;
    let live = true;
    void wait.then((found) => {
      if (!live) return;
      setFetchingBackup(false);
      if (!found) return setNotice(`The backup for ${diffRef(fileName)} hasn't arrived yet. See the diff asks for it again.`);
      setHasBackup(true);
      void showDiff();
    });
    return () => {
      live = false;
    };
  }, [fetchingBackup, fileName, showDiff]);
  const showFile = async () => {
    if (!(await saver.save())) return;
    setDiff(null);
    setFileView((n) => n + 1);
  };

  const status = saveStatus(state.dirty, state.saving, state.failed);

  return (
    <aside
      ref={drawerRef}
      className={`markdown-drawer${closing ? ' closing' : ''}${resizing ? ' resizing' : ''}`}
      style={{ width: widths[view] }}
      aria-label={`Markdown file ${fileName}`}
      onAnimationEnd={(e) => e.target === e.currentTarget && closing && finishClose()}
    >
      {colorCss && <style>{colorCss}</style>}
      <div className="markdown-drawer-resize" onPointerDown={startResize} title="Drag to resize" />
      <div className="markdown-drawer-header">
        <span className="markdown-drawer-title" title={fileName}>
          {fileName}
        </span>
        <span className={`markdown-drawer-status ${status}`} role="status">
          {SAVE_STATUS_LABELS[status]}
        </span>
        <DrawerAppearance theme={theme} onChange={changeTheme} />
        {diff ? (
          <button type="button" className="markdown-drawer-cursor" onClick={() => void showFile()}>
            Back to file
          </button>
        ) : (
          (hasBackup || doc.backupPath) && (
            <button
              type="button"
              className="markdown-drawer-cursor"
              title={hasBackup ? 'Compare with the current version' : 'Ask Chief of Staff for the current version, then compare'}
              disabled={fetchingBackup}
              onClick={seeDiff}
            >
              {fetchingBackup ? 'Fetching current version…' : 'See the diff'}
            </button>
          )
        )}
        <button
          type="button"
          className="markdown-drawer-cursor"
          title={`Open ${fileName} in Cursor`}
          onClick={() => openInCursor(fileName, threadId, onDiffFallback, setNotice)}
        >
          Open in Cursor
        </button>
        <button type="button" className="markdown-drawer-close" aria-label="Close" title="Close (Esc or ⌘])" onClick={() => void close()}>
          ×
        </button>
      </div>
      {notice && (
        <div className="inline-notice markdown-drawer-notice" role="status">
          <span>{notice}</span>
          <button type="button" className="inline-notice-close" aria-label="Dismiss" onClick={() => setNotice(null)}>
            ×
          </button>
        </div>
      )}
      <div className="markdown-drawer-body">
        {find && !diff && !plain && (
          <FindBar
            highlights={FIND_HIGHLIGHTS}
            getRoot={getFindRoot}
            prefill={find.prefill}
            initialOptions={lastFind.current.opts}
            onSearchChange={rememberFind}
            openCount={find.count}
            top={find.top}
            otherPopups={FIND_POPUPS}
            onClose={closeFind}
          />
        )}
        {diff ? (
          <Suspense fallback={<div className="markdown-drawer-loading">Loading diff…</div>}>
            <DiffView original={diff.original} modified={diff.modified} theme={theme} onChange={saver.edit} />
          </Suspense>
        ) : plain ? (
          <PlainEditor key={fileView} text={saver.text()} onChange={saver.edit} />
        ) : (
          <EditorBoundary key={fileView} onError={() => setPlain(true)}>
            <RichEditor text={saver.text()} light={light} onChange={saver.edit} onNormalize={saver.rebase} onParseError={() => setPlain(true)} />
          </EditorBoundary>
        )}
      </div>
    </aside>
  );
}

function PlainEditor({ text, onChange }: { text: string; onChange: (text: string) => void }) {
  return (
    <div className="markdown-drawer-plain">
      <div className="markdown-drawer-plain-note">This file couldn't be shown formatted, so it's open as plain text.</div>
      <textarea defaultValue={text} spellCheck={false} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

interface RichEditorProps {
  text: string;
  /** Without dark-theme, MDXEditor's own light scales apply to anything the drawer's colors don't cover. */
  light: boolean;
  onChange: (text: string) => void;
  onNormalize: (text: string) => void;
  onParseError: () => void;
}

// Memoized so save status updates don't re-render the editor; it only reads `text` on mount.
const RichEditor = memo(function RichEditor({ text, light, onChange, onNormalize, onParseError }: RichEditorProps) {
  const codec = useMemo(() => {
    const issues = createCodec(text);
    const raw = createRawTagCodec(issues.markdown, htmlTags);
    return { markdown: raw.markdown, decode: (markdown: string) => issues.decode(raw.decode(markdown)) };
  }, []);
  const plugins = useMemo(
    () => [
      jsxPlugin({ jsxComponentDescriptors: RAW_TAGS, allowFragment: false }),
      withoutMdxExpressions(),
      headingsPlugin({ allowedHeadingLevels: [1, 2, 3, 4] }),
      listsPlugin(),
      quotePlugin(),
      linkPlugin(),
      linkDialogPlugin(),
      tablePlugin(),
      thematicBreakPlugin(),
      codeBlockPlugin({ defaultCodeBlockLanguage: '' }),
      codeMirrorPlugin({ codeBlockLanguages: CODE_LANGUAGES }),
      markdownShortcutPlugin(),
      toolbarPlugin({
        toolbarContents: () => (
          <>
            <UndoRedo />
            <Separator />
            <BlockTypeSelect />
            <Separator />
            <BoldItalicUnderlineToggles />
            <CodeToggle />
            <Separator />
            <ListsToggle />
            <Separator />
            <CreateLink />
            <InsertTable />
            <InsertCodeBlock />
          </>
        ),
      }),
    ],
    [],
  );
  return (
    <MDXEditor
      className={`${light ? '' : 'dark-theme '}mdxeditor-full-height markdown-editor`}
      contentEditableClassName="markdown-editor-content"
      markdown={codec.markdown}
      plugins={plugins}
      toMarkdownOptions={TO_MARKDOWN}
      onChange={(markdown, normalize) => (normalize ? onNormalize : onChange)(codec.decode(markdown))}
      onError={onParseError}
    />
  );
});

/** A Linear comment's text is a nested editor that hands its edits to the document only on blur; Cmd+S comes first. */
async function flushNestedEditor() {
  const root = document.activeElement?.closest<HTMLElement>('.markdown-editor-content [contenteditable="true"]');
  const editor = (root as { __lexicalEditor?: { dispatchCommand: (command: typeof NESTED_EDITOR_UPDATED_COMMAND, payload: undefined) => boolean } } | null)
    ?.__lexicalEditor;
  if (!editor) return;
  editor.dispatchCommand(NESTED_EDITOR_UPDATED_COMMAND, undefined);
  await new Promise((resolve) => setTimeout(resolve));
}

type JsxNode = JsxEditorProps['mdastNode'];

const attrValue = (node: JsxNode, name: string) => {
  const found = node.attributes.find((a) => a.type === 'mdxJsxAttribute' && a.name === name);
  return typeof found?.value === 'string' ? found.value : undefined;
};

function TagChildren({ node }: { node: JsxNode }) {
  return (
    <NestedLexicalEditor<JsxNode>
      block={node.type === 'mdxJsxFlowElement'}
      getContent={(n) => n.children}
      getUpdatedMdastNode={(n, children) => ({ ...n, children }) as JsxNode}
    />
  );
}

function LinearComment({ mdastNode }: JsxEditorProps) {
  const resolved = attrValue(mdastNode, 'resolved') === 'true';
  const Wrap = mdastNode.type === 'mdxJsxFlowElement' ? 'div' : 'span';
  return (
    <Wrap className={`linear-comment${resolved ? ' resolved' : ''}`} title={resolved ? 'Linear comment (resolved)' : 'Linear comment'}>
      <TagChildren node={mdastNode} />
    </Wrap>
  );
}

function LinearEmbed({ mdastNode }: JsxEditorProps) {
  const card = embedCard(attrValue(mdastNode, 'data'));
  const href = card.href && safeUrl(card.href);
  return (
    <div className="linear-embed" contentEditable={false}>
      <span className="linear-embed-kind">Embed</span>
      {href ? (
        <a href={href} target="_blank" rel="noreferrer" title={href}>
          {card.title}
        </a>
      ) : (
        <span className="linear-embed-title">{card.title}</span>
      )}
      {card.raw && <code className="linear-embed-raw">{card.raw}</code>}
    </div>
  );
}

/** Any other unknown tag: its content stays editable, and a tag without content shows as its name. */
function PassthroughTag({ mdastNode }: JsxEditorProps) {
  const Wrap = mdastNode.type === 'mdxJsxFlowElement' ? 'div' : 'span';
  if (mdastNode.children.length === 0) {
    return (
      <span className="raw-tag-empty" contentEditable={false} title="Kept as is in the file">
        &lt;{mdastNode.name}&gt;
      </span>
    );
  }
  return (
    <Wrap className="raw-tag" title={`<${mdastNode.name}>`}>
      <TagChildren node={mdastNode} />
    </Wrap>
  );
}

const RAW_TAGS: JsxComponentDescriptor[] = [
  { name: 'linear-comment', kind: 'text', props: [], hasChildren: true, Editor: LinearComment },
  { name: 'linear-embed', kind: 'flow', props: [], hasChildren: false, Editor: LinearEmbed },
  { name: '*', kind: 'text', props: [], hasChildren: true, Editor: PassthroughTag },
];

/**
 * jsxPlugin also turns on MDX's `{expression}` and `import`/`export` syntax, which would break files with braces in
 * text or a line starting with "export". The core's own JSX syntax is all the tags need, so drop the rest.
 */
type ToMarkdownExtension = { extensions?: { handlers?: object }[] };
/** Exported by the package but missing from its types. */
const toMarkdownExtensions$ = (mdxEditor as unknown as { toMarkdownExtensions$: typeof syntaxExtensions$ }).toMarkdownExtensions$;
const withoutMdxExpressions = realmPlugin({
  init(realm) {
    const toMarkdown = realm.getValue(toMarkdownExtensions$) as unknown as ToMarkdownExtension[];
    realm.pubIn({
      [syntaxExtensions$]: realm.getValue(syntaxExtensions$).filter((e) => !(e.flow && 123 in e.flow)),
      [toMarkdownExtensions$]: toMarkdown.filter((e) => !e.extensions?.some((x) => x.handlers && 'mdxTextExpression' in x.handlers)),
    });
  },
});

class EditorBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error('[Renderer] Markdown editor crashed:', error);
    this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
