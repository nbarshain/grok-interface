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
  addComposerChild$,
  codeBlockPlugin,
  codeMirrorPlugin,
  headingsPlugin,
  htmlTags,
  jsxPlugin,
  linkDialogPlugin,
  linkDialogState$,
  linkPlugin,
  listsPlugin,
  markdownShortcutPlugin,
  quotePlugin,
  realmPlugin,
  rootEditor$,
  syntaxExtensions$,
  tablePlugin,
  thematicBreakPlugin,
  toolbarPlugin,
  useCellValue,
  usePublisher,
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
  isHtmlFile,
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
import { dragResize } from '../dragResize';
import { backupFetchMessage, diffRef } from '../data/diffFiles';
import { BACKUP_WAIT_MS, backupWaits } from '../data/fileWaits';
import { htmlPlanSrcdoc, KEY_MESSAGE, SCROLL_MESSAGE } from '../data/htmlPlan';
import { approvedAtLabel, statusAfterApprove } from '../data/fileApprovals';
import { fileApprovals, useFileApprovals } from '../useFileApprovals';
import type { TicketFileStatus } from '../data/types';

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

/** While one of these is open, Escape belongs to it (Radix and ContextMenu close themselves). */
const EDITOR_POPUPS =
  '.mdxeditor-popup-container [data-state="open"], .mdxeditor-popup-container [role="listbox"], .mdxeditor-popup-container [role="dialog"], .mdxeditor-popup-container [role="menu"], .context-menu-backdrop, .drawer-appearance-popover, .markdown-diff .find-widget.visible, .markdown-diff .suggest-widget.visible';
/** The thread's find bar has Escape while it has focus. */
const FIND_POPUPS = `${EDITOR_POPUPS}, .messages-wrap .markdown-find:focus-within`;
/** The find bar closes on Escape too, but only once the popups above have had theirs. */
const OPEN_POPUP = `${FIND_POPUPS}, .markdown-drawer .markdown-find`;
const FIND_HIGHLIGHTS = { match: 'drawer-find-match', current: 'drawer-find-current' };
const FILE_REMOVED = 'File was removed';

/** The element that scrolls the open file (MDXEditor's root or the plain textarea). */
function drawerScroller(drawer: HTMLElement | null): HTMLElement | null {
  const els = drawer?.querySelectorAll<HTMLElement>('.markdown-drawer-body *') ?? [];
  return [...els].find((el) => el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY)) ?? null;
}

interface MarkdownDrawerProps {
  doc: MarkdownDoc;
  /** Bumped by a diff chip clicked while this file is already open. */
  diffRequest: number;
  /** Bumped by a "Changed" approval badge clicked while this file is already open. */
  approvalDiffRequest: number;
  /** The file's status pill in the thread it was opened from; approving moves Draft or Waiting to Ready. */
  fileStatus: TicketFileStatus;
  onSetFileStatus: (status: TicketFileStatus) => void;
  /** The file is saved (or Noah chose to discard); unmount. */
  onClose: () => void;
  onDiffFallback: DiffFallback;
}

export function MarkdownDrawer({ doc, diffRequest, approvalDiffRequest, fileStatus, onSetFileStatus, onClose, onDiffFallback }: MarkdownDrawerProps) {
  const { fileName, threadId } = doc;
  const html = isHtmlFile(fileName);
  const [state, setState] = useState<SaverState>({ dirty: false, saving: false, failed: false });
  const [plain, setPlain] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // A diff chip opens straight into the diff, or into "Fetching current version…" when the backup is missing.
  // `approvedAt`: "Diff since approved", against the approved snapshot instead of the backup.
  const [diff, setDiff] = useState<{ original: string; modified: string; approvedAt?: number } | null>(() =>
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
  const getFindFrame = useCallback(() => drawerRef.current?.querySelector<HTMLIFrameElement>('.markdown-drawer-html') ?? null, []);
  const closeFind = useCallback(() => setFind(null), []);
  const lastFind = useRef<{ query: string; opts: FindOptions }>({ query: '', opts: { matchCase: false, wholeWord: false, regex: false } });
  const rememberFind = useCallback((query: string, opts: FindOptions) => {
    lastFind.current = { query, opts };
  }, []);
  /**
   * Cmd+F in the formatted view or an HTML plan (whose frame sends its own selection); false elsewhere, so the diff
   * view's Monaco and the plain textarea keep theirs.
   */
  const openFind = useStableCallback((frameSelection?: string) => {
    const root = getFindRoot();
    if (diff || plain || !(root || (html && getFindFrame()))) return false;
    const sel = window.getSelection();
    const picked = frameSelection ?? (root && sel && !sel.isCollapsed && root.contains(sel.anchorNode) ? sel.toString() : '');
    const top = drawerRef.current?.querySelector<HTMLElement>('.markdown-drawer-body .mdxeditor-toolbar')?.offsetHeight ?? 0;
    setFind((f) => ({ prefill: (!picked.includes('\n') && picked) || lastFind.current.query, count: (f?.count ?? 0) + 1, top }));
    return true;
  });
  /** What the drawer last wrote, so the watcher's echo of its own save isn't taken for an outside change. */
  const writtenRef = useRef<string | null>(null);
  const saver = useMemo(
    () =>
      createDocSaver(
        doc.text,
        (text) => {
          writtenRef.current = withFinalNewline(text);
          return (
            window.grok?.saveMarkdown(fileName, writtenRef.current).then((r) => {
              if (r.ok) void fileApprovals.refresh([fileName]);
              return r.ok;
            }) ?? Promise.resolve(false)
          );
        },
        setState,
      ),
    [],
  );

  // A bot editing the open file on disk shows up in place, at the same scroll position. Unsaved edits win (with a note).
  const scrollRef = useRef<number | null>(null);
  useEffect(
    () =>
      window.grok?.watchMarkdown?.(fileName, (text) => {
        void fileApprovals.refresh([fileName]);
        if (text === null) return setNotice(FILE_REMOVED);
        setNotice((n) => (n === FILE_REMOVED ? null : n));
        if (text === writtenRef.current || text === withFinalNewline(saver.text())) return;
        if (saver.isDirty()) return setNotice('The file changed on disk. Your unsaved edits are kept and will be saved over it.');
        saver.rebase(text);
        scrollRef.current = drawerScroller(drawerRef.current)?.scrollTop ?? null;
        setDiff((d) => d && { ...d, modified: text });
        setFileView((n) => n + 1);
      }),
    [fileName, saver],
  );
  useEffect(() => {
    const top = scrollRef.current;
    if (top === null) return;
    scrollRef.current = null;
    // The editor fills in after mount; setting scrollTop past the end clamps it.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const el = drawerScroller(drawerRef.current);
      if (el) el.scrollTop = top;
    }));
  }, [fileView]);

  const close = useStableCallback(async () => {
    if ((await saver.save()) || window.confirm(`Couldn't save ${fileName}. Close and lose the changes?`)) onClose();
  });

  // Capture phase on window, ahead of the editors' own handling. The panel stays open beside the chat, so Escape and
  // Cmd+F are its own only while focus is inside it; in the chat they belong to the composer and the thread.
  useEffect(() => {
    const timer = window.setInterval(() => saver.isDirty() && void saver.save(), AUTOSAVE_MS);
    const onKey = (e: KeyboardEvent) => {
      const inside = !!drawerRef.current?.contains(document.activeElement);
      if (isSaveShortcut(e)) {
        e.preventDefault();
        void flushNestedEditor().then(() => saver.save());
      } else if (inside && isFindShortcut(e) && openFind()) {
        e.preventDefault();
        e.stopPropagation();
      } else if (appShortcut(e) === 'close-file') {
        e.preventDefault();
        e.stopPropagation();
        void close();
      } else if (inside && e.key === 'Escape' && !e.defaultPrevented && !document.querySelector(OPEN_POPUP)) {
        e.preventDefault();
        e.stopPropagation();
        void close();
      }
    };
    // Keys pressed inside an HTML plan stay in its frame, which forwards Cmd+F and Escape.
    const onFrameKey = (e: MessageEvent) => {
      if (e.source !== getFindFrame()?.contentWindow || e.data?.type !== KEY_MESSAGE || typeof e.data.key !== 'string') return;
      if (isFindShortcut(e.data)) openFind(String(e.data.selection ?? ''));
      else if (e.data.key === 'Escape') closeFind();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('message', onFrameKey);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('message', onFrameKey);
      // Switching to another file unmounts the drawer without close().
      void saver.save();
    };
  }, [saver, close, openFind, getFindFrame, closeFind]);

  useEffect(() => {
    const onResize = () =>
      setWidths((w) => ({ markdown: clampDrawerWidth(w.markdown, window.innerWidth), diff: clampDrawerWidth(w.diff, window.innerWidth) }));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    const resized = view;
    const right = e.currentTarget.parentElement!.getBoundingClientRect().right;
    setResizing(true);
    dragResize(
      e,
      widths[resized],
      (x) => clampDrawerWidth(right - x, window.innerWidth),
      (next) => setWidths((w) => ({ ...w, [resized]: next })),
      (next) => {
        setResizing(false);
        saveDrawerWidth(resized, next);
      },
    );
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
  const approval = useFileApprovals(html ? [] : [fileName])(fileName);
  const [revoking, setRevoking] = useState(false);
  // Approves the bytes on disk, so unsaved edits are saved first.
  const approve = useStableCallback(async () => {
    if (!(await saver.save())) return;
    const result = await window.grok?.approveFile(fileName).catch(() => null);
    if (!result || 'error' in result) return setNotice(`Couldn't approve ${fileName}.`);
    fileApprovals.set(fileName, result);
    if (!fileName.startsWith('feature-plans/') && statusAfterApprove(fileStatus) !== fileStatus) onSetFileStatus('ready');
    if (diff?.approvedAt !== undefined) setDiff(null);
  });
  const unapprove = useStableCallback(async () => {
    setRevoking(false);
    const result = await window.grok?.unapproveFile(fileName).catch(() => null);
    if (!result || 'error' in result) return setNotice(`Couldn't remove the approval of ${fileName}.`);
    fileApprovals.set(fileName, result);
  });
  const showApprovalDiff = useStableCallback(async () => {
    if (!(await saver.save())) return;
    const result = await window.grok?.approvalDiff(fileName).catch(() => null);
    if (!result || 'error' in result) return setNotice(`Couldn't load what changed since ${fileName} was approved.`);
    saver.rebase(result.after);
    setFind(null);
    setDiff({ original: result.before, modified: result.after, approvedAt: result.approvedAt });
    setFileView((n) => n + 1);
  });
  useEffect(() => {
    if (doc.startInApprovalDiff) void showApprovalDiff();
  }, [doc, showApprovalDiff]);
  const firstApprovalDiffRequest = useRef(approvalDiffRequest);
  useEffect(() => {
    if (approvalDiffRequest !== firstApprovalDiffRequest.current) void showApprovalDiff();
  }, [approvalDiffRequest, showApprovalDiff]);

  const showFile = async () => {
    if (!(await saver.save())) return;
    setDiff(null);
    setFileView((n) => n + 1);
  };

  const status = saveStatus(state.dirty, state.saving, state.failed);

  return (
    <aside
      ref={drawerRef}
      className={`markdown-drawer${resizing ? ' resizing' : ''}`}
      style={{ width: widths[view] }}
      aria-label={`${html ? 'HTML' : 'Markdown'} file ${fileName}`}
    >
      {colorCss && <style>{colorCss}</style>}
      <div className="markdown-drawer-resize" onPointerDown={startResize} title="Drag to resize" />
      <button type="button" className="markdown-drawer-collapse" title="Close panel" aria-label="Close panel" onClick={() => void close()}>
        <svg width="12" height="12" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M3.5 1.5 7 5l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div className="markdown-drawer-header">
        <span className="markdown-drawer-title" title={fileName}>
          {fileName.split('/').pop()}
        </span>
        {html ? (
          <span className="markdown-drawer-status">Read-only HTML</span>
        ) : (
          <span className={`markdown-drawer-status ${status}`} role="status">
            {SAVE_STATUS_LABELS[status]}
          </span>
        )}
        {!html && <DrawerAppearance theme={theme} onChange={changeTheme} />}
        {approval?.state === 'none' && (
          <button type="button" className="markdown-drawer-cursor approve-button" title="Mark the file as reviewed, as it is on disk now" onClick={() => void approve()}>
            Approve
          </button>
        )}
        {approval?.state === 'approved' && (
          <span className="approval-control">
            <button
              type="button"
              className="approval-pill approved"
              title={`Approved ${approvedAtLabel(approval.approvedAt)}. Click to revoke.`}
              aria-expanded={revoking}
              onClick={() => setRevoking((r) => !r)}
            >
              ✓ Approved
            </button>
            {revoking && (
              <button type="button" className="markdown-drawer-cursor" onClick={() => void unapprove()}>
                Revoke
              </button>
            )}
          </span>
        )}
        {approval?.state === 'changed' && (
          <span className="approval-control">
            <span className="approval-pill changed" title={`Approved ${approvedAtLabel(approval.approvedAt)}; the file changed after that`}>
              Changed since approval
            </span>
            {diff?.approvedAt === undefined && (
              <button type="button" className="markdown-drawer-cursor" onClick={() => void showApprovalDiff()}>
                Diff since approved
              </button>
            )}
            <button type="button" className="markdown-drawer-cursor" title="Approve the file as it is on disk now" onClick={() => void approve()}>
              Re-approve
            </button>
          </span>
        )}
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
            getFrame={html ? getFindFrame : undefined}
            prefill={find.prefill}
            initialOptions={lastFind.current.opts}
            onSearchChange={rememberFind}
            openCount={find.count}
            top={find.top}
            otherPopups={FIND_POPUPS}
            onClose={closeFind}
          />
        )}
        {html ? (
          <HtmlView text={saver.text()} />
        ) : diff ? (
          <Suspense fallback={<div className="markdown-drawer-loading">Loading diff…</div>}>
            <DiffView
              key={fileView}
              original={diff.original}
              modified={diff.modified}
              theme={theme}
              onChange={saver.edit}
              {...(diff.approvedAt !== undefined && {
                labels: { original: 'Approved', modified: 'Current', title: `Approved ${approvedAtLabel(diff.approvedAt)}` },
                changesOnly: true,
              })}
            />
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

/** Read-only and sandboxed: its scripts run, but with no same-origin access, popups, forms, top navigation or network. */
function HtmlView({ text }: { text: string }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const scrollY = useRef(0);
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source === frameRef.current?.contentWindow && e.data?.type === SCROLL_MESSAGE && typeof e.data.y === 'number') scrollY.current = e.data.y;
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);
  // A reload (the file changed on disk) reopens at the last reported scroll position.
  const srcDoc = useMemo(() => htmlPlanSrcdoc(text, scrollY.current), [text]);
  return <iframe ref={frameRef} className="markdown-drawer-html" title="HTML feature plan" sandbox="allow-scripts" srcDoc={srcDoc} />;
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
      linkPopoverGuard(),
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

/**
 * MDXEditor's link popover lives in a portal on <body>, anchored to the caret's rect. Hidden with the Chats tab, that
 * rect is 0,0 and the popover sat over the top left of To-dos. Close it whenever the editor isn't visible, and on an
 * outside click, Escape or scroll.
 */
function LinkPopoverGuard() {
  const open = useCellValue(linkDialogState$).type !== 'inactive';
  const setLinkDialog = usePublisher(linkDialogState$);
  const root = useCellValue(rootEditor$)?.getRootElement();
  useEffect(() => {
    if (!open) return;
    const close = () => setLinkDialog({ type: 'inactive' });
    const hidden = () => !root?.isConnected || root.getClientRects().length === 0;
    if (hidden()) return close();
    const inPopup = (t: EventTarget | null) => t instanceof Element && !!t.closest('.mdxeditor-popup-container');
    const onPointerDown = (e: PointerEvent) => !inPopup(e.target) && !root?.contains(e.target as Node) && close();
    const onKeyDown = (e: KeyboardEvent) => e.key === 'Escape' && close();
    // After the editor's own scroll handler, which would reopen it at the caret.
    const onScroll = (e: Event) => !inPopup(e.target) && requestAnimationFrame(close);
    const resize = new ResizeObserver(() => hidden() && close());
    if (root) resize.observe(root);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('scroll', onScroll, true);
    return () => {
      resize.disconnect();
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('scroll', onScroll, true);
    };
  }, [open, root, setLinkDialog]);
  return null;
}
const linkPopoverGuard = realmPlugin({ init: (realm) => realm.pub(addComposerChild$, LinkPopoverGuard) });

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
