import { Component, memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  BlockTypeSelect,
  BoldItalicUnderlineToggles,
  CodeToggle,
  CreateLink,
  InsertCodeBlock,
  InsertTable,
  ListsToggle,
  MDXEditor,
  Separator,
  UndoRedo,
  codeBlockPlugin,
  codeMirrorPlugin,
  headingsPlugin,
  linkDialogPlugin,
  linkPlugin,
  listsPlugin,
  markdownShortcutPlugin,
  quotePlugin,
  tablePlugin,
  thematicBreakPlugin,
  toolbarPlugin,
} from '@mdxeditor/editor';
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
  type SaverState,
} from '../data/markdownDrawer';
import { createCodec } from '../data/issueTags';
import { openInCursor, type DiffFallback } from './MessageText';
import { useStableCallback } from '../useStableCallback';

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

const OUTSIDE_CLICK_IGNORED = '.mdxeditor-popup-container, .context-menu-backdrop, .diff-link';

interface MarkdownDrawerProps {
  doc: MarkdownDoc;
  onClose: () => void;
  onDiffFallback: DiffFallback;
}

export function MarkdownDrawer({ doc, onClose, onDiffFallback }: MarkdownDrawerProps) {
  const { fileName, threadId } = doc;
  const [state, setState] = useState<SaverState>({ dirty: false, saving: false, failed: false });
  const [plain, setPlain] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [width, setWidth] = useState(() => clampDrawerWidth(loadDrawerWidth(), window.innerWidth));
  const drawerRef = useRef<HTMLElement>(null);
  const saver = useMemo(
    () =>
      createDocSaver(
        doc.text,
        (text) => window.grok?.saveMarkdown(fileName, withFinalNewline(text)).then((r) => r.ok) ?? Promise.resolve(false),
        setState,
      ),
    [],
  );

  const close = useStableCallback(async () => {
    if ((await saver.save()) || window.confirm(`Couldn't save ${fileName}. Close and lose the changes?`)) onClose();
  });

  useEffect(() => {
    const timer = window.setInterval(() => saver.isDirty() && void saver.save(), AUTOSAVE_MS);
    const onKey = (e: KeyboardEvent) => {
      if (!isSaveShortcut(e)) return;
      e.preventDefault();
      void saver.save();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('keydown', onKey);
      // Switching to another file unmounts the drawer without close().
      void saver.save();
    };
  }, [saver]);

  useEffect(() => {
    const onResize = () => setWidth((w) => clampDrawerWidth(w, window.innerWidth));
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
      if (target.closest(OUTSIDE_CLICK_IGNORED)) return;
      if (e.clientX >= drawer.getBoundingClientRect().left) return;
      void close();
    };
    window.addEventListener('mousedown', onDown, true);
    return () => window.removeEventListener('mousedown', onDown, true);
  }, [close]);

  // Editor popups (block type list, link dialog) render outside the drawer and handle their own Escape.
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && drawerRef.current?.contains(e.target as Node)) {
      e.preventDefault();
      void close();
    }
  };

  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    let next = width;
    const move = (ev: PointerEvent) => {
      next = clampDrawerWidth(window.innerWidth - ev.clientX, window.innerWidth);
      setWidth(next);
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      saveDrawerWidth(next);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
  };

  const status = saveStatus(state.dirty, state.saving, state.failed);

  return (
    <aside
      ref={drawerRef}
      className="markdown-drawer"
      style={{ width }}
      aria-label={`Markdown file ${fileName}`}
      onKeyDown={handleKeyDown}
    >
      <div className="markdown-drawer-resize" onPointerDown={startResize} title="Drag to resize" />
      <div className="markdown-drawer-header">
        <span className="markdown-drawer-title" title={fileName}>
          {fileName}
        </span>
        <span className={`markdown-drawer-status ${status}`} role="status">
          {SAVE_STATUS_LABELS[status]}
        </span>
        <button
          type="button"
          className="markdown-drawer-cursor"
          title={`Open ${fileName} in Cursor`}
          onClick={() => openInCursor(fileName, threadId, onDiffFallback, setNotice)}
        >
          Open in Cursor
        </button>
        <button type="button" className="markdown-drawer-close" aria-label="Close" title="Close (Esc)" onClick={() => void close()}>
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
        {plain ? (
          <PlainEditor text={saver.text()} onChange={saver.edit} />
        ) : (
          <EditorBoundary onError={() => setPlain(true)}>
            <RichEditor text={doc.text} onChange={saver.edit} onNormalize={saver.rebase} onParseError={() => setPlain(true)} />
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
  onChange: (text: string) => void;
  onNormalize: (text: string) => void;
  onParseError: () => void;
}

// Memoized so save status updates don't re-render the editor; it only reads `text` on mount.
const RichEditor = memo(function RichEditor({ text, onChange, onNormalize, onParseError }: RichEditorProps) {
  const codec = useMemo(() => createCodec(text), []);
  const plugins = useMemo(
    () => [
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
      className="dark-theme mdxeditor-full-height markdown-editor"
      contentEditableClassName="markdown-editor-content"
      markdown={codec.markdown}
      plugins={plugins}
      toMarkdownOptions={TO_MARKDOWN}
      onChange={(markdown, normalize) => (normalize ? onNormalize : onChange)(codec.decode(markdown))}
      onError={onParseError}
    />
  );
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
