import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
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
import { oneDark } from '@codemirror/theme-one-dark';
import { OPEN_RESULT } from '../data/diffFiles';
import { clampDrawerWidth, dragDrawerWidth } from '../data/markdownDrawer';
import { useStableCallback } from '../useStableCallback';

export interface MarkdownFile {
  fileName: string;
  path: string;
  content: string;
}

const PLUGINS = [
  headingsPlugin({ allowedHeadingLevels: [1, 2, 3, 4] }),
  listsPlugin(),
  quotePlugin(),
  linkPlugin(),
  linkDialogPlugin(),
  tablePlugin(),
  codeBlockPlugin({ defaultCodeBlockLanguage: '' }),
  codeMirrorPlugin({
    codeBlockLanguages: { '': 'Plain text', js: 'JavaScript', ts: 'TypeScript', tsx: 'TSX', json: 'JSON', bash: 'Shell', css: 'CSS', md: 'Markdown' },
    // Listed before MDXEditor's built-in light theme, so it takes precedence.
    codeMirrorExtensions: [oneDark],
  }),
  thematicBreakPlugin(),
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
        <ListsToggle options={['bullet', 'number']} />
        <Separator />
        <CreateLink />
        <InsertTable />
        <InsertCodeBlock />
      </>
    ),
  }),
];

// Matches how the bot writes tickets, so a small edit doesn't restyle every list and rule in the diff.
const MARKDOWN_OPTIONS = { bullet: '-', rule: '-' } as const;

const CURSOR_ERRORS: Record<number, string> = {
  [OPEN_RESULT.MISSING]: "The backup file is missing, so Cursor can't show the diff.",
  [OPEN_RESULT.NO_CLI]: 'Cursor CLI not found.',
  [OPEN_RESULT.LAUNCH_FAILED]: 'Cursor failed to start.',
};

class EditorBoundary extends Component<{ onError: (message: string) => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    this.props.onError(error.message);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

interface MarkdownDrawerProps {
  file: MarkdownFile;
  onClose: () => void;
  onDirtyChange: (dirty: boolean) => void;
}

export function MarkdownDrawer({ file, onClose, onDirtyChange }: MarkdownDrawerProps) {
  const [text, setText] = useState(file.content);
  // MDXEditor rewrites some syntax on load (bullet markers, escapes); that normalized text counts as unchanged.
  const [baseline, setBaseline] = useState(file.content);
  const [parseError, setParseError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [width, setWidth] = useState(() => clampDrawerWidth(NaN, window.innerWidth));
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);
  const rootRef = useRef<HTMLElement>(null);
  const dirty = text !== baseline;

  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  useEffect(() => rootRef.current?.focus(), []);

  const showRawText = (error: string) => {
    setParseError(error);
    setText(file.content);
    setBaseline(file.content);
  };

  const save = useStableCallback(async () => {
    if (saving || !dirty || !window.grok?.saveMarkdown) return;
    const content = text;
    setSaving(true);
    const result = await window.grok.saveMarkdown(file.fileName, content.endsWith('\n') ? content : `${content}\n`).catch(() => ({ ok: false, error: 'Save failed' }));
    setSaving(false);
    if (result.ok) setBaseline(content);
    setStatus(result.ok ? 'Saved' : `Not saved: ${result.error ?? 'unknown error'}`);
  });

  const requestClose = useStableCallback(() => {
    if (dirty && !window.confirm(`Discard unsaved changes to ${file.fileName}?`)) return;
    onClose();
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void save();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save]);

  const openInCursor = async () => {
    if (!window.grok?.openDiff) return;
    const result = await window.grok.openDiff(file.fileName);
    setStatus(result.code === OPEN_RESULT.OK ? null : CURSOR_ERRORS[result.code] ?? "Couldn't open it in Cursor.");
  };

  return (
    <aside
      className="markdown-drawer"
      ref={rootRef}
      tabIndex={-1}
      style={{ width }}
      onKeyDown={(e) => {
        // Popups inside the editor (link dialog, menus) handle their own Escape first.
        if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.mdxeditor-popup-container [role="dialog"]')) {
          requestClose();
        }
      }}
    >
      <div
        className="markdown-drawer-resize"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          dragRef.current = { startX: e.clientX, startWidth: width };
        }}
        onPointerMove={(e) => {
          const drag = dragRef.current;
          if (drag) setWidth(dragDrawerWidth(drag.startWidth, drag.startX, e.clientX, window.innerWidth));
        }}
        onPointerUp={() => (dragRef.current = null)}
        onPointerCancel={() => (dragRef.current = null)}
      />
      <header className="markdown-drawer-header">
        <span className="markdown-drawer-title" title={file.path}>
          {file.fileName}
        </span>
        {dirty && (
          <span className="markdown-drawer-dirty" title="Unsaved changes">
            ● Unsaved
          </span>
        )}
        <button type="button" className="markdown-drawer-btn" title="Open in Cursor" onClick={openInCursor}>
          Open in Cursor
        </button>
        <button type="button" className="markdown-drawer-btn primary" disabled={!dirty || saving} title="Save (⌘S)" onClick={() => void save()}>
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="markdown-drawer-close" aria-label="Close" title="Close (Esc)" onClick={requestClose}>
          ×
        </button>
      </header>
      {status && (
        <div className="markdown-drawer-status" role="status">
          {status}
        </div>
      )}
      {parseError !== null ? (
        <div className="markdown-drawer-fallback">
          <div className="markdown-drawer-status">Couldn't format this file ({parseError}); showing plain text.</div>
          <textarea value={text} spellCheck={false} onChange={(e) => setText(e.target.value)} />
        </div>
      ) : (
        <EditorBoundary onError={showRawText}>
          <MDXEditor
            className="dark-theme markdown-drawer-editor"
            contentEditableClassName="markdown-drawer-content"
            markdown={file.content}
            plugins={PLUGINS}
            toMarkdownOptions={MARKDOWN_OPTIONS}
            onChange={(markdown, initialNormalize) => {
              setText(markdown);
              if (initialNormalize) setBaseline(markdown);
              setStatus(null);
            }}
            onError={({ error }) => showRawText(error)}
          />
        </EditorBoundary>
      )}
    </aside>
  );
}
