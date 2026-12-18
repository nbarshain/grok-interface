import { useEffect, useMemo } from 'react';
import { DiffEditor, loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor/editor/editor.api';
import 'monaco-editor/features/register.all';
import 'monaco-editor/languages/definitions/markdown/register';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
import { monacoDrawerTheme, type DrawerTheme } from '../data/drawerColors';

// Bundled with the app instead of @monaco-editor/react's default CDN loader, so the diff works offline.
self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
loader.config({ monaco });

const THEME = 'grok-drawer';

const OPTIONS: monaco.editor.IDiffEditorConstructionOptions = {
  renderSideBySide: true,
  useInlineViewWhenSpaceIsLimited: false,
  originalEditable: false,
  readOnly: false,
  wordWrap: 'on',
  diffWordWrap: 'on',
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  automaticLayout: true,
  fontSize: 13,
  renderOverviewRuler: false,
  contextmenu: false,
};

/** Only the changed lines and a little context; the rest folds into "N hidden lines" bars. */
const CHANGES_ONLY: monaco.editor.IDiffEditorConstructionOptions = {
  ...OPTIONS,
  hideUnchangedRegions: { enabled: true, contextLineCount: 2, minimumLineCount: 3, revealLineCount: 10 },
};

interface DiffViewProps {
  /** The backup (left, read-only). */
  original: string;
  /** The proposed file as on disk (right, editable). */
  modified: string;
  theme: DrawerTheme;
  onChange: (text: string) => void;
  /** Headers over the two sides. */
  labels?: { original: string; modified: string; title?: string };
  changesOnly?: boolean;
}

export default function DiffView({ original, modified, theme, onChange, labels, changesOnly }: DiffViewProps) {
  // Defined before the editor mounts; redefining a theme doesn't repaint, so it's set again on each change.
  useMemo(() => monaco.editor.defineTheme(THEME, monacoDrawerTheme(theme)), [theme]);
  useEffect(() => monaco.editor.setTheme(THEME), [theme]);
  const editor = (
    <DiffEditor
      className="markdown-diff"
      original={original}
      modified={modified}
      language="markdown"
      theme={THEME}
      options={changesOnly ? CHANGES_ONLY : OPTIONS}
      onMount={(editor) => {
        const right = editor.getModifiedEditor();
        right.onDidChangeModelContent(() => onChange(right.getValue()));
      }}
    />
  );
  if (!labels) return editor;
  return (
    <div className="markdown-diff-labeled">
      <div className="markdown-diff-labels">
        <span title={labels.title}>{labels.original}</span>
        <span>{labels.modified}</span>
      </div>
      {editor}
    </div>
  );
}
