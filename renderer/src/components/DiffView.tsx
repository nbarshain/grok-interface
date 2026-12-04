import { useEffect, useMemo } from 'react';
import { DiffEditor, loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor/editor/editor.api';
import 'monaco-editor/features/register.all';
import 'monaco-editor/languages/definitions/markdown/register';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
import { monacoDrawerTheme, type DrawerColors } from '../data/drawerColors';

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

interface DiffViewProps {
  /** The backup (left, read-only). */
  original: string;
  /** The proposed file as on disk (right, editable). */
  modified: string;
  colors: DrawerColors;
  onChange: (text: string) => void;
}

export default function DiffView({ original, modified, colors, onChange }: DiffViewProps) {
  // Defined before the editor mounts; redefining a theme doesn't repaint, so it's set again on each change.
  useMemo(() => monaco.editor.defineTheme(THEME, monacoDrawerTheme(colors)), [colors]);
  useEffect(() => monaco.editor.setTheme(THEME), [colors]);
  return (
    <DiffEditor
      className="markdown-diff"
      original={original}
      modified={modified}
      language="markdown"
      theme={THEME}
      options={OPTIONS}
      onMount={(editor) => {
        const right = editor.getModifiedEditor();
        right.onDidChangeModelContent(() => onChange(right.getValue()));
      }}
    />
  );
}
